// GET /api/scoring: this person's dials (the "Tune your ranking" panel under Check my list) and what the score
// math needs from their choices. POST /api/scoring { weights }: save the dials.
//
// The math is the laptop app's (src/yourscore.js, which the page runs itself) and so are the checks (cleanWeights
// in src/setup.js). Dials only add or take away points on the page, at most 25 either way: saving never starts a
// check, never asks the AI again, and changes nothing about what is fetched or filtered. The dials are saved in
// the person's preferences as `weights`, which saving What you want keeps.
import { asUser, asServer, ok } from "../src/cloud/supabase.js";
import { scoringContext, cleanWeights } from "../src/setup.js";
import { EMPTY_WEIGHTS } from "../src/yourscore.js";
import { RECRUITING, DEFAULT_RECRUITING } from "../src/filter.js";
import { handle, json, requireUser, readJsonBody, HttpError } from "../src/cloud/http.js";

const q = encodeURIComponent;
// The same per-person gap between saves as What you want; the page waits until a dial stops moving.
const SAVE_GAP_MS = 2000;

// The laptop app's context, plus the name of the first column, which follows what this person is recruiting for.
export function hostedContext(prefs = {}) {
  const r = RECRUITING[prefs.setup?.recruiting] || RECRUITING[DEFAULT_RECRUITING];
  const context = scoringContext({ ...prefs, setup: { roles: [], cities: [], ...(prefs.setup || {}) } });
  return { ...context, programs: { label: r.columns[0].title, part: r.kind === "internship" ? "MBA summer internship" : `${r.year} or new grad role` } };
}

// Saved dials that no longer pass the checks (a kind of role removed since, say) start from nothing rather than
// breaking the board.
export function savedWeights(prefs) {
  try { return cleanWeights(prefs?.weights || {}); } catch { return { ...EMPTY_WEIGHTS }; }
}

async function current(user) {
  const res = await ok(await asUser(user, `/rest/v1/preferences?select=prefs,updated_at&user_id=eq.${q(user.id)}`), "Reading your choices");
  const row = (await res.json())[0];
  return { prefs: row?.prefs || null, updatedAt: row?.updated_at || null };
}

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  const { prefs } = await current(user);
  return json({ weights: savedWeights(prefs), context: hostedContext(prefs || {}) });
});

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJsonBody(request, 8000);
  if (!body.weights || typeof body.weights !== "object" || Array.isArray(body.weights)) throw new HttpError("Send the dials to save.");
  let weights;
  try { weights = cleanWeights(body.weights); } catch (err) { throw new HttpError(err.message); }

  const { prefs, updatedAt } = await current(user);
  if (!prefs?.setup) throw new HttpError("Pick what you want first, then tune your ranking.");
  if (updatedAt && Date.now() - Date.parse(updatedAt) < SAVE_GAP_MS) throw new HttpError("Saving too fast. Wait a moment and try again.", 429);
  await ok(await asServer("/rest/v1/preferences?on_conflict=user_id", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { user_id: user.id, prefs: { ...prefs, weights } }
  }), "Saving your dials");
  return json({ saved: true, weights });
});
