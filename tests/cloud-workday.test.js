// Workday and SmartRecruiters in the hosted site's daily fetch (step 4 of the showcase plan): one sitemap request per
// Workday company, each SmartRecruiters company's whole list, separate passes so one job system's trouble never
// touches the others, and detail pages rebuilt from a database row. Recorded response shapes and a fake Supabase
// only; nothing here reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  workdaySitemapBoard, smartRecruitersList, workdayFetch, detailUrlOf, fillDetails, WORKDAY_THROTTLED, WORKDAY_GIVE_UP_AFTER, SR_PAGE
} from "../src/sources.js";
import { refreshPostings, toRows, hostedStarter, HOSTED_ATS, WORKDAY_CLOSE_DAYS, workdayOrder, WORKDAY_NOT_REACHED } from "../src/cloud/postings.js";

const NOW = Date.parse("2026-12-05T15:00:00Z");
const DAY = 86400000;
const ENV = { SUPABASE_URL: "https://dev-ref.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_fake_for_tests_only" };
const quiet = { wait: async () => {}, pauseMs: 0 };
const reply = (body, status = 200) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });

const WD_BASE = "https://acme.wd5.myworkdayjobs.com/Careers";
const WD = { company: "Acme", ats: "workday", board: "acme/Careers", url: WD_BASE, sector: "ai" };
const sitemap = (paths) => `<?xml version="1.0"?><urlset>${paths.map((p) => `<url><loc>${WD_BASE}${p}</loc><lastmod>2026-12-04</lastmod></url>`).join("")}</urlset>`;
const PATHS = ["/job/New-York-NY/Strategy-Associate_R1", "/job/US-CA-Santa-Clara/Corporate-Development-MBA-Intern---Summer-2027_JR2"];

// A SmartRecruiters list page, in the shape its Posting API sends.
const srJob = (id, daysAgo = 2) => ({ id: String(id), name: `Strategy Manager ${id}`, releasedDate: new Date(NOW - daysAgo * DAY).toISOString(), location: { city: "New York", region: "NY", country: "us", remote: false }, department: { label: "Strategy" } });

test("the shared fetch reads every starter company now, Workday and SmartRecruiters included", () => {
  assert.deepEqual(HOSTED_ATS, ["greenhouse", "lever", "ashby", "workday", "smartrecruiters"]);
  const starter = hostedStarter();
  assert.ok(starter.some((c) => c.ats === "workday" && c.url), "Workday companies carry their careers link");
  assert.ok(starter.some((c) => c.ats === "smartrecruiters"));
});

test("a Workday company is one sitemap request: titles and locations from the links, no date, no description", async () => {
  const asked = [];
  const r = await workdaySitemapBoard(WD, async (url) => { asked.push(url); return reply(sitemap(PATHS)); }, quiet);
  assert.equal(r.error, null);
  assert.deepEqual(asked, [`${WD_BASE}/siteMap.xml`], "one request, no searches, no detail pages");
  assert.deepEqual(r.postings.map((p) => [p.title, p.location, p.postedAt, p.text]), [
    ["Strategy Associate", "New York NY", null, ""],
    ["Corporate Development MBA Intern - Summer 2027", "US CA Santa Clara", null, ""]
  ]);
  assert.equal(r.postings[0].id, "workday:acme/Careers:/job/New-York-NY/Strategy-Associate_R1");
  assert.equal(r.postings[0].url, `${WD_BASE}/job/New-York-NY/Strategy-Associate_R1`);

  // Undated rows leave posted_at out, so the daily upsert never wipes a date a check found on the detail page.
  const rows = toRows(r, NOW);
  assert.ok(rows.every((row) => !("posted_at" in row) && !("description" in row)));
  const greenhouse = toRows({ entry: { company: "B", ats: "greenhouse", board: "b" }, postings: [{ id: "greenhouse:b:1", title: "PM", postedAt: null, text: "" }] }, NOW);
  assert.equal(greenhouse[0].posted_at, null, "other job systems keep the column, as before");
});

test("after 3 refused Workday companies the rest of the day's are skipped without a request", async () => {
  const gate = { refused: 0 };
  let requests = 0;
  const refusing = async () => { requests++; return reply("", 429); };
  const results = [];
  for (let i = 0; i < WORKDAY_GIVE_UP_AFTER + 2; i++) results.push(await workdaySitemapBoard({ ...WD, board: `acme/C${i}` }, refusing, { ...quiet, gate }));
  assert.ok(results.every((r) => r.error === WORKDAY_THROTTLED && r.postings.length === 0));
  assert.equal(requests, WORKDAY_GIVE_UP_AFTER * 4, "each refused company was retried 3 times, then the last 2 were never asked");
  const broken = await workdaySitemapBoard({ ...WD, url: "https://example.com/jobs" }, async () => assert.fail("never fetched"), quiet);
  assert.match(broken.error, /careers link/);
});

test("a SmartRecruiters company's whole list is read 100 at a time, and a missing company says so", async () => {
  const asked = [];
  const fake = async (url) => {
    asked.push(url);
    const offset = Number(new URL(url).searchParams.get("offset"));
    const count = offset === 0 ? SR_PAGE : 3;
    return reply({ content: Array.from({ length: count }, (_, i) => srJob(offset + i + 1)) });
  };
  const r = await smartRecruitersList({ company: "Gong", ats: "smartrecruiters", board: "gong" }, fake);
  assert.equal(r.error, null);
  assert.equal(r.postings.length, SR_PAGE + 3);
  assert.equal(asked.length, 2, "a short page is the last one");
  assert.match(asked[1], /\/companies\/gong\/postings\?limit=100&offset=100$/);
  assert.equal(r.postings[0].location, "New York, NY, US");
  assert.equal(r.postings[0].postedAt, srJob(1).releasedDate, "SmartRecruiters lists the date, so its rows are dated");
  const missing = await smartRecruitersList({ company: "X", ats: "smartrecruiters", board: "nobody" }, async () => reply({}, 404));
  assert.match(missing.error, /not found/);
});

test("a role read back from the database gets its detail address from its own id and link, on the job system's host only", () => {
  const row = { id: `workday:acme/Careers:${PATHS[0]}`, url: `${WD_BASE}${PATHS[0]}`, source: "workday" };
  assert.equal(detailUrlOf(row), `https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers${PATHS[0]}`);
  assert.equal(detailUrlOf({ ...row, url: `https://evil.example.com/Careers${PATHS[0]}` }), null, "a link on another host gives nothing");
  assert.equal(detailUrlOf({ ...row, url: `https://other.wd5.myworkdayjobs.com/Careers${PATHS[0]}` }), null, "a link for another company gives nothing");
  assert.equal(detailUrlOf({ ...row, id: "workday:acme/Careers:/../../admin" }), null, "only a /job/ path");
  assert.equal(detailUrlOf({ id: "smartrecruiters:gong:744", source: "smartrecruiters" }), "https://api.smartrecruiters.com/v1/companies/gong/postings/744");
  assert.equal(detailUrlOf({ id: "greenhouse:acme:1", source: "greenhouse" }), null);
});

test("a Workday detail page fills the description and the date the sitemap lacked", async () => {
  const row = { id: `workday:acme/Careers:${PATHS[0]}`, url: `${WD_BASE}${PATHS[0]}`, source: "workday", title: "Strategy Associate", location: "New York NY", postedAt: null, text: "" };
  const asked = [];
  const fake = async (url) => {
    asked.push(url);
    return reply({ jobPostingInfo: { title: "Strategy Associate", location: "New York, NY", startDate: "2026-12-01", jobDescription: "<p>Own the plan.</p>" } });
  };
  const [filled] = await fillDetails([row], fake, 2);
  assert.deepEqual(asked, [`https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers${PATHS[0]}`]);
  assert.equal(filled.text, "Own the plan.");
  assert.equal(filled.postedAt, "2026-12-01T00:00:00.000Z");
  assert.equal(filled.location, "New York NY", "the location the board already shows stays");
});

test("Workday detail pages share one gate: after 3 refused requests the rest are not sent", async () => {
  let requests = 0;
  const gated = workdayFetch(async () => { requests++; return reply("", 429); }, { ...quiet, gate: { refused: 0 } });
  for (let i = 0; i < 5; i++) assert.equal((await gated(`https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers/job/x_R${i}`)).status, 429);
  assert.equal(requests, WORKDAY_GIVE_UP_AFTER * 4, "3 requests, each tried 4 times, then nothing more");
});

// A Supabase that records what the daily fetch writes.
function recordingSupabase(web) {
  const writes = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.hostname === "dev-ref.supabase.co") {
      writes.push({ method: opts.method || "GET", query: decodeURIComponent(u.search), body: opts.body ? JSON.parse(opts.body) : undefined });
      return reply(null, 201);
    }
    return web(url, opts);
  };
  return { fetchImpl, writes };
}

test("the daily fetch runs Workday apart: a Workday refusal leaves every other board's roles saved", async () => {
  const WORKDAY_COMPANIES = 6;
  const boards = [
    { company: "Acme GH", ats: "greenhouse", board: "acmegh", sector: "ai" },
    ...Array.from({ length: WORKDAY_COMPANIES }, (_, i) => ({ ...WD, company: `Acme ${i}`, board: `acme/C${i}`, url: `https://acme.wd5.myworkdayjobs.com/C${i}` })),
    { company: "Gong", ats: "smartrecruiters", board: "gong", sector: "ai" }
  ];
  let workdayAsked = 0;
  const cloud = recordingSupabase(async (url) => {
    if (url.includes("greenhouse.io")) return reply({ jobs: [{ id: 1, title: "Strategy Analyst", location: { name: "New York" }, absolute_url: "https://boards.greenhouse.io/acmegh/jobs/1", updated_at: new Date(NOW - DAY).toISOString() }] });
    if (url.includes("myworkdayjobs.com")) { workdayAsked++; return reply("", 429); }
    if (url.includes("smartrecruiters.com")) return reply({ content: [srJob(7)] });
    throw new Error(`unexpected ${url}`);
  });
  const seen = [];
  const summary = await refreshPostings(boards, { env: ENV, fetchImpl: cloud.fetchImpl, now: NOW, wait: async () => {}, onBoard: (done, total) => seen.push([done, total]) });
  assert.equal(summary.boards, boards.length);
  assert.equal(summary.boardsFailed, WORKDAY_COMPANIES, "every Workday company failed, nothing else did");
  // 2 run at once, so one more company may start before the third refusal lands; the rest are never asked.
  assert.ok(workdayAsked <= (WORKDAY_GIVE_UP_AFTER + 1) * 4, `${workdayAsked} Workday requests`);
  assert.deepEqual(seen.at(-1), [boards.length, boards.length], "every board counts toward the progress");
  const saved = cloud.writes.filter((w) => w.method === "POST").flatMap((w) => w.body).map((r) => r.id);
  assert.deepEqual(saved.sort(), ["greenhouse:acmegh:1", "smartrecruiters:gong:7"]);
  const closing = cloud.writes.filter((w) => w.method === "PATCH").map((w) => w.query);
  assert.ok(closing.every((q) => !q.includes("ats=eq.workday")), "a refused Workday company keeps its roles open");
});

test("Workday roles close only after 2 days out of the sitemap, since it lists the newest 100", async () => {
  const cloud = recordingSupabase(async () => reply(sitemap(PATHS)));
  const summary = await refreshPostings([WD], { env: ENV, fetchImpl: cloud.fetchImpl, now: NOW, wait: async () => {} });
  assert.equal(summary.saved, 2);
  const [upsert] = cloud.writes.filter((w) => w.method === "POST");
  assert.ok(upsert.body.every((r) => !("posted_at" in r)));
  const [close] = cloud.writes.filter((w) => w.method === "PATCH");
  assert.match(close.query, /ats=eq\.workday/);
  assert.ok(close.query.includes(`last_seen=lt.${new Date(NOW - WORKDAY_CLOSE_DAYS * DAY).toISOString()}`), close.query);
});

// Five Workday companies, each with its own careers site.
const workdayBoards = (n) => Array.from({ length: n }, (_, i) => ({ ...WD, company: `Acme ${i}`, board: `acme/C${i}`, url: `https://acme.wd5.myworkdayjobs.com/C${i}` }));
const GH_BOARD = { company: "Acme GH", ats: "greenhouse", board: "acmegh", sector: "ai" };
const GH_JOBS = { jobs: [{ id: 1, title: "Strategy Analyst", location: { name: "New York" }, absolute_url: "https://boards.greenhouse.io/acmegh/jobs/1", updated_at: new Date(NOW - DAY).toISOString() }] };

test("each pass saves when it ends, so Greenhouse roles are saved while Workday is still being read", async () => {
  let cloud = null;
  let greenhouseSavedFirst = false;
  const greenhouseSaved = () => cloud.writes.some((w) => w.method === "POST" && w.body.some((r) => r.ats === "greenhouse"));
  cloud = recordingSupabase(async (url) => {
    if (url.includes("greenhouse.io")) return reply(GH_JOBS);
    // Workday answers slowly: it waits up to half a second for the Greenhouse roles to be saved.
    for (let i = 0; i < 100 && !greenhouseSaved(); i++) await new Promise((r) => setTimeout(r, 5));
    greenhouseSavedFirst = greenhouseSaved();
    return reply(sitemap(PATHS));
  });
  const summary = await refreshPostings([GH_BOARD, WD], { env: ENV, fetchImpl: cloud.fetchImpl, now: NOW, wait: async () => {} });
  assert.ok(greenhouseSavedFirst, "the Greenhouse roles did not wait for Workday");
  assert.equal(summary.saved, 3, "1 Greenhouse role and 2 Workday roles");
});

test("the Workday pass starts no company after its time budget; those keep their roles and wait for tomorrow", async () => {
  // Each look at the clock is a minute later, so with a budget of 200 seconds the first 3 companies start.
  let minutes = 0;
  const clock = () => (minutes++) * 60000;
  const asked = [];
  const cloud = recordingSupabase(async (url) => { asked.push(new URL(url).pathname); return reply(sitemap(PATHS)); });
  const boards = workdayBoards(5);
  const summary = await refreshPostings(boards, { env: ENV, fetchImpl: cloud.fetchImpl, now: NOW, wait: async () => {}, clock, workdayBudgetMs: 200000 });
  const started = workdayOrder(boards, NOW).slice(0, 3).map((b) => b.board);
  assert.deepEqual(asked.sort(), started.map((b) => `/${b.split("/")[1]}/siteMap.xml`).sort());
  assert.equal(summary.notReached, 2);
  assert.equal(summary.boardsFailed, 0, "a company not reached is not a failure");
  assert.equal(summary.saved, 3 * PATHS.length, "each company's roles were saved as it was read");
  const closing = cloud.writes.filter((w) => w.method === "PATCH").map((w) => w.query).join(" ");
  for (const b of boards) assert.equal(closing.includes(`"${b.board}"`), started.includes(b.board), `${b.board} closes only if it was read`);
  assert.match(WORKDAY_NOT_REACHED, /ran out of time/);
});

test("the Workday order flips each day, so a company a short fetch missed goes first the next day", () => {
  const boards = workdayBoards(4);
  const today = workdayOrder(boards, NOW);
  const tomorrow = workdayOrder(boards, NOW + DAY);
  assert.deepEqual([...today].reverse(), tomorrow);
  assert.ok([today, tomorrow].some((o) => o === boards || o.every((b, i) => b === boards[i])), "one of the two days keeps the list order");
  assert.deepEqual(workdayOrder(boards, NOW + 2 * DAY), today);
});
