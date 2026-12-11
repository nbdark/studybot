const OFF = 5.5 * 3600e3, DAY = 864e5; // Sri Lanka UTC+5:30

function dayStart(t = Date.now()) {
  const d = new Date(t + OFF);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - OFF;
}
function weekStart(t = Date.now()) { // Monday
  const dow = (new Date(t + OFF).getUTCDay() + 6) % 7;
  return dayStart(t) - dow * DAY;
}
function daysLeft(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - OFF - dayStart()) / DAY);
}
const sum = (a, from, to) => a.filter(e => e.ts >= from && e.ts < to).reduce((s, e) => s + e.h, 0);

function totals(u) {
  const ws = weekStart();
  return {
    today: sum(u.study, dayStart(), dayStart() + DAY),
    cur: sum(u.study, ws, ws + 7 * DAY),
    prev: sum(u.study, ws - 7 * DAY, ws),
    total: u.study.reduce((s, e) => s + e.h, 0)
  };
}
function weeklyReport(u) {
  const { cur, prev, total } = totals(u);
  const g = prev > 0 ? Math.round((cur - prev) / prev * 100) : null;
  return `📈 *Weekly Growth*\n\n⏱ This week: ${cur.toFixed(1)} h\n⏮ Last week: ${prev.toFixed(1)} h\n` +
    (g === null ? '' : `📊 Growth: ${g >= 0 ? '+' : ''}${g}%\n`) +
    `⭐ Stars this week: ${Math.floor(cur)}\n🏆 Total stars: ${Math.floor(total)}`;
}
module.exports = { daysLeft, totals, weeklyReport };