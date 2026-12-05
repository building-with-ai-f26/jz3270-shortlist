// `npm run refresh-directory` fills the development database with the open directory's companies, the way the
// hourly cron does on production (src/cloud/directory.js), for trying "Every company" on a laptop. With no
// arguments it runs all 24 slices one after another (about 9,700 companies, a few minutes); `-- --slice 3` runs
// one. It needs the dev project's SUPABASE_URL and SUPABASE_SECRET_KEY in .env and refuses production. Free: it
// only reads public job boards.
import { loadEnv } from "../src/env.js";
import { ROOT } from "../src/pipeline.js";
import { refreshDirectory, directorySlice, DIRECTORY_SLICES } from "../src/cloud/directory.js";
import { serverEnv } from "../src/cloud/supabase.js";

loadEnv(ROOT);
if ((process.env.SUPABASE_URL || "").includes("ohagjyhptkisbynowupl")) {
  console.error("This fills the development database only. Point SUPABASE_URL in .env at the dev project.");
  process.exit(1);
}
if (!serverEnv()) {
  console.error("Needs the dev project's SUPABASE_URL and SUPABASE_SECRET_KEY in .env.");
  process.exit(1);
}

const at = process.argv.indexOf("--slice");
const one = at > -1 ? Number(process.argv[at + 1]) : null;
if (one !== null && !(Number.isInteger(one) && one >= 0 && one < DIRECTORY_SLICES)) {
  console.error(`--slice takes a number from 0 to ${DIRECTORY_SLICES - 1}.`);
  process.exit(1);
}
const slices = one === null ? Array.from({ length: DIRECTORY_SLICES }, (_, i) => i) : [one];
const total = { boards: 0, failed: 0, found: 0, saved: 0, seconds: 0 };
for (const slice of slices) {
  const s = await refreshDirectory(slice);
  console.log(`Slice ${slice}: ${s.boards} companies in ${s.seconds} seconds, ${s.found.toLocaleString("en-US")} open roles, ` +
    `${s.saved.toLocaleString("en-US")} from the last 30 days saved, ${s.boardsFailed} boards failed.`);
  for (const k of Object.keys(total)) total[k] += s[k === "failed" ? "boardsFailed" : k];
}
if (slices.length > 1) {
  console.log(`All ${slices.length} slices: ${total.boards.toLocaleString("en-US")} companies in ${total.seconds} seconds, ` +
    `${total.found.toLocaleString("en-US")} open roles, ${total.saved.toLocaleString("en-US")} saved, ${total.failed} boards failed.`);
}
