// The shared job boards (CLOUD-PLAN.md, "fetch once, rank per person"). Job boards are public and the same for
// everyone, so the hosted site fetches them once a day into the postings table, and each person's check only
// reads from it. Only the server writes postings (row level security lets signed-in people read them).
//
// It reads every starter company with a working board (324), in three separate passes so one job system's trouble
// never touches the others:
//   * Greenhouse, Lever and Ashby: each board's whole list, 8 boards at a time.
//   * Workday: only each company's sitemap (usually its newest 100 jobs, though a few big employers list
//     thousands), with the title and location in each link, 2 companies at a time with pauses and retries. Workday
//     limits how fast one address may ask, and a cloud host shares its addresses, so it gets one request per
//     company a day, no searches, and after 3 refused companies the rest wait for tomorrow. So do the companies
//     not started within WORKDAY_BUDGET_MS, and the order flips each day so the same ones are not always last.
//     The sitemap has no dates or descriptions; a check fills those in from each job's detail page, only for roles
//     about to be scored, and saves them here for everyone (src/cloud/check.js).
//   * SmartRecruiters: each company's whole list, 100 at a time.
import { createRequire } from "node:module";
import { fetchAll, workdaySitemapBoard, smartRecruitersList, WORKDAY_CONCURRENCY } from "../sources.js";
import { pool } from "../pool.js";
import { asServer, ok } from "./supabase.js";

const require = createRequire(import.meta.url);
export const HOSTED_ATS = ["greenhouse", "lever", "ashby", "workday", "smartrecruiters"];
const LISTED_WHOLE = ["greenhouse", "lever", "ashby"];
// A Workday role closes once it has been out of the sitemap for this long, as on the laptop app: the sitemap lists
// only the newest 100, so a role can drop out of it while still open.
export const WORKDAY_CLOSE_DAYS = 2;
// Only roles posted in the last 30 days are kept (the longest window a person can pick), plus undated ones.
export const KEEP_DAYS = 30;
const MAX_DESCRIPTION = 8000;
const BATCH = 500;

export function hostedStarter() {
  return require("../../config/starter-watchlist.json").companies.filter((c) => HOSTED_ATS.includes(c.ats));
}

function isoOrNull(value) {
  const t = value ? Date.parse(value) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

// One fetched board becomes rows for the postings table. Greenhouse lists roles without their description, and
// Workday's sitemap without a date, so those rows leave the column out (an upsert then keeps one filled in by an
// earlier check).
export function toRows(result, now = Date.now()) {
  const seen = new Date(now).toISOString();
  const oldest = now - KEEP_DAYS * 86400000;
  return result.postings
    .map((p) => ({ p, postedAt: isoOrNull(p.postedAt) }))
    .filter(({ postedAt }) => !postedAt || Date.parse(postedAt) >= oldest)
    .map(({ p, postedAt }) => {
      const row = {
        id: p.id,
        ats: result.entry.ats,
        board: result.entry.board,
        company: result.entry.company,
        title: (p.title || "").slice(0, 300) || "(untitled)",
        location: (p.location || "").slice(0, 300),
        url: p.url || null,
        department: (p.department || "").slice(0, 200),
        last_seen: seen,
        closed_at: null
      };
      if (postedAt) row.posted_at = postedAt;
      else if (result.entry.ats !== "workday") row.posted_at = null;
      if (p.text) row.description = p.text.slice(0, MAX_DESCRIPTION);
      return row;
    });
}

// PostgREST's "in" list, with each value quoted so commas or dots in a board name cannot break the filter.
export const inList = (values) => `(${values.map((v) => `"${String(v).replace(/["\\]/g, (c) => `\\${c}`)}"`).join(",")})`;
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export async function upsertPostings(rows, { env, fetchImpl } = {}) {
  // Every row in one request must have the same columns, so rows go in groups by the columns they have.
  const groups = new Map();
  for (const r of rows) {
    const key = Object.keys(r).sort().join();
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  for (const group of groups.values()) {
    for (const batch of chunks(group, BATCH)) {
      await ok(await asServer("/rest/v1/postings?on_conflict=id", {
        method: "POST", body: batch, prefer: "resolution=merge-duplicates,return=minimal", env, fetchImpl
      }), "Saving postings");
    }
  }
}

// Marks roles that left a board as closed, for the boards a pass read without an error. A board that failed or was
// not reached keeps its roles as they were. Workday's sitemap lists only the newest jobs, so its roles close only
// after WORKDAY_CLOSE_DAYS out of it.
async function closeMissing(results, { env, fetchImpl, now }) {
  const runStart = new Date(now).toISOString();
  for (const ats of HOSTED_ATS) {
    const fine = results.filter((r) => !r.error && r.entry.ats === ats).map((r) => r.entry.board);
    const before = ats === "workday" ? new Date(now - WORKDAY_CLOSE_DAYS * 86400000).toISOString() : runStart;
    for (const group of chunks(fine, 60)) {
      const query = `ats=eq.${ats}&board=in.${encodeURIComponent(inList(group))}&last_seen=lt.${encodeURIComponent(before)}&closed_at=is.null`;
      await ok(await asServer(`/rest/v1/postings?${query}`, {
        method: "PATCH", body: { closed_at: runStart }, prefer: "return=minimal", env, fetchImpl
      }), "Closing postings");
    }
  }
}

// The Workday pass stops starting new companies after this long, so the whole fetch ends inside Vercel's 300
// seconds with time left to save and close. A company it did not reach keeps its roles and waits for tomorrow.
export const WORKDAY_BUDGET_MS = 200 * 1000;
export const WORKDAY_NOT_REACHED = "Not reached today: the daily fetch ran out of time before this company.";

// On odd days the Workday companies go in reverse order, so the ones a short fetch did not reach (out of time, or
// after Workday refused 3 companies) go first the next day.
export function workdayOrder(list, now = Date.now()) {
  return Math.floor(now / 86400000) % 2 ? [...list].reverse() : list;
}

// Fetches the boards, saves what is open and recent, marks roles that left a board (or aged past 30 days) as
// closed, and deletes roles closed for over 30 days. A board that fails keeps its roles as they were.
// Each pass saves and closes its own boards as soon as it ends, and Workday saves each company as it is read, so a
// slow Workday day never holds back the other job systems, and a fetch cut short keeps everything read so far.
// `wait` is how Workday's pauses and retries wait, and `clock` tells the time for the Workday budget (tests pass
// their own).
export async function refreshPostings(boards = hostedStarter(), {
  env = process.env, fetchImpl = fetch, now = Date.now(), onBoard, wait, clock = Date.now, workdayBudgetMs = WORKDAY_BUDGET_MS
} = {}) {
  const started = clock();
  const list = boards.filter((b) => HOSTED_ATS.includes(b.ats));
  let done = 0;
  let saved = 0;
  const tick = (r) => {
    done++;
    if (onBoard) onBoard(done, list.length);
    return r;
  };
  const save = async (results) => {
    const rows = results.filter((r) => !r.error).flatMap((r) => toRows(r, now));
    await upsertPostings(rows, { env, fetchImpl });
    saved += rows.length;
  };
  const finish = async (results, { alreadySaved = false } = {}) => {
    if (!alreadySaved) await save(results);
    await closeMissing(results, { env, fetchImpl, now });
    return results;
  };
  const gate = { refused: 0 };
  const readWorkday = async (b) => {
    if (clock() - started > workdayBudgetMs) return tick({ entry: b, postings: [], error: WORKDAY_NOT_REACHED, notReached: true });
    const r = await workdaySitemapBoard(b, fetchImpl, { gate, ...(wait ? { wait } : {}) });
    await save([r]);
    return tick(r);
  };
  const passes = await Promise.all([
    fetchAll(list.filter((b) => LISTED_WHOLE.includes(b.ats)), fetchImpl, 8, { onBoard: () => tick() }).then((r) => finish(r)),
    pool(workdayOrder(list.filter((b) => b.ats === "workday"), now), WORKDAY_CONCURRENCY, readWorkday).then((r) => finish(r, { alreadySaved: true })),
    pool(list.filter((b) => b.ats === "smartrecruiters"), 2, (b) => smartRecruitersList(b, fetchImpl).then(tick)).then((r) => finish(r))
  ]);
  const results = passes.flat();

  const forget = new Date(now - KEEP_DAYS * 86400000).toISOString();
  await ok(await asServer(`/rest/v1/postings?closed_at=lt.${encodeURIComponent(forget)}`, {
    method: "DELETE", prefer: "return=minimal", env, fetchImpl
  }), "Removing old postings");

  const errors = results.filter((r) => r.error && !r.notReached).map((r) => ({ company: r.entry.company, error: r.error }));
  return {
    boards: list.length,
    boardsFailed: errors.length,
    notReached: results.filter((r) => r.notReached).length,
    errors: errors.slice(0, 20),
    found: results.reduce((n, r) => n + r.postings.length, 0),
    saved,
    seconds: Math.round((clock() - started) / 1000)
  };
}
