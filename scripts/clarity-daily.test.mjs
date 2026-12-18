import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotDate, stripQuery, takeSnapshot, REPORTS } from '../testimony/netlify/functions/_lib/clarity.mjs';
import { toRows, csvCell } from './clarity-export.mjs';

const body = [{ metricName: 'Traffic', information: [{ totalSessionCount: '12', URL: 'https://www.skytraveljm.com/medjugorje?fbclid=abc#x', Device: 'Mobile' }] }];
const reply = (status, json = body) => ({ ok: status === 200, status, json: async () => json });
const memory = () => { const saved = {}; return { saved, setJSON: async (k, v) => { saved[k] = v; } }; };
const now = new Date('2026-12-17T05:10:00Z');

test('labels the Eastern day that just ended, in winter and summer', () => {
  assert.equal(snapshotDate(now), '2026-12-16');
  assert.equal(snapshotDate(new Date('2027-07-02T05:10:00Z')), '2027-07-01');
});
test('drops query strings and leaves other text alone', () => {
  assert.equal(stripQuery('https://a.com/x?fbclid=1'), 'https://a.com/x');
  assert.equal(stripQuery('Mobile'), 'Mobile');
});
test('saves all reports with three requests and no visitor IDs', async () => {
  const store = memory(); const urls = [];
  await takeSnapshot({ token: 't', store, now, fetchImpl: async (url) => { urls.push(url); return reply(200); } });
  assert.equal(urls.length, 3);
  assert.equal(urls[0].searchParams.get('dimension1'), 'URL');
  assert.deepEqual(Object.keys(store.saved['2026-12-16'].reports), Object.keys(REPORTS));
  assert.ok(!JSON.stringify(store.saved).includes('fbclid'));
});
test('keeps the good reports when one fails', async () => {
  const store = memory(); let n = 0;
  await takeSnapshot({ token: 't', store, now, fetchImpl: async () => reply(n++ === 0 ? 429 : 200) });
  assert.match(store.saved['2026-12-16'].errors.page_device, /daily limit/);
  assert.equal(Object.keys(store.saved['2026-12-16'].reports).length, 2);
});
test('fails loudly and saves nothing when everything fails or the token is missing', async () => {
  const store = memory();
  await assert.rejects(takeSnapshot({ token: 't', store, now, fetchImpl: async () => reply(401) }), /expired/);
  await assert.rejects(takeSnapshot({ token: '', store, now }), /not set/);
  assert.deepEqual(store.saved, {});
});
test('exports one line per number and neutralizes formulas', () => {
  assert.deepEqual(toRows({ date: '2026-12-16', reports: { page_device: body } }),
    [['2026-12-16', 'page_device', 'Traffic', 'URL=https://www.skytraveljm.com/medjugorje?fbclid=abc#x | Device=Mobile', 'totalSessionCount', '12']]);
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  assert.equal(csvCell('-5'), '"-5"');
});
