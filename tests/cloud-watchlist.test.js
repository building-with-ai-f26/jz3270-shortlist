// Add a company from its careers link (step 5 of the showcase plan): which links are read, how a company is named,
// the limits, Remove, and which added companies the daily fetch reads. An in-memory Supabase and made-up job
// boards; nothing here reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readLink, knownBoard, nameFromBoard, cleanName, fetchOne, workdayBusy, addedBoards, MAX_COMPANIES, ADDS_PER_HOUR, MAX_ADDED_WORKDAY } from "../src/cloud/watchlist.js";
import { hostedStarter } from "../src/cloud/postings.js";
import { boardsFor, withOwnNames } from "../src/cloud/check.js";
import { GET as list, POST as add, DELETE as remove } from "../api/watchlist.js";

const ENV = { SUPABASE_URL: "https://dev-ref.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_fake_for_tests_only" };
const A = { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", email: "a@example.com" };
const B = { id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", email: "b@example.com" };
const reply = (body, status = 200) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) });
const HOUR = 3600000;

// PostgREST filters used here: eq, lt, is.null and not.is.null.
function matches(row, params) {
  for (const [k, raw] of params) {
    if (["select", "order", "limit", "on_conflict"].includes(k)) continue;
    const [op, ...rest] = raw.split(".");
    const want = rest.join(".");
    const v = row[k];
    if (op === "eq" && String(v) !== want) return false;
    if (op === "lt" && !(Date.parse(v) < Date.parse(want))) return false;
    if (op === "is" && v !== null && v !== undefined) return false;
    if (op === "not" && (v === null || v === undefined)) return false;
  }
  return true;
}

function fakeCloud({ watchlist = [], boards = {} } = {}) {
  const db = { watchlist: watchlist.map((r) => ({ ...r })), postings: [] };
  const web = [];
  let nextId = 1 + Math.max(0, ...db.watchlist.map((r) => r.id || 0));
  const fake = async (url, opts = {}) => {
    const u = new URL(url);
    const method = opts.method || "GET";
    if (u.hostname !== "dev-ref.supabase.co") {
      web.push(url);
      return boards[url] ? boards[url]() : reply({}, 404);
    }
    const token = opts.headers?.Authorization;
    if (u.pathname === "/auth/v1/user") return token === "Bearer a-token" ? reply(A) : token === "Bearer b-token" ? reply(B) : reply({}, 401);
    const table = u.pathname.replace("/rest/v1/", "");
    const params = [...u.searchParams];
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    const rows = db[table];
    if (!rows) throw new Error(`unexpected ${method} ${url}`);
    // Row level security for the person's own reads: the publishable key sees only that person's rows.
    const asPerson = opts.headers?.apikey === ENV.SUPABASE_PUBLISHABLE_KEY;
    const who = token === "Bearer a-token" ? A.id : token === "Bearer b-token" ? B.id : null;
    const visible = (r) => !asPerson || r.user_id === who;
    if (method === "GET") return reply(rows.filter((r) => visible(r) && matches(r, params)).map((r) => ({ ...r })));
    if (method === "POST") {
      if (asPerson) return reply({ code: "42501" }, 403);
      const out = [];
      for (const item of Array.isArray(body) ? body : [body]) {
        if (table === "postings") { rows.push(item); continue; }
        let same = rows.find((r) => r.user_id === item.user_id && r.ats === item.ats && r.board === item.board);
        if (same) Object.assign(same, item); else rows.push(same = { id: nextId++, ...item });
        out.push({ id: same.id });
      }
      return reply(/return=representation/.test(opts.headers?.Prefer || "") ? out : null, 201);
    }
    if (method === "PATCH") {
      const changed = rows.filter((r) => matches(r, params));
      for (const r of changed) Object.assign(r, body);
      return reply(changed.map((r) => ({ ...r })));
    }
    if (method === "DELETE") {
      db[table] = rows.filter((r) => !matches(r, params));
      return reply(null, 204);
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { fake, db, web };
}

async function withCloud(cloud, fn) {
  const real = globalThis.fetch;
  const saved = { ...process.env };
  globalThis.fetch = cloud.fake;
  Object.assign(process.env, ENV);
  try { return await fn(); } finally { globalThis.fetch = real; process.env = saved; }
}
const call = async (handler, token, path, init = {}) => {
  const res = await handler(new Request(`https://site.test${path}`, { ...init, headers: { Authorization: `Bearer ${token}` } }));
  return { status: res.status, body: await res.json() };
};
const adding = (token, link, name) => call(add, token, "/api/watchlist", { method: "POST", body: JSON.stringify({ link, name }) });
const GH = (board) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`;
const ghJobs = (n) => () => reply({ jobs: Array.from({ length: n }, (_, i) => ({ id: 100 + i, title: `Strategy Associate ${i}`, location: { name: "New York, NY" }, absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${100 + i}`, updated_at: new Date().toISOString() })) });

test("only links on the five job systems' own hosts are read, with plain board names", () => {
  assert.deepEqual(readLink("https://job-boards.greenhouse.io/acme/jobs/123"), { ats: "greenhouse", board: "acme" });
  assert.deepEqual(readLink("boards.greenhouse.io/embed/job_board?for=acme"), { ats: "greenhouse", board: "acme" }, "https is added");
  assert.deepEqual(readLink(" https://jobs.lever.co/acme "), { ats: "lever", board: "acme" });
  assert.deepEqual(readLink("https://jobs.ashbyhq.com/acme.ai"), { ats: "ashby", board: "acme.ai" });
  assert.deepEqual(readLink("https://jobs.smartrecruiters.com/Acme1"), { ats: "smartrecruiters", board: "Acme1" });
  assert.deepEqual(readLink("https://acme.wd5.myworkdayjobs.com/en-US/Acme_Careers/job/x"),
    { ats: "workday", board: "acme/Acme_Careers", url: "https://acme.wd5.myworkdayjobs.com/Acme_Careers" });
  for (const bad of ["https://greenhouse.io.evil.com/acme", "https://evil.example.com/jobs", "http://localhost:3000/acme", "https://jobs.lever.co/acme%2F..%2Fx",
    "https://jobs.lever.co/", "https://jobs.lever.co/a b", "javascript:alert(1)", "", null, 42, `https://jobs.lever.co/${"a".repeat(500)}`]) {
    assert.equal(readLink(bad), null, String(bad));
  }
});

test("a company is named from the starter list or the directory, or from its link; never by what someone types", () => {
  const starter = hostedStarter().find((b) => b.board === "anthropic");
  assert.deepEqual(knownBoard({ ats: "greenhouse", board: "Anthropic" }), { ats: "greenhouse", board: "anthropic", url: undefined, company: starter.company, fetchedElsewhere: true },
    "the starter's spelling, so one company never gets two sets of postings");
  const nvidia = knownBoard(readLink("https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite"));
  assert.equal(nvidia.company, "NVIDIA");
  assert.equal(nvidia.fetchedElsewhere, true);
  assert.equal(knownBoard({ ats: "lever", board: "100ms" }).company, "100MS", "a directory company, read every hour");
  assert.equal(knownBoard({ ats: "lever", board: "100ms" }).fetchedElsewhere, true);
  assert.deepEqual(knownBoard({ ats: "lever", board: "acme-robotics" }), { ats: "lever", board: "acme-robotics", company: "Acme Robotics", fetchedElsewhere: false });
  assert.equal(nameFromBoard("jpmc/jpmc_careers"), "Jpmc");
  assert.equal(cleanName("  <b>Acme</b>\n Robotics "), "b Acme /b Robotics");
  assert.equal(cleanName(7), "");
});

test("adding a new board fetches it once, saves its roles under the link's name, and keeps the typed name on the person's row", async () => {
  const cloud = fakeCloud({ boards: { [GH("acme-robotics")]: ghJobs(3) } });
  await withCloud(cloud, async () => {
    const r = await adding("a-token", "https://job-boards.greenhouse.io/acme-robotics", "Acme");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.added, true);
    assert.equal(r.body.found, 3);
    assert.match(r.body.note, /^Added Acme: 3 open roles/);
    assert.deepEqual(cloud.web, [GH("acme-robotics")]);
    assert.deepEqual(cloud.db.postings.map((p) => p.company), ["Acme Robotics", "Acme Robotics", "Acme Robotics"], "shared rows never carry a typed name");
    const row = cloud.db.watchlist[0];
    assert.deepEqual([row.user_id, row.company, row.ats, row.board, row.url, row.removed_at], [A.id, "Acme", "greenhouse", "acme-robotics", null, null]);

    const again = await adding("a-token", "https://boards.greenhouse.io/Acme-Robotics");
    assert.equal(again.body.added, false);
    assert.match(again.body.note, /already on your list/);
    assert.equal(cloud.web.length, 1, "no second fetch");

    const mine = await call(list, "a-token", "/api/watchlist");
    assert.deepEqual(mine.body.companies.map((c) => [c.company, c.system]), [["Acme", "Greenhouse"]]);
    assert.deepEqual((await call(list, "b-token", "/api/watchlist")).body.companies, [], "B never sees A's list");
  });
});

test("a board another fetch already reads is saved without fetching it, and other links are refused", async () => {
  const cloud = fakeCloud();
  await withCloud(cloud, async () => {
    const r = await adding("a-token", "https://job-boards.greenhouse.io/anthropic");
    assert.equal(r.status, 200);
    assert.match(r.body.note, /already reads its board every day/);
    const bad = await adding("a-token", "https://evil.example.com/careers");
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /Greenhouse, Lever, Ashby, Workday or SmartRecruiters/);
    assert.deepEqual(cloud.web, [], "nothing was fetched");
    assert.equal(cloud.db.watchlist.length, 1);
  });
});

test("a board that does not answer is refused but counted, and is not fetched again for 10 minutes", async () => {
  const cloud = fakeCloud();
  await withCloud(cloud, async () => {
    const r = await adding("a-token", "https://jobs.lever.co/no-such-company");
    assert.equal(r.status, 400);
    assert.match(r.body.error, /did not answer/);
    const row = cloud.db.watchlist[0];
    assert.ok(Date.parse(row.removed_at) < Date.parse(row.added_at), "saved as an attempt that was never on the list");
    assert.deepEqual((await call(list, "a-token", "/api/watchlist")).body.companies, []);
    const again = await adding("a-token", "https://jobs.lever.co/no-such-company");
    assert.equal(again.status, 400);
    assert.match(again.body.error, /a few minutes ago/);
    assert.equal(cloud.web.length, 1);
  });
});

test("a list holds 25 companies, and 10 adds an hour count whether or not they were removed", async () => {
  const old = new Date(Date.now() - 2 * HOUR).toISOString();
  const full = Array.from({ length: MAX_COMPANIES }, (_, i) => ({ id: i + 1, user_id: A.id, company: `Co ${i}`, ats: "lever", board: `co-${i}`, url: null, added_at: old, removed_at: null }));
  let cloud = fakeCloud({ watchlist: full });
  await withCloud(cloud, async () => {
    const r = await adding("a-token", "https://job-boards.greenhouse.io/anthropic");
    assert.equal(r.status, 400);
    assert.match(r.body.error, /holds 25 companies/);
  });
  const recent = new Date(Date.now() - 10 * 60000).toISOString();
  const busy = Array.from({ length: ADDS_PER_HOUR }, (_, i) => ({ id: i + 1, user_id: A.id, company: `Co ${i}`, ats: "lever", board: `co-${i}`, url: null, added_at: recent, removed_at: recent }));
  cloud = fakeCloud({ watchlist: busy });
  await withCloud(cloud, async () => {
    const r = await adding("a-token", "https://job-boards.greenhouse.io/anthropic");
    assert.equal(r.status, 429);
    assert.equal(cloud.web.length, 0);
  });
});

test("Remove takes a company off only the person's own list, and it can come back without a second fetch", async () => {
  const cloud = fakeCloud({ boards: { [GH("acme-robotics")]: ghJobs(1) } });
  await withCloud(cloud, async () => {
    const r = await adding("a-token", "https://job-boards.greenhouse.io/acme-robotics");
    const id = r.body.company.id;
    assert.equal((await call(remove, "b-token", `/api/watchlist?id=${id}`, { method: "DELETE" })).status, 404, "B cannot remove A's company");
    assert.equal((await call(remove, "a-token", "/api/watchlist?id=1;drop", { method: "DELETE" })).status, 400);
    assert.equal((await call(remove, "a-token", `/api/watchlist?id=${id}`, { method: "DELETE" })).status, 200);
    assert.deepEqual((await call(list, "a-token", "/api/watchlist")).body.companies, []);
    const back = await adding("a-token", "https://job-boards.greenhouse.io/acme-robotics");
    assert.match(back.body.note, /back on your list/);
    assert.equal(cloud.web.length, 1);
    assert.equal((await call(list, "a-token", "/api/watchlist")).body.companies.length, 1);
  });
});

test("Workday asking Rolehop to slow down still adds the company; its roles come with the daily fetch", async () => {
  const entry = { ...readLink("https://acme.wd5.myworkdayjobs.com/Acme_Careers"), company: "Acme" };
  const result = await fetchOne(entry, async () => new Response(null, { status: 429 }), { wait: async () => {} });
  assert.equal(workdayBusy(result), true);
  const missing = await fetchOne(entry, async () => new Response(null, { status: 404 }), { wait: async () => {} });
  assert.equal(workdayBusy(missing), false);
});

test("the daily fetch reads each added company once, skips ones other fetches read, and never uses a typed name", async () => {
  const at = (i) => new Date(Date.now() - (100 - i) * 60000).toISOString();
  const row = (i, ats, board, url = null, company = "Typed by someone") => ({ id: i, user_id: i % 2 ? A.id : B.id, company, ats, board, url, added_at: at(i), removed_at: null });
  const workday = Array.from({ length: MAX_ADDED_WORKDAY + 3 }, (_, i) => row(10 + i, "workday", `t${i}/Site`, `https://t${i}.wd1.myworkdayjobs.com/Site`));
  const cloud = fakeCloud({
    watchlist: [
      row(1, "greenhouse", "acme-robotics"), row(2, "greenhouse", "Acme-Robotics"), row(3, "greenhouse", "anthropic"), row(4, "lever", "100ms"),
      row(5, "ashby", "airtable"), { ...row(6, "lever", "gone"), removed_at: at(7) }, row(7, "workday", "x/Site", "https://evil.example.com/x"), ...workday
    ]
  });
  await withCloud(cloud, async () => {
    const boards = await addedBoards();
    assert.deepEqual(boards.slice(0, 2).map((b) => [b.ats, b.board, b.company]), [["greenhouse", "acme-robotics", "Acme Robotics"], ["ashby", "airtable", "Airtable"]],
      "starter and hourly directory boards are skipped, a removed one and a bad link are left out, and the directory names Airtable");
    assert.equal(boards.filter((b) => b.ats === "workday").length, MAX_ADDED_WORKDAY);
    assert.ok(boards.every((b) => b.company !== "Typed by someone"));
  });
});

test("a check covers the person's sectors and their own companies, under the names they gave them", () => {
  const own = [{ company: "My Acme", ats: "greenhouse", board: "acme-robotics" }, { company: "Claude's maker", ats: "greenhouse", board: "anthropic" }];
  const boards = boardsFor({ setup: { sectors: ["ai"] } }, own);
  assert.equal(boards.filter((b) => b.board === "anthropic").length, 1, "a starter company is not read twice");
  assert.ok(boards.some((b) => b.board === "acme-robotics"));
  const named = withOwnNames([{ source: "greenhouse", board: "Acme-Robotics", company: "Acme Robotics" }, { source: "lever", board: "x", company: "X" }], own);
  assert.deepEqual(named.map((p) => p.company), ["My Acme", "X"]);
});
