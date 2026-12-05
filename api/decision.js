// GET /api/decision: this person's decisions (saved, applied, or passed with a reason), newest first, read as the
// person (row level security). They are the tracker on the page and its spreadsheet download.
// POST /api/decision { postingId, decision, reason }: save, apply, pass with a reason, or "clear" to undo.
//
// The role's snapshot comes from the person's own latest board, or from their earlier decision on it, never from
// the request, so nobody can store a made-up role or decide on a posting from someone else's board. Signed-in
// browsers cannot write the decisions table (migration 20261122201103), so the server writes it, always with the
// user id Supabase confirmed. Start over keeps decisions; Delete my account removes them with the account.
import { asUser, asServer, readAll, ok } from "../src/cloud/supabase.js";
import { latestCheck } from "../src/cloud/check.js";
import { decisionProblem, snapshot } from "../src/decision-rules.js";
import { handle, json, requireUser, readJsonBody, HttpError } from "../src/cloud/http.js";

const q = encodeURIComponent;
// At most this many saves, applications and passes in an hour per person; far more than anyone clicks.
export const DECISIONS_PER_HOUR = 120;
const MAX_ID = 300;

const shape = (row) => ({ postingId: row.posting_id, decision: row.decision, reason: row.reason, snapshot: row.snapshot, decidedAt: row.decided_at });

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  const rows = await readAll((path, opts) => asUser(user, path, opts),
    `/rest/v1/decisions?select=posting_id,decision,reason,snapshot,decided_at&user_id=eq.${q(user.id)}&order=decided_at.desc`, { max: 5000 });
  return json({ decisions: rows.map(shape) });
});

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJsonBody(request, 1000);
  const postingId = body.postingId;
  if (typeof postingId !== "string" || !postingId || postingId.length > MAX_ID) throw new HttpError("Pick a role first.");
  const problem = decisionProblem(body.decision, body.reason);
  if (problem) throw new HttpError(problem);
  const mine = `user_id=eq.${q(user.id)}&posting_id=eq.${q(postingId)}`;

  if (body.decision === "clear") {
    await ok(await asServer(`/rest/v1/decisions?${mine}`, { method: "DELETE", prefer: "return=minimal" }), "Undoing your decision");
    return json({ cleared: true, postingId });
  }

  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const recent = await readAll((path, opts) => asUser(user, path, opts),
    `/rest/v1/decisions?select=posting_id&user_id=eq.${q(user.id)}&decided_at=gte.${q(hourAgo)}`, { max: DECISIONS_PER_HOUR + 1 });
  if (recent.length >= DECISIONS_PER_HOUR) throw new HttpError("That is a lot of decisions in one hour. Try again a little later.", 429);

  // The role as this person's board showed it, or as it was saved when they first decided on it.
  const board = await latestCheck(user);
  const role = (board?.results || []).find((r) => r.id === postingId);
  let snap = role ? snapshot({ role, from: "board", method: role.method || null }) : null;
  if (!snap) {
    const res = await ok(await asUser(user, `/rest/v1/decisions?select=snapshot&${mine}`), "Reading your decision");
    snap = (await res.json())[0]?.snapshot || null;
  }
  if (!snap) throw new HttpError("That role is not on your latest board. Run a check and try again.");

  const row = {
    user_id: user.id, posting_id: postingId, decision: body.decision,
    reason: body.decision === "passed" ? body.reason : null, snapshot: snap, decided_at: new Date().toISOString()
  };
  await ok(await asServer("/rest/v1/decisions?on_conflict=user_id,posting_id", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: row
  }), "Saving your decision");
  return json({ decision: shape(row) });
});
