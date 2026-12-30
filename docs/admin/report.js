// Prepares the numbers from the server for the admin page. Works in the browser and in Node (for the tests).
const MOST_DAYS = 92; // a longer period is shown by month

function sum(days, kind) {
  return days.filter((d) => d.kind === kind).reduce((all, d) => all + d.n, 0);
}

// One column of the chart for every day or month, also for those when nobody came
function columns({ from, to, days }) {
  const byMonth = (Date.parse(to) - Date.parse(from)) / 864e5 >= MOST_DAYS;
  const key = (day) => (byMonth ? day.slice(0, 7) : day);
  const format = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", ...(byMonth ? { year: "numeric" } : { day: "numeric" }) });

  const found = new Map();
  for (let time = Date.parse(from); time <= Date.parse(to); time += 864e5) {
    const day = key(new Date(time).toISOString().slice(0, 10));
    if (!found.has(day)) found.set(day, { label: format.format(time), visit: 0, unique: 0, search: 0 });
  }
  for (const { day, kind, n } of days) {
    const column = found.get(key(day));
    if (column && kind in column) column[kind] += n;
  }
  return [...found.values()];
}

// Round numbers for the side of the chart, from 0 to at least max
function scale(max) {
  const steps = [1, 2, 5];
  let step = 1;
  for (let i = 0; max / step > 4; i++) step = steps[i % 3] * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.max(Math.ceil(max / step), 1) + 1 }, (_, i) => i * step);
}

if (typeof module !== "undefined") module.exports = { columns, scale, sum };
