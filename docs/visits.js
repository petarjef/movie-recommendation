// Tells the server in stats/ what was looked for, for the admin page. The other scripts call it as
// window.record?.(), so the website works the same when this file or the server isn't there.
const STATS_SERVER = location.hostname === "localhost" ? "http://localhost:8787" : "https://movie-recommendation.petarjeftic14.workers.dev";
const NOT_COUNTED = "not-counted"; // set by the admin page, so the admin's own visits aren't counted

function record(kind, details) {
  try {
    if (!STATS_SERVER || localStorage.getItem(NOT_COUNTED)) return;
    const body = JSON.stringify({ kind, ...details });
    fetch(STATS_SERVER + "/event", { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true, body }).catch(() => {});
  } catch {} // for example when the browser doesn't allow localStorage
}

// One visit per opened page. Only the name of the previous website is sent, and refreshing isn't a new visit.
function recordVisit() {
  if (performance.getEntriesByType("navigation")[0]?.type === "reload") return;
  record("visit", { from: document.referrer ? new URL(document.referrer).hostname : "" });
}
