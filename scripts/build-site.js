// Vercel's build step for the hosted site (vercel.json "buildCommand"): copies Supabase's browser library from
// node_modules into site/vendor/, so the page loads it from our own domain at the exact version pinned in
// package-lock.json, with no outside script host. It also copies src/yourscore.js, the score math the laptop app
// uses, so the hosted dials add the same points, and src/decision-rules.js for the live demo. It also writes
// site/livedemo.html, the live demo at /livedemo, from site/index.html (src/livedemo.js). site/vendor/ and
// site/livedemo.html are gitignored; npm run dev-site runs this too.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { liveDemoPage } from "../src/livedemo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(ROOT, "node_modules", "@supabase", "supabase-js", "dist", "umd", "supabase.js");
const to = path.join(ROOT, "site", "vendor", "supabase.js");
if (!fs.existsSync(from)) {
  console.error("Supabase's browser library is missing. Run npm install first.");
  process.exit(1);
}
fs.mkdirSync(path.dirname(to), { recursive: true });
fs.copyFileSync(from, to);
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", "@supabase", "supabase-js", "package.json"), "utf8")).version;
console.log(`Copied Supabase's browser library ${version} to site/vendor/supabase.js (${Math.round(fs.statSync(to).size / 1024)} KB).`);
fs.copyFileSync(path.join(ROOT, "src", "yourscore.js"), path.join(ROOT, "site", "vendor", "yourscore.js"));
console.log("Copied the score math to site/vendor/yourscore.js.");
fs.copyFileSync(path.join(ROOT, "src", "decision-rules.js"), path.join(ROOT, "site", "vendor", "decision-rules.js"));
fs.writeFileSync(path.join(ROOT, "site", "livedemo.html"), liveDemoPage(fs.readFileSync(path.join(ROOT, "site", "index.html"), "utf8")));
console.log("Copied the decision rules and wrote site/livedemo.html, the live demo.");
