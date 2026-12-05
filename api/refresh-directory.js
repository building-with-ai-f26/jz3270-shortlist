// GET /api/refresh-directory: one hourly slice of the open directory's companies into the shared postings
// (src/cloud/directory.js), for the "Every company" choice. Vercel's cron calls it every hour on production
// (vercel.json) with "Authorization: Bearer <CRON_SECRET>"; any other caller is refused. The slice is the hour in
// UTC, so every company is fetched once a day. On a laptop, use `npm run refresh-directory`, which fills the
// development database.
import { refreshDirectory, DIRECTORY_SLICES } from "../src/cloud/directory.js";
import { handle, json, HttpError, cronAuthorized } from "../src/cloud/http.js";

export const GET = handle(async (request) => {
  if (!cronAuthorized(request)) throw new HttpError("Not allowed.", 401);
  const slice = new Date().getUTCHours() % DIRECTORY_SLICES;
  return json({ slice, ...(await refreshDirectory(slice)) });
});
