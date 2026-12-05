// "Add a company" (step 5 of the showcase plan): a person pastes a company's careers link, and that company joins
// their own list (the watchlist table, which only the server writes). Their checks read it next to their sectors,
// and the daily fetch reads every company anyone has added (api/refresh-postings.js).
//
// Safety, in order:
//   * Only links on the five job systems' own hosts are read (parseBoardUrl), and a board name must be plain
//     letters, digits, dots, dashes and underscores, so the server only ever asks those job systems' own addresses.
//   * A name a person types stays on their own board. The shared postings, which "Every company" shows to
//     everyone, take the company's name from the starter list or the open directory, or else from the link.
//   * Every add counts toward 10 an hour, whether the board answered or not, and Remove only marks the row, so
//     removing and adding again cannot get past it. The same board is not fetched again within 10 minutes.
import { parseBoardUrl, fetchBoard, workdaySitemapBoard, smartRecruitersList, WORKDAY_THROTTLED } from "../sources.js";
import { hostedStarter, toRows, upsertPostings } from "./postings.js";
import { fullDirectory, directoryBoards } from "./directory.js";
import { asServer, readAll, ok } from "./supabase.js";

export const MAX_COMPANIES = 25;
export const ADDS_PER_HOUR = 10;
export const SAME_BOARD_MINUTES = 10;
export const MAX_LINK = 500;
// A removed company's row is kept this long, only so the limits above hold, then erased.
export const KEEP_REMOVED_MS = 3600000;
export const MAX_NAME = 80;
// The daily fetch reads at most this many added companies that no other fetch reads, first added first, and at
// most this many of them on Workday, which answers slowly and limits how fast one address may ask.
export const MAX_ADDED_BOARDS = 600;
export const MAX_ADDED_WORKDAY = 50;
export const SYSTEMS = "Greenhouse, Lever, Ashby, Workday or SmartRecruiters";
export const ATS_LABEL = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", workday: "Workday", smartrecruiters: "SmartRecruiters" };

const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const WORKDAY_TENANT = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/;
const key = (b) => `${b.ats}:${String(b.board).toLowerCase()}`;

// A careers link becomes { ats, board, url } (url only for Workday), or null when Rolehop cannot read it.
export function readLink(link) {
  const text = typeof link === "string" ? link.trim() : "";
  if (!text || text.length > MAX_LINK || /\s/.test(text)) return null;
  const parsed = parseBoardUrl(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  if (!parsed) return null;
  if (parsed.ats === "workday") {
    const [tenant, site, extra] = parsed.board.split("/");
    if (extra !== undefined || !WORKDAY_TENANT.test(tenant) || !SLUG.test(site)) return null;
    return { ats: "workday", board: parsed.board, url: parsed.url };
  }
  return SLUG.test(parsed.board) ? { ats: parsed.ats, board: parsed.board } : null;
}

// "goldman-sachs" or "jpmc/jpmc_careers" becomes "Goldman Sachs" or "Jpmc", for boards nobody has named.
export function nameFromBoard(board) {
  const words = String(board).split("/")[0].split(/[-_.]+/).filter(Boolean);
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ").slice(0, MAX_NAME) || String(board).slice(0, MAX_NAME);
}

// A name a person typed: plain text on one line, or nothing.
export function cleanName(name) {
  if (typeof name !== "string") return "";
  return name.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
}

// The board as the starter list or the directory spells it (board names are matched without case, so the same
// company never gets two sets of postings), with its known name, and whether another fetch already reads it.
export function knownBoard(found) {
  const k = key(found);
  const starter = hostedStarter().find((b) => key(b) === k);
  if (starter) return { ...found, board: starter.board, url: starter.url || found.url, company: starter.company, fetchedElsewhere: true };
  const listed = fullDirectory().find((b) => key(b) === k);
  const hourly = directoryBoards().some((b) => key(b) === k);
  if (listed) return { ...found, board: listed.board, company: listed.company, fetchedElsewhere: hourly };
  return { ...found, company: nameFromBoard(found.board), fetchedElsewhere: false };
}

// One board, the way the daily fetch reads it: Greenhouse, Lever and Ashby whole, Workday's sitemap, and a short
// SmartRecruiters list.
export function fetchOne(entry, fetchImpl = fetch, opts = {}) {
  if (entry.ats === "workday") return workdaySitemapBoard(entry, fetchImpl, opts);
  if (entry.ats === "smartrecruiters") return smartRecruitersList(entry, fetchImpl, { maxPages: 3 });
  return fetchBoard(entry, fetchImpl);
}
export const workdayBusy = (result) => result.entry.ats === "workday" && result.error === WORKDAY_THROTTLED;

// Saves what a newly added board lists into the shared postings, so the person's next check has it today.
export async function savePostings(result, { env, fetchImpl, now = Date.now() } = {}) {
  const rows = toRows(result, now);
  await upsertPostings(rows, { env, fetchImpl });
  return rows.length;
}

// Erases removed companies once the limits no longer need them: one person's on each add, everyone's after the
// daily fetch, so a removed company is gone within a day.
export async function forgetRemoved({ userId, env = process.env, fetchImpl = fetch, now = Date.now() } = {}) {
  const before = encodeURIComponent(new Date(now - KEEP_REMOVED_MS).toISOString());
  const who = userId ? `user_id=eq.${encodeURIComponent(userId)}&` : "";
  await ok(await asServer(`/rest/v1/watchlist?${who}removed_at=lt.${before}`, { method: "DELETE", prefer: "return=minimal", env, fetchImpl }),
    "Erasing removed companies");
}

// Every company people have added that no other fetch reads, for the daily fetch: each board once, under its
// known name or the name from its link (never a name someone typed).
export async function addedBoards({ env = process.env, fetchImpl = fetch } = {}) {
  const rows = await readAll((path, opts) => asServer(path, { ...opts, env, fetchImpl }),
    "/rest/v1/watchlist?select=ats,board,url&removed_at=is.null&order=added_at", { max: 20000 });
  const seen = new Set(hostedStarter().map(key));
  for (const b of directoryBoards()) seen.add(key(b));
  const out = [];
  let workday = 0;
  for (const r of rows) {
    if (out.length >= MAX_ADDED_BOARDS) break;
    const found = r.ats === "workday" ? readLink(r.url || "") : { ats: r.ats, board: r.board };
    if (!found || seen.has(key(found))) continue;
    if (found.ats === "workday" && ++workday > MAX_ADDED_WORKDAY) continue;
    seen.add(key(found));
    const listed = fullDirectory().find((b) => key(b) === key(found));
    out.push({ ...found, company: listed?.company || nameFromBoard(found.board) });
  }
  return out;
}
