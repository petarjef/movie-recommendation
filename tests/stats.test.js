const test = require("node:test");
const assert = require("node:assert");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { default: worker, dayOf } = require("../stats/worker.js");

const SITE = "https://petarjef.github.io";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148 Safari/604.1";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36";

// The part of D1 that the worker uses, on top of the SQLite that comes with Node
function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(__dirname, "../stats/schema.sql"), "utf8"));
  const prepare = (sql, values = []) => ({
    bind: (...v) => prepare(sql, v),
    all: async () => ({ results: db.prepare(sql).all(...values).map((row) => ({ ...row })) }),
    first: async () => db.prepare(sql).get(...values) ?? null,
    run: async () => db.prepare(sql).run(...values),
  });
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())), rows: (table) => db.prepare(`SELECT * FROM ${table}`).all() };
}

function setup(changes = {}) {
  const limit = (success) => ({ limit: async () => ({ success }) });
  const env = { DB: database(), SITE, ADMIN_PASSWORD: "popcorn", COUNT_LIMIT: limit(true), LOGIN_LIMIT: limit(true), ...changes };
  const call = (method, path, { body, headers } = {}) =>
    worker.fetch(new Request("https://stats.test" + path, { method, headers, body }), env);
  const send = (event, { ip = "1.1.1.1", agent = COMPUTER, origin = SITE } = {}) =>
    call("POST", "/event", {
      body: typeof event === "string" ? event : JSON.stringify(event),
      headers: { Origin: origin, "User-Agent": agent, "CF-Connecting-IP": ip },
    });
  const login = async (password = "popcorn") => {
    const response = await call("POST", "/login", { body: JSON.stringify({ password }) });
    return { status: response.status, token: response.ok ? (await response.json()).token : undefined };
  };
  const read = async (query) => {
    const { token } = await login();
    return call("GET", "/stats?" + query, { headers: { Authorization: "Bearer " + token } });
  };
  const stats = async (days = 7) => (await read("days=" + days)).json();
  const statsOf = async (day) => (await read("day=" + day)).json();
  return { env, call, send, login, read, stats, statsOf };
}

const total = (stats, kind) => stats.days.filter((d) => d.kind === kind).reduce((sum, d) => sum + d.n, 0);

test("counts visits and unique visitors", async () => {
  const { send, stats } = setup();
  await send({ kind: "visit", from: "" });
  await send({ kind: "visit", from: "www.google.com" }, { ip: "3.3.3.3" });
  await send({ kind: "visit", from: "google.com" }, { ip: "2.2.2.2", agent: PHONE });
  const found = await stats();
  assert.strictEqual(total(found, "visit"), 3);
  assert.strictEqual(total(found, "unique"), 3);
  assert.deepStrictEqual(found.lists.referrer, [{ name: "google.com", n: 2 }, { name: "", n: 1 }]);
  assert.deepStrictEqual(found.lists.device, [{ name: "Computer", n: 2 }, { name: "Phone", n: 1 }]);
});

test("coming back within half an hour is the same visit", async (t) => {
  const at = (time) => t.mock.timers.setTime(Date.parse(`2026-12-30T${time}:00Z`));
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const { send, stats } = setup();
  const visits = async () => [total(await stats(), "visit"), total(await stats(), "unique")];
  for (const time of ["10:00", "10:03", "10:32", "11:01"]) {
    at(time);
    await send({ kind: "visit", from: "google.com" });
  }
  assert.deepStrictEqual(await visits(), [1, 1]);
  assert.deepStrictEqual((await stats()).lists.referrer, [{ name: "google.com", n: 1 }]);

  at("11:20"); // still here, so the half an hour starts again
  await send({ kind: "search", movie: 78 });
  at("11:49");
  await send({ kind: "visit" });
  assert.deepStrictEqual(await visits(), [1, 1]);

  at("12:19");
  await send({ kind: "visit" });
  assert.deepStrictEqual(await visits(), [2, 1]);
});

test("one person counts once a day for each movie", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T12:00:00Z") });
  const { send, stats } = setup();
  const clickAround = async (options) => {
    for (let i = 0; i < 20; i++) {
      await send({ kind: "search", movie: 438631 }, options);
      await send({ kind: "open", movie: 438631 }, options);
      await send({ kind: "missing", text: "some movie" }, options);
      await send({ kind: "letterboxd" }, options);
    }
    await send({ kind: "search", movie: 78 }, options);
  };
  await clickAround();
  const found = await stats();
  assert.deepStrictEqual(found.lists.search, [{ name: "438631", n: 1 }, { name: "78", n: 1 }]);
  assert.deepStrictEqual(found.lists.open, [{ name: "438631", n: 1 }]);
  assert.deepStrictEqual(found.lists.missing, [{ name: "some movie", n: 1 }]);
  assert.strictEqual(total(found, "letterboxd"), 1);

  await clickAround({ ip: "2.2.2.2" });
  assert.deepStrictEqual((await stats()).lists.search, [{ name: "438631", n: 2 }, { name: "78", n: 2 }]);
  t.mock.timers.setTime(Date.parse("2026-12-31T12:00:00Z"));
  await clickAround();
  assert.deepStrictEqual((await stats()).lists.search, [{ name: "438631", n: 3 }, { name: "78", n: 3 }]);
});

test("counts countries, and codes that aren't countries as unknown", async () => {
  const { env, stats } = setup();
  for (const country of ["RS", "XX", "T1", undefined]) {
    const headers = { Origin: SITE, "User-Agent": COMPUTER, "CF-Connecting-IP": "10.0.0." + country };
    const request = new Request("https://stats.test/event", { method: "POST", headers, body: '{"kind":"visit"}' });
    await worker.fetch(Object.assign(request, { cf: { country } }), env);
  }
  assert.deepStrictEqual((await stats()).lists.country, [{ name: "", n: 3 }, { name: "RS", n: 1 }]);
});

test("sorts movies by how often they were looked for", async () => {
  const { send, stats } = setup();
  for (const [ip, movie] of [["1.1.1.1", 78], ["1.1.1.1", 157336], ["2.2.2.2", 157336]]) await send({ kind: "search", movie }, { ip });
  await send({ kind: "open", movie: 78 });
  await send({ kind: "letterboxd" });
  const found = await stats();
  assert.deepStrictEqual(found.lists.search, [{ name: "157336", n: 2 }, { name: "78", n: 1 }]);
  assert.deepStrictEqual(found.lists.open, [{ name: "78", n: 1 }]);
  assert.strictEqual(total(found, "search"), 3);
  assert.strictEqual(total(found, "letterboxd"), 1);
});

test("the same missing movie is counted together", async () => {
  const { send, stats } = setup();
  await send({ kind: "missing", text: "  Some   Movie " });
  await send({ kind: "missing", text: "some movie" }, { ip: "2.2.2.2" });
  await send({ kind: "missing", text: "x".repeat(500) });
  await send({ kind: "missing", text: "   " });
  assert.deepStrictEqual((await stats()).lists.missing, [{ name: "some movie", n: 2 }, { name: "x".repeat(60), n: 1 }]);
});

test("ignores bots, other websites and too many messages", async () => {
  const { env, send } = setup();
  await send({ kind: "visit" }, { agent: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
  await send({ kind: "visit" }, { agent: "" });
  assert.strictEqual((await send({ kind: "visit" }, { origin: "https://example.com" })).status, 403);
  env.COUNT_LIMIT = { limit: async () => ({ success: false }) };
  assert.strictEqual((await send({ kind: "visit" })).status, 429);
  assert.deepStrictEqual(env.DB.rows("counts"), []);
});

test("ignores messages that make no sense", async () => {
  const { env, send } = setup();
  const strange = ["", "null", "[]", "{", { kind: "unique" }, { kind: "search", movie: "<b>" }, { kind: "search" }, { kind: "open", movie: -1 }, { kind: "missing" }];
  for (const event of strange) assert.ok((await send(event)).status < 500);
  await send({ kind: "search", movie: 1, more: "x".repeat(5000) });
  assert.deepStrictEqual(env.DB.rows("counts"), []);
  await send({ kind: "visit", from: "<script>" }); // the visit is real even when the rest isn't
  assert.deepStrictEqual(env.DB.rows("counts").filter((r) => r.kind === "referrer").map((r) => r.name), [""]);
});

test("nothing about a visitor is left the next day", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T12:00:00Z") });
  const { env, send, stats } = setup();
  await send({ kind: "visit" });
  const [{ salt }] = env.DB.rows("salts");
  t.mock.timers.setTime(Date.parse("2026-12-31T12:00:00Z"));
  await send({ kind: "visit" });
  assert.deepStrictEqual(env.DB.rows("salts").map((r) => r.day), ["2026-12-31"]);
  assert.deepStrictEqual(env.DB.rows("seen").map((r) => r.day), ["2026-12-31"]);
  assert.notStrictEqual(env.DB.rows("salts")[0].salt, salt);
  assert.ok(!JSON.stringify(["counts", "seen", "salts"].map(env.DB.rows)).includes("1.1.1.1"));
  assert.strictEqual(total(await stats(7), "unique"), 2); // the same person on two days
});

test("a period includes today and ends where it should", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-20T12:00:00Z") });
  const { send, stats } = setup();
  await send({ kind: "visit" });
  t.mock.timers.setTime(Date.parse("2026-12-26T12:00:00Z"));
  await send({ kind: "visit" });
  const week = await stats(7);
  assert.deepStrictEqual([week.from, week.to, total(week, "visit")], ["2026-12-20", "2026-12-26", 2]);
  assert.strictEqual(total(await stats(6), "visit"), 1);
  assert.strictEqual(total(await stats(1), "visit"), 1);
  const all = await stats(0);
  assert.deepStrictEqual([all.from, total(all, "visit")], ["2026-12-20", 2]);
});

test("one day has only what happened on it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-29T12:00:00Z") });
  const { send, statsOf } = setup();
  await send({ kind: "search", movie: 155 });
  t.mock.timers.setTime(Date.parse("2026-12-30T12:00:00Z"));
  for (const ip of ["1.1.1.1", "2.2.2.2"]) await send({ kind: "search", movie: 78 }, { ip });
  await send({ kind: "search", movie: 157336 });
  await send({ kind: "open", movie: 155 });
  await send({ kind: "missing", text: "some movie" });
  await send({ kind: "letterboxd" });
  t.mock.timers.setTime(Date.parse("2026-12-31T12:00:00Z"));
  await send({ kind: "search", movie: 78 });
  await send({ kind: "letterboxd" });

  const found = await statsOf("2026-12-30");
  assert.deepStrictEqual([found.from, found.to], ["2026-12-30", "2026-12-30"]);
  assert.deepStrictEqual(["search", "open", "missing", "letterboxd"].map((kind) => total(found, kind)), [3, 1, 1, 1]);
  assert.deepStrictEqual(found.lists.search, [{ name: "78", n: 2 }, { name: "157336", n: 1 }]);
  assert.deepStrictEqual(found.lists.open, [{ name: "155", n: 1 }]);
  assert.deepStrictEqual(found.lists.missing, [{ name: "some movie", n: 1 }]);
});

test("says which days can be chosen", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-20T12:00:00Z") });
  const { send, stats, statsOf } = setup();
  await send({ kind: "visit" });
  t.mock.timers.setTime(Date.parse("2026-12-31T12:00:00Z"));
  for (const found of [await stats(7), await statsOf("2026-12-25")])
    assert.deepStrictEqual([found.first, found.today], ["2026-12-20", "2026-12-31"]);
});

test("a day that isn't a date is refused", async () => {
  const { read } = setup();
  for (const day of ["", "yesterday", "2026-13-01", "2026-12-30T10:00"]) assert.strictEqual((await read("day=" + day)).status, 400);
});

test("the lists have more than the first ten movies", async () => {
  const { send, stats } = setup();
  for (let movie = 1; movie <= 25; movie++) await send({ kind: "search", movie });
  assert.strictEqual((await stats(1)).lists.search.length, 25);
});

test("a day starts at midnight in Belgrade", () => {
  assert.strictEqual(dayOf(Date.parse("2026-12-30T22:59:00Z")), "2026-12-30");
  assert.strictEqual(dayOf(Date.parse("2026-12-30T23:00:00Z")), "2026-12-31");
});

test("an empty database works too", async () => {
  const found = await setup().stats(0);
  assert.deepStrictEqual(found.days, []);
  assert.match(found.today, /^\d{4}-\d\d-\d\d$/);
  assert.deepStrictEqual([found.from, found.to, found.first], [found.today, found.today, found.today]);
});

test("the numbers are only for the admin", async () => {
  const { env, call, login } = setup();
  const read = async (token) => (await call("GET", "/stats?days=7", { headers: token && { Authorization: "Bearer " + token } })).status;
  assert.strictEqual(await read(), 401);
  assert.strictEqual(await read("undefined"), 401);
  assert.strictEqual((await login("wrong")).status, 401);

  const { token } = await login();
  assert.strictEqual(await read(token), 200);
  assert.ok(!JSON.stringify(env.DB.rows("sessions")).includes(token));
  await call("POST", "/logout", { headers: { Authorization: "Bearer " + token } });
  assert.strictEqual(await read(token), 401);
});

test("a login ends after a month or with a new password", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-01T12:00:00Z") });
  const { env, call, login } = setup();
  const read = async (token) => (await call("GET", "/stats?days=7", { headers: { Authorization: "Bearer " + token } })).status;
  const { token } = await login();
  t.mock.timers.setTime(Date.parse("2026-12-30T12:00:00Z"));
  assert.strictEqual(await read(token), 200);
  t.mock.timers.setTime(Date.parse("2027-01-01T12:00:00Z"));
  assert.strictEqual(await read(token), 401);

  const second = (await login()).token;
  env.ADMIN_PASSWORD = "nachos";
  assert.strictEqual(await read(second), 401);
});

test("nobody gets in when there is no password or after too many tries", async () => {
  const none = setup({ ADMIN_PASSWORD: undefined });
  for (const body of ["{}", '{"password":"undefined"}', '{"password":""}', "null", "x"])
    assert.strictEqual((await none.call("POST", "/login", { body })).status, 401);
  const many = setup({ LOGIN_LIMIT: { limit: async () => ({ success: false }) } });
  assert.strictEqual((await many.login()).status, 429);
});

test("only our website can read the answers", async () => {
  const { call } = setup();
  const response = await call("OPTIONS", "/stats");
  assert.strictEqual(response.status, 204);
  assert.strictEqual(response.headers.get("Access-Control-Allow-Origin"), SITE);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /Authorization/);
  assert.strictEqual((await call("GET", "/")).status, 404);
});
