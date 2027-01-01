// Counts what happens on the website and gives the numbers to the admin page.
// Runs on Cloudflare Workers, and the numbers are in a D1 database (schema.sql).
const ZONE = "Europe/Belgrade"; // a new day starts at midnight here
const DAY = 24 * 60 * 60 * 1000;
const PAUSE = 30 * 60 * 1000; // coming back sooner is still the same visit
const LOGIN_DAYS = 30;
const PER_DAY = ["visit", "unique", "search", "open", "missing", "letterboxd"];
const LISTS = ["search", "open", "missing", "referrer", "country", "device"];
const LIST_LENGTH = 500; // the admin page shows the first ten, and the rest after a click
const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|python/i;

const dayOf = (time) => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE }).format(time); // 2026-12-30
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (...parts) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts))));

const address = (request) => request.headers.get("CF-Connecting-IP") ?? "";
const agent = (request) => request.headers.get("User-Agent") ?? "";

// What one message from the website adds to the numbers, as [kind, name]. Anybody can send
// anything here, so a message counts only when it looks the way visits.js makes it.
function thingsToCount({ kind, movie, text, from }, request) {
  if (kind === "visit") {
    const referrer = String(from ?? "").toLowerCase().replace(/^www\./, "");
    const country = request.cf?.country ?? ""; // XX is unknown and T1 is Tor
    return [
      ["visit", ""],
      ["referrer", /^[a-z0-9.-]{1,100}$/.test(referrer) ? referrer : ""],
      ["country", /^(?!XX)[A-Z]{2}$/.test(country) ? country : ""],
      ["device", /Mobi|Android/i.test(agent(request)) ? "Phone" : "Computer"],
    ];
  }
  if (kind === "search" || kind === "open") return Number.isInteger(movie) && movie > 0 ? [[kind, String(movie)]] : [];
  if (kind === "missing") {
    const name = String(text ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
    return name ? [["missing", name]] : [];
  }
  return kind === "letterboxd" ? [["letterboxd", ""]] : [];
}

// The salt of today. The first message of a day makes it, and deletes everything about yesterday's visitors.
async function todaysSalt(db, day) {
  const read = () => db.prepare("SELECT salt FROM salts WHERE day = ?").bind(day).first();
  const saved = await read();
  if (saved) return saved.salt;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO salts VALUES (?, ?)").bind(day, random()),
    db.prepare("DELETE FROM salts WHERE day < ?").bind(day),
    db.prepare("DELETE FROM seen WHERE day < ?").bind(day),
  ]);
  return (await read()).salt;
}

// Everything counts once a day for each person. Only visits can count again, after a pause.
// Returns how it counts: "first", "again" or undefined when it doesn't.
async function isCounted(db, day, [kind, name], request) {
  const now = Date.now();
  const salt = await todaysSalt(db, day);
  const who = (...what) => hash(salt, address(request), agent(request), ...what);
  const visit = await who("visit", "");
  const [last, added] = await db.batch([
    db.prepare("SELECT time FROM seen WHERE day = ? AND who = ?").bind(day, visit),
    db.prepare("INSERT OR IGNORE INTO seen VALUES (?, ?, ?) RETURNING day").bind(day, await who(kind, name), now),
    db.prepare("UPDATE seen SET time = ? WHERE day = ? AND who = ?").bind(now, day, visit), // still here
  ]);
  if (added.results.length) return "first";
  return kind === "visit" && now - last.results[0].time >= PAUSE ? "again" : undefined;
}

async function count(request, env) {
  if (request.headers.get("Origin") !== env.SITE) return 403;
  if (!agent(request) || BOTS.test(agent(request))) return 204;
  if (!(await env.COUNT_LIMIT.limit({ key: address(request) })).success) return 429;

  let things;
  try {
    const text = await request.text();
    if (text.length > 1000) return 400;
    things = thingsToCount(JSON.parse(text), request);
  } catch {
    return 400;
  }
  if (!things.length) return 400;

  const day = dayOf(Date.now());
  const counted = await isCounted(env.DB, day, things[0], request);
  if (!counted) return 204;
  if (things[0][0] === "visit" && counted === "first") things.push(["unique", ""]);
  const add = env.DB.prepare("INSERT INTO counts VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1");
  await env.DB.batch(things.map(([kind, name]) => add.bind(kind, day, name)));
  return 204;
}

// The password is a part of what is saved, so a new password also ends all old logins
const savedToken = (token, env) => hash(token, env.ADMIN_PASSWORD);
const bearer = (request) => (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");

async function login(request, env) {
  if (!(await env.LOGIN_LIMIT.limit({ key: address(request) })).success) return 429;
  const password = await request.json().then((body) => body.password).catch(() => undefined);
  const salt = random(); // so the time it takes to compare says nothing about the password
  if (!env.ADMIN_PASSWORD || (await hash(salt, password)) !== (await hash(salt, env.ADMIN_PASSWORD))) return 401;

  const token = random();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO sessions VALUES (?, ?)").bind(await savedToken(token, env), Date.now() + LOGIN_DAYS * DAY),
  ]);
  return { token };
}

async function logout(request, env) {
  await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await savedToken(bearer(request), env)).run();
  return 204;
}

// The first and the last day that somebody asked for: ?day=2026-12-30 is only that day,
// ?days=7 are the last 7 days with today, and 0 is everything
function periodOf(params, today) {
  const day = params.get("day");
  if (day !== null) return /^\d{4}-\d\d-\d\d$/.test(day) && Date.parse(day) ? [day, day] : undefined;
  const days = Math.min(Number(params.get("days")) || 0, 10000);
  return [days > 0 ? dayOf(Date.parse(today) - (days - 1) * DAY) : "", today];
}

async function stats(request, env) {
  const session = env.DB.prepare("SELECT expires FROM sessions WHERE token = ? AND expires > ?");
  if (!(await session.bind(await savedToken(bearer(request), env), Date.now()).first())) return 401;

  const today = dayOf(Date.now());
  const period = periodOf(new URL(request.url).searchParams, today);
  if (!period) return 400;
  const places = PER_DAY.map(() => "?").join(", ");
  const [[oldest], days, ...lists] = (await env.DB.batch([
    env.DB.prepare(`SELECT MIN(day) AS day FROM counts WHERE kind IN (${places})`).bind(...PER_DAY),
    env.DB.prepare(`SELECT day, kind, SUM(n) AS n FROM counts WHERE kind IN (${places}) AND day BETWEEN ? AND ? GROUP BY day, kind ORDER BY day`).bind(...PER_DAY, ...period),
    ...LISTS.map((kind) =>
      env.DB.prepare("SELECT name, SUM(n) AS n FROM counts WHERE kind = ? AND day BETWEEN ? AND ? GROUP BY name ORDER BY n DESC, name LIMIT ?").bind(kind, ...period, LIST_LENGTH)
    ),
  ])).map((answer) => answer.results);
  const first = oldest.day ?? today;
  return {
    first, // the oldest day with any numbers
    today,
    from: period[0] || first,
    to: period[1],
    days,
    lists: Object.fromEntries(LISTS.map((kind, i) => [kind, lists[i]])),
  };
}

const ROUTES = { "POST /event": count, "POST /login": login, "POST /logout": logout, "GET /stats": stats };

export { dayOf };
export default {
  async fetch(request, env) {
    const headers = {
      "Access-Control-Allow-Origin": env.SITE,
      "Access-Control-Allow-Headers": "Authorization",
      "Cache-Control": "no-store",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const answer = (await ROUTES[`${request.method} ${new URL(request.url).pathname}`]?.(request, env)) ?? 404;
    return typeof answer === "number" ? new Response(null, { status: answer, headers }) : Response.json(answer, { headers });
  },
};
