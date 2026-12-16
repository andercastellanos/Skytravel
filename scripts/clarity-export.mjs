// Turns the saved Clarity days into one spreadsheet: npm run clarity:export
// Uses your own Netlify login (npx netlify login, then npx netlify link, once). Writes clarity-export.csv, which git ignores.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STORE = 'clarity-daily';

// One line per number: date, report, metric, what it describes, field, value.
export function toRows(snapshot) {
  const rows = [];
  for (const [report, metrics] of Object.entries(snapshot.reports)) {
    for (const { metricName, information } of metrics) {
      for (const row of information) {
        const isNumber = ([, v]) => v !== null && v !== '' && typeof v !== 'boolean' && !Number.isNaN(Number(v));
        const fields = Object.entries(row);
        const label = fields.filter((f) => !isNumber(f)).map(([k, v]) => `${k}=${v}`).join(' | ');
        for (const [field, value] of fields.filter(isNumber)) rows.push([snapshot.date, report, metricName, label, field, value]);
      }
    }
  }
  return rows;
}

// Quote every cell, and stop a spreadsheet from running text that starts like a formula.
export function csvCell(value) {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const netlify = (...args) => execFileSync('npx', ['netlify', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const { blobs } = JSON.parse(netlify('blobs:list', STORE, '--json'));
  const days = blobs.map((blob) => blob.key).sort();
  const rows = days.flatMap((day) => toRows(JSON.parse(netlify('blobs:get', STORE, day))));
  const header = ['date', 'report', 'metric', 'describes', 'field', 'value'];
  writeFileSync('clarity-export.csv', [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`${days.length} day(s) saved to clarity-export.csv`);
}
