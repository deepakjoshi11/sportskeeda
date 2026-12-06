import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});
export const reportDay = (date = new Date()) => calendar.format(date);

export function openAnalytics(store) {
  const file = fileURLToPath(store) + '.analytics.json';
  let days = {};
  try { days = JSON.parse(readFileSync(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  function record(key) {
    const day = reportDay();
    const totals = { ...days[day] };
    totals[key] = (totals[key] ?? 0) + 1;
    const next = { ...days, [day]: totals };
    const pending = file + '.tmp';
    writeFileSync(pending, JSON.stringify(next), { mode: 0o600 });
    renameSync(pending, file);
    days = next;
  }
  return { record, totals: day => days[day] ?? {}, dates: () => Object.keys(days).sort().reverse() };
}
