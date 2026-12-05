// GET /api/refresh-postings: the daily fetch of the shared job boards (src/cloud/postings.js): every starter
// company, plus every company people added from a careers link that no other fetch reads. Vercel's cron
// calls it once a day on production (vercel.json) with "Authorization: Bearer <CRON_SECRET>"; any other caller
// is refused. Jordan can also start it from Vercel (Settings, Cron Jobs, Run). On a laptop, use
// `npm run refresh-postings`, which fills the development database.
import { refreshPostings, hostedStarter } from "../src/cloud/postings.js";
import { addedBoards, forgetRemoved } from "../src/cloud/watchlist.js";
import { handle, json, HttpError, cronAuthorized } from "../src/cloud/http.js";

export const GET = handle(async (request) => {
  if (!cronAuthorized(request)) throw new HttpError("Not allowed.", 401);
  // If people's companies cannot be read, the starter companies are still fetched.
  const added = await addedBoards().catch(() => []);
  const summary = await refreshPostings([...hostedStarter(), ...added]);
  // Companies people removed are erased here, so none is kept more than a day.
  const erased = await forgetRemoved().then(() => true, () => false);
  return json({ ...summary, added: added.length, removedErased: erased });
});
