// The live demo at rolehop.ai/livedemo: the real hosted page (site/index.html and site/app.js) running on one saved
// board, the fictional Taylor Brooks resume and a real check, with sign-in and the server stood in for by
// site/livedemo.js. Two helpers, with no file or network access so the tests can call them:
//   liveDemoPage(html)       turns site/index.html into site/livedemo.html (scripts/build-site.js, at every build)
//   liveDemoBoard(exported)  turns a board exported from a signed-in browser into site/livedemo-board.json
//                            (npm run build-livedemo), keeping only what the page shows and nothing about the account
import { peopleLinks } from "./people.js";
import { cleanPastCompanies } from "./setup.js";

const SUPABASE_TAG = '<script src="/vendor/supabase.js" defer></script>';
const BANNER = '<p class="demo-banner" style="margin:0;padding:9px 16px;background:var(--ink);color:#fff;font-size:14px;line-height:1.4;text-align:center">' +
  "Live demo: a made-up resume and real roles from a check on <span id=\"demoWhen\">a recent day</span>. " +
  'Sign-in is skipped and nothing is saved to an account. <a href="/" style="color:inherit;font-weight:700">Use Rolehop with your own resume</a></p>';

// The same page, with the demo's stand-in in place of Supabase's library (it must load before app.js), a banner,
// and no search indexing. Throws if site/index.html changed so that a swap would silently miss.
export function liveDemoPage(html) {
  const swaps = [
    [SUPABASE_TAG, '<script src="/livedemo.js" defer></script>'],
    ["<title>Rolehop</title>", '<title>Rolehop live demo</title>\n  <meta name="robots" content="noindex" />'],
    ['<meta property="og:url" content="https://rolehop.ai/" />', '<meta property="og:url" content="https://rolehop.ai/livedemo" />'],
    // Inside the header, not before it: the body is a three-row grid (header, the page, footer), and an extra
    // first row would make the header the row that stretches to fill the window.
    ["<header>", `<header>\n    ${BANNER}`]
  ];
  let out = html;
  for (const [from, to] of swaps) {
    if (out.split(from).length !== 2) throw new Error(`site/index.html should have exactly one ${from}`);
    out = out.replace(from, to);
  }
  const at = (s) => out.indexOf(`<script src="${s}"`);
  if (!(at("/livedemo.js") > -1 && at("/livedemo.js") < at("/app.js"))) throw new Error("livedemo.js has to load before app.js");
  return out;
}

// Only these fields of a role reach the demo: what a card, its math and the tracker read.
const ROLE_FIELDS = ["id", "title", "company", "location", "url", "postedAt", "ageDays", "track", "cohort", "fit", "why", "gap", "dealbreaker", "method", "people"];
const SUMMARY_FIELDS = ["runAt", "method", "model", "companies", "everyCompany", "ownCompanies", "found", "passedFilter", "scored", "aiScored", "gradCount", "columns", "maxAgeDays"];
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

// The line under Filtered out for the roles a short demo board leaves out, so every role that passed is still
// accounted for with a reason.
export const LEFT_OUT_OF_DEMO = "Left out of the live demo to keep the board short";

// exported: { me, setup, check: { latest }, scoring, watchlist } as the console snippet in scripts/build-livedemo.js
// saves it. Returns the demo board, or throws with what to fix. `weights` are the dials a visitor starts from.
// `top` keeps only that many roles with the highest AI fits; the rest, scored or not, are counted under Filtered out
// as LEFT_OUT_OF_DEMO, and the counts on the board follow, so found = passed + filtered out still holds.
// `school` and `pastCompanies` set the alumni and former colleague links. Every role's Reach out links are built
// again with the current src/people.js (up to 8, as a hosted check keeps them), so a fix there reaches the demo
// without a new export.
export function liveDemoBoard(exported, { weights, top, school, pastCompanies } = {}) {
  const latest = exported?.check?.latest;
  const picked = exported?.setup?.picked;
  if (!latest?.results?.length) throw new Error("The export has no board. Run Check my list on rolehop.ai first, then export again.");
  if (!picked || !exported.setup.choices) throw new Error("The export has no saved choices.");
  const byFit = [...latest.results].sort((a, b) => (a.method === "ai" ? 0 : 1) - (b.method === "ai" ? 0 : 1) || (b.fit ?? -1) - (a.fit ?? -1));
  const kept = top ? byFit.slice(0, top) : latest.results;
  const waiting = kept.filter((r) => r.method !== "ai").length;
  if (waiting) throw new Error(`${waiting} role(s) on the board have no AI fit yet. Run Check my list again until every role has one, then export.`);
  const leftOut = latest.results.length - kept.length;

  const schoolFor = (school ?? picked.school ?? "").trim();
  const pastFor = cleanPastCompanies(pastCompanies ?? picked.pastCompanies ?? []);
  const results = kept.map((r) => ({ ...pick(r, ROLE_FIELDS), people: peopleLinks(r, { networkSchools: schoolFor ? [schoolFor] : [], pastCompanies: pastFor }, { limit: 8 }) }));
  const summary = pick(latest.summary, SUMMARY_FIELDS);
  let droppedByReason = latest.droppedByReason || [];
  if (leftOut) {
    Object.assign(summary, { passedFilter: results.length, scored: results.length, aiScored: results.length, gradCount: results.filter((r) => r.cohort === "2027 grad").length });
    droppedByReason = [...droppedByReason, { reason: LEFT_OUT_OF_DEMO, count: leftOut }].sort((a, b) => b.count - a.count);
  }
  const board = {
    checkedAt: latest.summary?.runAt || null,
    resume: { fileName: "taylor-brooks-resume.md", uploadedAt: exported.me?.resumeUploadedAt || latest.summary?.runAt || null },
    setup: { choices: exported.setup.choices, picked: { ...picked, school: schoolFor, pastCompanies: pastFor } },
    board: { summary, results, droppedByReason },
    scoring: { weights: weights || exported.scoring?.weights || {}, context: exported.scoring?.context || null },
    watchlist: {
      companies: (exported.watchlist?.companies || []).map((c, i) => ({ ...pick(c, ["company", "ats", "system", "board", "addedAt"]), id: i + 1 })),
      max: exported.watchlist?.max || 25,
      systems: exported.watchlist?.systems || []
    }
  };
  const text = JSON.stringify(board);
  if (EMAIL.test(text)) throw new Error(`The board has an email address in it (${text.match(EMAIL)[0].replace(/^.*@/, "...@")}). The demo is public, so take it out first.`);
  if (/eyJ[A-Za-z0-9_-]{20,}/.test(text)) throw new Error("The board has something that looks like a sign-in token in it.");
  return board;
}
