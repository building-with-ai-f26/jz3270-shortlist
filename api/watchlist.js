// GET /api/watchlist: this person's own companies, the ones they added from a careers link (step 5 of the
// showcase plan). POST /api/watchlist { link, name }: add one. DELETE /api/watchlist?id=<row>: remove one.
//
// How a link is read, named and limited is in src/cloud/watchlist.js. Signed-in browsers cannot write the
// watchlist table (migration 20261122201103), so the server writes it, always with the user id Supabase confirmed.
// A new board is fetched once here, to prove it answers and to put its roles in the shared postings today; boards
// the daily or hourly fetch already reads are not fetched again. Start over keeps the list; Delete my account
// removes it.
import { asUser, asServer, readAll, ok } from "../src/cloud/supabase.js";
import {
  readLink, cleanName, knownBoard, fetchOne, savePostings, workdayBusy, forgetRemoved,
  MAX_COMPANIES, ADDS_PER_HOUR, SAME_BOARD_MINUTES, SYSTEMS, ATS_LABEL
} from "../src/cloud/watchlist.js";
import { handle, json, requireUser, readJsonBody, HttpError } from "../src/cloud/http.js";

const q = encodeURIComponent;
const HOUR = 3600000;

const shape = (r) => ({ id: r.id, company: r.company, ats: r.ats, system: ATS_LABEL[r.ats] || r.ats, board: r.board, addedAt: r.added_at });

async function ownRows(user) {
  return readAll((path, opts) => asUser(user, path, opts),
    `/rest/v1/watchlist?select=id,company,ats,board,url,added_at,removed_at&user_id=eq.${q(user.id)}&order=added_at`, { max: 500 });
}
const active = (rows) => rows.filter((r) => !r.removed_at);

// One write for every add: the board joins the list, or (removedAt set) the attempt is only counted.
async function saveRow(user, entry, name, { removedAt = null, now }) {
  const row = {
    user_id: user.id, company: name || entry.company, ats: entry.ats, board: entry.board,
    url: entry.ats === "workday" ? entry.url : null, added_at: now, removed_at: removedAt
  };
  const res = await ok(await asServer("/rest/v1/watchlist?on_conflict=user_id,ats,board&select=id", {
    method: "POST", prefer: "resolution=merge-duplicates,return=representation", body: row
  }), "Saving your company");
  const saved = await res.json().catch(() => null);
  return { ...row, id: Array.isArray(saved) ? saved[0]?.id : undefined };
}

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  return json({ companies: active(await ownRows(user)).map(shape), max: MAX_COMPANIES, systems: SYSTEMS });
});

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJsonBody(request, 1500);
  const found = readLink(body.link);
  if (!found) throw new HttpError(`Rolehop reads job boards on ${SYSTEMS}. Paste the link to the company's jobs page on one of those.`);
  const entry = knownBoard(found);
  const name = cleanName(body.name);

  const rows = await ownRows(user);
  const now = Date.now();
  const same = rows.find((r) => r.ats === entry.ats && r.board.toLowerCase() === entry.board.toLowerCase());
  if (same && !same.removed_at) return json({ added: false, company: shape(same), note: `${same.company} is already on your list.` });
  if (active(rows).length >= MAX_COMPANIES) throw new HttpError(`Your list holds ${MAX_COMPANIES} companies. Remove one to add another.`);
  if (rows.filter((r) => now - Date.parse(r.added_at) < HOUR).length >= ADDS_PER_HOUR) {
    throw new HttpError(`That is ${ADDS_PER_HOUR} companies in one hour. Try again a little later.`, 429);
  }
  const iso = new Date(now).toISOString();

  // The same board within 10 minutes: no second fetch. An attempt that failed is saved as removed a moment before
  // it was added, so it counts toward the limit but was never on the list.
  if (same && now - Date.parse(same.added_at) < SAME_BOARD_MINUTES * 60000) {
    if (same.removed_at && Date.parse(same.removed_at) < Date.parse(same.added_at)) throw new HttpError(`That board did not answer a few minutes ago. Check the link, or try again in ${SAME_BOARD_MINUTES} minutes.`);
    const row = await saveRow(user, { ...entry, url: same.url || entry.url }, name || same.company, { now: iso });
    return json({ added: true, company: shape(row), note: `${row.company} is back on your list.` });
  }

  if (entry.fetchedElsewhere) {
    const row = await saveRow(user, entry, name, { now: iso });
    await forgetRemoved({ userId: user.id });
    return json({ added: true, company: shape(row), note: `Added ${row.company}. Rolehop already reads its board every day, so your next check includes it.` });
  }

  const result = await fetchOne(entry);
  if (result.error && !workdayBusy(result)) {
    await saveRow(user, entry, name, { removedAt: new Date(now - 1).toISOString(), now: iso });
    throw new HttpError(`That board did not answer (${result.error}). Check the link and try again.`);
  }
  const saved = result.error ? 0 : await savePostings(result, { now });
  const row = await saveRow(user, entry, name, { now: iso });
  await forgetRemoved({ userId: user.id });
  const note = result.error
    ? `Added ${row.company}. Workday asked Rolehop to slow down, so its roles arrive with the next daily fetch.`
    : `Added ${row.company}: ${result.postings.length.toLocaleString("en-US")} open roles, ${saved.toLocaleString("en-US")} from the last 30 days. Your next check includes them.`;
  return json({ added: true, company: shape(row), found: result.postings.length, saved, note });
});

export const DELETE = handle(async (request) => {
  const user = await requireUser(request);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^\d{1,18}$/.test(id)) throw new HttpError("Pick a company to remove.");
  const res = await ok(await asServer(`/rest/v1/watchlist?id=eq.${id}&user_id=eq.${q(user.id)}&removed_at=is.null`, {
    method: "PATCH", body: { removed_at: new Date().toISOString() }, prefer: "return=representation"
  }), "Removing your company");
  const removed = await res.json().catch(() => []);
  if (!Array.isArray(removed) || !removed.length) throw new HttpError("That company is not on your list.", 404);
  return json({ removed: true, id: Number(id) });
});
