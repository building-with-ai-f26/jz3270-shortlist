// `npm run build-livedemo -- --from <export.json>` builds site/livedemo-board.json, the saved board behind the live
// demo at rolehop.ai/livedemo (src/livedemo.js, site/livedemo.js). The board comes from a real check on the
// hosted site, signed in with the account that holds the fictional Taylor Brooks resume:
//   1. On rolehop.ai, set the choices narrow enough that 5 to 10 roles pass (one kind of role, one city, 7 days,
//      one or two sectors), and run Check my list until every role has an AI fit.
//   2. Open the browser's console (View, Developer, JavaScript Console), paste the snippet that
//      `npm run build-livedemo` prints, and press Return. It downloads rolehop-livedemo-export.json. It reads the
//      sign-in token only to ask the site for this account's own board, and never prints it.
//   3. npm run build-livedemo -- --from ~/Downloads/rolehop-livedemo-export.json
//      Add `--top 10` to keep only the 10 highest AI fits; the rest are counted under Filtered out as "Left out of
//      the live demo to keep the board short", so nothing disappears without a reason. Add `--school "NYU Stern"`
//      for alumni links on every role (the fictional resume's school would find nobody on LinkedIn), and
//      `--past "Microsoft"` for former colleague links (Taylor Brooks was a product manager there).
// The demo is public: the build keeps only what the page shows, starts the dials at zero, and refuses a board with
// an email address or a sign-in token in it. Review the choices it prints before committing.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { liveDemoBoard, LEFT_OUT_OF_DEMO } from "../src/livedemo.js";
import { cleanWeights } from "../src/setup.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site", "livedemo-board.json");

const SNIPPET = `(async () => {
  const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
  const token = key && JSON.parse(localStorage.getItem(key)).access_token;
  if (!token) return "Sign in on rolehop.ai first.";
  const get = (p) => fetch(p, { headers: { Authorization: "Bearer " + token } }).then((r) => r.json());
  const [me, setup, check, scoring, watchlist] = await Promise.all(["/api/me", "/api/setup", "/api/check", "/api/scoring", "/api/watchlist"].map(get));
  const out = { exportedAt: new Date().toISOString(), me: { resumeUploadedAt: me.resumeUploadedAt }, setup, check: { latest: check.latest }, scoring, watchlist };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" }));
  a.download = "rolehop-livedemo-export.json";
  a.click();
  return "Saved " + (check.latest?.results?.length || 0) + " roles to Downloads.";
})();`;

const i = process.argv.indexOf("--from");
if (i === -1 || !process.argv[i + 1]) {
  console.log("Export the board from rolehop.ai first: sign in with the Taylor Brooks account, run Check my list, then paste this in the browser's console:\n");
  console.log(SNIPPET);
  console.log("\nThen: npm run build-livedemo -- --from ~/Downloads/rolehop-livedemo-export.json");
  process.exit(0);
}

const from = path.resolve(process.argv[i + 1].replace(/^~(?=\/)/, os.homedir()));
let board;
try {
  const t = process.argv.indexOf("--top");
  const top = t > -1 ? Number(process.argv[t + 1]) : null;
  if (t > -1 && !(Number.isInteger(top) && top > 0)) throw new Error("--top takes a whole number, like --top 10.");
  const sc = process.argv.indexOf("--school");
  const school = sc > -1 ? String(process.argv[sc + 1] || "").trim() : undefined;
  if (sc > -1 && !school) throw new Error('--school takes a name, like --school "NYU Stern".');
  const pa = process.argv.indexOf("--past");
  const pastCompanies = pa > -1 ? String(process.argv[pa + 1] || "").split(",") : undefined;
  if (pa > -1 && !pastCompanies.some((c) => c.trim())) throw new Error('--past takes company names, like --past "Microsoft".');
  board = liveDemoBoard(JSON.parse(fs.readFileSync(from, "utf8")), { weights: cleanWeights({}), top, school, pastCompanies });
} catch (err) {
  console.error(`Could not build the live demo board: ${err.message}`);
  process.exit(1);
}

fs.writeFileSync(OUT, `${JSON.stringify(board, null, 1)}\n`);
const { summary, results, droppedByReason } = board.board;
const filtered = droppedByReason.reduce((n, d) => n + d.count, 0);
const p = board.setup.picked;
const labels = (list, keys) => board.setup.choices[list].filter((x) => keys.includes(x.key)).map((x) => x.label).join(", ") || "none";
const day = new Date(board.checkedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
console.log(`Wrote site/livedemo-board.json (${Math.round(fs.statSync(OUT).size / 1024)} KB): a check on ${day}, ${results.length} roles on the board, ${filtered.toLocaleString("en-US")} filtered out.`);
console.log("\nReview before committing (the demo is public):");
console.log(`  Recruiting for: ${p.recruiting}`);
console.log(`  Kinds of role:  ${labels("roles", p.roles)}`);
console.log(`  Cities:         ${labels("cities", p.cities)}`);
console.log(`  Companies:      ${p.everyCompany ? "every company" : labels("sectors", p.sectors)}, last ${p.maxAgeDays} days`);
console.log(`  School:         ${p.school || "none"}`);
console.log(`  Past companies: ${(p.pastCompanies || []).join(", ") || "none"}`);
console.log(`  Looking for:    ${p.lookingFor || "none"}`);
console.log(`  Added companies: ${board.watchlist.companies.map((c) => c.company).join(", ") || "none"}`);
console.log(`  Top roles:      ${results.slice(0, 3).map((r) => `${r.company} ${r.fit}`).join(", ")}`);
if (results.length < 5 || results.length > 10) console.log(`\nNote: ${results.length} roles on the board. Narrow or widen the choices on rolehop.ai for 5 to 10, then export again.`);
if (summary.passedFilter !== results.length) console.log(`Note: ${summary.passedFilter} roles passed the filters but ${results.length} are on the board.`);
const cut = droppedByReason.find((d) => d.reason === LEFT_OUT_OF_DEMO);
if (cut) console.log(`\n${cut.count} more roles passed and are listed under Filtered out as "${cut.reason}".`);
