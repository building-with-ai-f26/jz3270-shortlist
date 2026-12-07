// The live demo at rolehop.ai/livedemo: the real hosted page (site/index.html and site/app.js) running on one saved
// board, the fictional Taylor Brooks resume and a real check, with sign-in and the server stood in for by
// site/livedemo.js. Two helpers, with no file or network access so the tests can call them:
//   liveDemoPage(html)       turns site/index.html into site/livedemo.html (scripts/build-site.js, at every build)
//   liveDemoBoard(exported)  turns a board exported from a signed-in browser into site/livedemo-board.json
//                            (npm run build-livedemo), keeping only what the page shows and nothing about the account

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
    ["<body>", `<body>\n  ${BANNER}`]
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

// exported: { me, setup, check: { latest }, scoring, watchlist } as the console snippet in scripts/build-livedemo.js
// saves it. Returns the demo board, or throws with what to fix. `weights` are the dials a visitor starts from.
export function liveDemoBoard(exported, { weights } = {}) {
  const latest = exported?.check?.latest;
  const picked = exported?.setup?.picked;
  if (!latest?.results?.length) throw new Error("The export has no board. Run Check my list on rolehop.ai first, then export again.");
  if (!picked || !exported.setup.choices) throw new Error("The export has no saved choices.");
  const waiting = latest.results.filter((r) => r.method !== "ai").length;
  if (waiting) throw new Error(`${waiting} role(s) on the board have no AI fit yet. Run Check my list again until every role has one, then export.`);

  const results = latest.results.map((r) => pick(r, ROLE_FIELDS));
  const board = {
    checkedAt: latest.summary?.runAt || null,
    resume: { fileName: "taylor-brooks-resume.md", uploadedAt: exported.me?.resumeUploadedAt || latest.summary?.runAt || null },
    setup: { choices: exported.setup.choices, picked: { ...picked } },
    board: { summary: pick(latest.summary, SUMMARY_FIELDS), results, droppedByReason: latest.droppedByReason || [] },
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
