// Every company in the open directory (step 4b of the showcase plan): which companies, the hourly slices, the
// cron route, and the database search a check sends. Fake fetch only; nothing here reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { directoryBoards, directorySlice, sliceOf, everyCompanyCount, DIRECTORY_SLICES } from "../src/cloud/directory.js";
import { hostedStarter } from "../src/cloud/postings.js";
import { everyCompanyQuery } from "../src/cloud/check.js";
import { GET as refreshDirectory } from "../api/refresh-directory.js";

const ENV = {
  SUPABASE_URL: "https://dev-ref.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "sb_secret_fake_for_tests_only",
  CRON_SECRET: "a-long-cron-secret-for-tests"
};
async function withEnv(vars, fn) {
  const saved = { ...process.env };
  Object.assign(process.env, vars);
  try { return await fn(); } finally { process.env = saved; }
}
async function withFetch(fake, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const key = (b) => `${b.ats}:${b.board}`.toLowerCase();

test("the directory adds every company the starter list does not already have", () => {
  const boards = directoryBoards();
  const starter = new Set(hostedStarter().map(key));
  assert.ok(boards.length > 9000, `${boards.length} companies`);
  assert.ok(boards.every((b) => ["greenhouse", "lever", "ashby"].includes(b.ats) && b.board && b.company));
  assert.ok(!boards.some((b) => starter.has(key(b))), "a starter company is fetched once, by the daily fetch");
  assert.equal(new Set(boards.map(key)).size, boards.length, "no board twice");
  assert.equal(everyCompanyCount(), hostedStarter().length + boards.length);
});

test("24 hourly slices cover every directory company once, evenly, and a company keeps its slice", () => {
  const sizes = Array.from({ length: DIRECTORY_SLICES }, (_, i) => directorySlice(i).length);
  assert.equal(sizes.reduce((a, b) => a + b, 0), directoryBoards().length);
  const mean = directoryBoards().length / DIRECTORY_SLICES;
  assert.ok(sizes.every((n) => n > mean * 0.8 && n < mean * 1.2), `slices of ${Math.min(...sizes)} to ${Math.max(...sizes)}`);
  const one = { ats: "greenhouse", board: "acme" };
  assert.equal(sliceOf(one), sliceOf({ ...one, company: "Renamed" }), "the slice comes from the board alone");
  assert.equal(sliceOf(one), sliceOf({ ats: "Greenhouse", board: "ACME" }));
});

test("the hourly fetch needs the cron secret and reads only this hour's slice", async () => {
  await withEnv(ENV, async () => {
    assert.equal((await refreshDirectory(new Request("https://site.test/api/refresh-directory"))).status, 401);
    const boards = [];
    const fake = async (url, opts = {}) => {
      if (url.startsWith(ENV.SUPABASE_URL)) return { ok: true, status: 201, headers: new Headers(), json: async () => null };
      boards.push(url);
      return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
    };
    await withFetch(fake, async () => {
      const hour = new Date().getUTCHours();
      const res = await refreshDirectory(new Request("https://site.test/api/refresh-directory", { headers: { Authorization: `Bearer ${ENV.CRON_SECRET}` } }));
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.slice, hour % DIRECTORY_SLICES);
      assert.equal(body.boards, directorySlice(body.slice).length);
      assert.equal(boards.length, body.boards, "one request per company in the slice, none outside it");
    });
  });
});

test("the database search names each title word and place, quoted, and a blank place still counts", () => {
  const since = "2026-11-21T00:00:00.000Z";
  const query = decodeURIComponent(everyCompanyQuery({ titleInclude: ["Strategy", 'Odd "word"'], locations: ["Cambridge, MA", "Remote"] }, since));
  assert.match(query, /^closed_at=is\.null&and=\(/);
  assert.ok(query.includes(`or(posted_at.gte.${since},posted_at.is.null)`));
  assert.ok(query.includes('title.ilike."*Strategy*"'));
  assert.ok(query.includes('title.ilike."*Odd \\"word\\"*"'), "a quote inside a word cannot end the value");
  assert.ok(query.includes('location.ilike."*Cambridge, MA*"'), "a comma stays inside its quotes");
  assert.ok(query.includes("location.is.null") && query.includes('location.eq.""'), "a role with no place is never left out, as in the filter");
  assert.ok(!decodeURIComponent(everyCompanyQuery({ titleInclude: ["MBA"], locations: [] }, since)).includes("location"), "no cities, no place search");
  assert.throws(() => everyCompanyQuery({ titleInclude: [] }, since), /kind of role/);
});

test("the functions that read the directory carry it to Vercel, and the hourly cron points at a real file", () => {
  const vercel = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  for (const fn of ["api/refresh-directory.js", "api/check.js", "api/setup.js"]) {
    assert.equal(vercel.functions[fn]?.includeFiles, "config/ats-directory.csv", fn);
  }
  const hourly = vercel.crons.find((c) => c.path === "/api/refresh-directory");
  assert.equal(hourly?.schedule, "20 * * * *", "every hour, apart from the daily fetch at 10:00");
});
