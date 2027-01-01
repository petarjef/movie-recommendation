// Prepares the numbers from the server for the admin page. Works in the browser and in Node (for the tests).
const MOST_DAYS = 92; // a longer period is shown by month

function sum(days, kind) {
  return days.filter((d) => d.kind === kind).reduce((all, d) => all + d.n, 0);
}

const isLong = ({ from, to }) => (Date.parse(to) - Date.parse(from)) / 864e5 >= MOST_DAYS;

// 2026-12-31 and 1 is 2027-01-01, and with -1 it is the day before
function dayAfter(day, n) {
  return new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
}

function dayName(day, style = "long") {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: style, year: "numeric", month: style, day: "numeric" }).format(Date.parse(day));
}

// One column of the chart for every day or month, also for those when nobody came
function columns({ from, to, days }, byMonth = isLong({ from, to })) {
  const key = (day) => (byMonth ? day.slice(0, 7) : day);
  const format = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", ...(byMonth ? { year: "numeric" } : { day: "numeric" }) });

  const found = new Map();
  for (let day = from; day <= to; day = dayAfter(day, 1)) {
    if (found.has(key(day))) continue;
    const numbers = { visit: 0, unique: 0, search: 0, open: 0, missing: 0, letterboxd: 0 };
    found.set(key(day), { ...(byMonth ? {} : { day }), label: format.format(Date.parse(day)), ...numbers });
  }
  for (const { day, kind, n } of days) found.get(key(day))[kind] += n;
  return [...found.values()];
}

// Round numbers for the side of the chart, from 0 to at least max
function scale(max) {
  const steps = [1, 2, 5];
  let step = 1;
  for (let i = 0; max / step > 4; i++) step = steps[i % 3] * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.max(Math.ceil(max / step), 1) + 1 }, (_, i) => i * step);
}

if (typeof module !== "undefined") module.exports = { columns, dayAfter, dayName, scale, sum };
