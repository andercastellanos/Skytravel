// Clarity Data Export API: https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-data-export-api
// Limits: 10 requests per project per day, last 1-3 days only, 1,000 rows per response.
const ENDPOINT = 'https://www.clarity.ms/export-data/api/v1/project-live-insights';
const TIME_ZONE = 'America/New_York';

// Three requests a day, which leaves seven for manual checks.
export const REPORTS = {
  page_device: ['URL', 'Device'],
  source_device: ['Source', 'Device'],
  country_device: ['Country/Region', 'Device'],
};

// The job runs just after midnight Eastern, so "the last 24 hours" is the day that ended.
export function snapshotDate(now) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(now.getTime() - 12 * 60 * 60 * 1000));
}

// Keep the page address only: query strings can carry click IDs that identify a visitor.
export function stripQuery(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value.split(/[?#]/)[0] : value;
}

export function cleanMetrics(metrics) {
  return metrics.map((metric) => ({
    ...metric,
    information: (metric.information || []).map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, stripQuery(value)]))),
  }));
}

export async function fetchReport(token, dimensions, fetchImpl = fetch) {
  const url = new URL(ENDPOINT);
  url.searchParams.set('numOfDays', '1');
  dimensions.forEach((name, i) => url.searchParams.set(`dimension${i + 1}`, name));
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const hint = { 401: 'token missing or expired', 403: 'token not allowed', 429: 'daily limit of 10 requests used' }[res.status];
    throw new Error(`Clarity answered ${res.status}${hint ? ` (${hint})` : ''}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Clarity sent an unexpected response');
  return cleanMetrics(data);
}

export async function takeSnapshot({ token, store, now = new Date(), fetchImpl = fetch }) {
  if (!token) throw new Error('CLARITY_API_TOKEN is not set');
  const date = snapshotDate(now);
  const names = Object.keys(REPORTS);
  const results = await Promise.allSettled(names.map((name) => fetchReport(token, REPORTS[name], fetchImpl)));
  const reports = {};
  const errors = {};
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') reports[names.at(i)] = result.value;
    else errors[names.at(i)] = result.reason.message;
  });
  // Never replace a saved day with nothing.
  if (!Object.keys(reports).length) throw new Error(`No Clarity data for ${date}: ${JSON.stringify(errors)}`);
  const snapshot = { date, takenAt: now.toISOString(), hours: 24, reports };
  if (Object.keys(errors).length) snapshot.errors = errors;
  await store.setJSON(date, snapshot);
  return snapshot;
}
