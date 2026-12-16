// Saves Clarity's numbers once a day, because Clarity's API only reaches back three days.
// Stored privately in Netlify Blobs, store "clarity-daily", one entry per day (key: YYYY-MM-DD).
// Needs CLARITY_API_TOKEN in Netlify (Clarity > Settings > Data Export). Read it with: npm run clarity:export
import { getStore } from '@netlify/blobs';
import { takeSnapshot } from './_lib/clarity.mjs';

export default async () => {
  const { date, reports, errors } = await takeSnapshot({
    token: process.env.CLARITY_API_TOKEN,
    store: getStore('clarity-daily'),
  });
  console.log(`Clarity ${date}: saved ${Object.keys(reports).join(', ')}`);
  if (errors) console.error(`Clarity ${date}: missing ${JSON.stringify(errors)}`);
};

// 05:10 UTC = 12:10 a.m. Eastern in winter, 1:10 a.m. in summer.
export const config = { schedule: '10 5 * * *' };
