// The live demo at /livedemo (src/livedemo.js, site/livedemo.js, scripts/build-livedemo.js): the page is the real
// one with sign-in and the server stood in for, the saved board is public and keeps nothing about the account, and
// the stand-in never reaches the site's server, Supabase or the AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { liveDemoPage, liveDemoBoard, LEFT_OUT_OF_DEMO } from "../src/livedemo.js";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const sample = () => JSON.parse(read("../fixtures/livedemo-export.sample.json"));

test("the demo page is the real page, with the stand-in loading before app.js and no Supabase library", () => {
  const page = liveDemoPage(read("../site/index.html"));
  assert.ok(!page.includes("/vendor/supabase.js"));
  const at = (s) => page.indexOf(`<script src="${s}"`);
  assert.ok(at("/livedemo.js") > -1 && at("/livedemo.js") < at("/analytics.js") && at("/analytics.js") < at("/app.js"));
  assert.match(page, /<meta name="robots" content="noindex" \/>/);
  assert.match(page, /Live demo: a made-up resume/);
  // The banner sits inside the header, so the body's three grid rows stay header, page and footer.
  assert.ok(page.indexOf("<header>") < page.indexOf("demo-banner") && page.indexOf("demo-banner") < page.indexOf("</header>"));
  assert.match(page, /<title>Rolehop live demo<\/title>/);
  // No inline script: the security headers allow scripts from the site's own files only.
  assert.equal((page.match(/<script(?![^>]*\ssrc=)/g) || []).length, 0);
});

test("the demo page refuses an index.html it cannot swap cleanly", () => {
  assert.throws(() => liveDemoPage("<html><head><title>Rolehop</title></head><body></body></html>"), /supabase\.js/);
});

test("the home page's Try the demo opens the live demo", () => {
  assert.match(read("../site/index.html"), /<a href="\/livedemo">Try the demo<\/a>/);
});

test("the demo board keeps only what the page shows", () => {
  const exported = sample();
  exported.me.email = "someone@example.com";
  exported.check.latest.results[0].user_id = "8b1f0c4e-0000-4000-8000-000000000000";
  exported.watchlist.companies = [{ id: 77, company: "Halcyon Grid", ats: "greenhouse", system: "Greenhouse", board: "halcyon", addedAt: "2026-12-06T10:00:00Z", url: "https://x" }];
  const board = liveDemoBoard(exported, { weights: { size: 0 } });
  const text = JSON.stringify(board);
  assert.ok(!text.includes("someone@example.com"));
  assert.ok(!text.includes("user_id"));
  assert.equal(board.resume.fileName, "taylor-brooks-resume.md");
  assert.deepEqual(board.scoring.weights, { size: 0 });
  assert.deepEqual(board.watchlist.companies, [{ company: "Halcyon Grid", ats: "greenhouse", system: "Greenhouse", board: "halcyon", addedAt: "2026-12-06T10:00:00Z", id: 1 }]);
  assert.equal(board.board.results.length, 8);
  assert.ok(!("costUsd" in board.board.summary), "the replay never shows the export's cost as its own");
});

test("a school on the demo board gives every role an alumni link, built with the current Reach out rules", () => {
  const board = liveDemoBoard(sample(), { school: "NYU Stern" });
  assert.equal(board.setup.picked.school, "NYU Stern");
  for (const r of board.board.results) {
    assert.equal(r.people[0].label, "NYU Stern alumni");
    assert.ok(r.people.every((p) => p.url.startsWith("https://www.linkedin.com/search/results/people/")));
  }
  // Without one, the export's own school is kept, and an empty school gives no alumni link.
  assert.ok(liveDemoBoard(sample()).board.results.every((r) => !r.people.some((p) => /alumni/.test(p.label))));
});

test("past companies on the demo board give former colleague links, and the panel gets every link", () => {
  const board = liveDemoBoard(sample(), { school: "NYU Stern", pastCompanies: ["Microsoft"] });
  assert.deepEqual(board.setup.picked.pastCompanies, ["Microsoft"]);
  for (const r of board.board.results) {
    assert.deepEqual(r.people.slice(0, 2).map((p) => p.kind), ["alumni", "colleague"]);
    assert.equal(r.people[1].label, "Ex-Microsoft");
    assert.ok(r.people.at(-1).kind === "mbas", "past the card's 5, the panel still has MBAs there");
  }
});

test("the demo board refuses roles without an AI fit, an email address, or a sign-in token", () => {
  const waiting = sample();
  waiting.check.latest.results[2].method = "keywords";
  assert.throws(() => liveDemoBoard(waiting), /no AI fit yet/);
  const email = sample();
  email.setup.picked.lookingFor = "Write to taylor@example.com";
  assert.throws(() => liveDemoBoard(email), /email address/);
  const token = sample();
  token.check.latest.results[0].why = `eyJ${"a".repeat(30)}`;
  assert.throws(() => liveDemoBoard(token), /token/);
  assert.throws(() => liveDemoBoard({ setup: {}, check: { latest: null } }), /no board/);
});

test("a short demo board keeps the highest AI fits and accounts for every other role under Filtered out", () => {
  const exported = sample();
  const latest = exported.check.latest;
  latest.results[7].method = "keywords";
  latest.results[7].fit = null;
  const filteredBefore = latest.droppedByReason.reduce((n, d) => n + d.count, 0);
  const board = liveDemoBoard(exported, { top: 5 });
  const { summary, results, droppedByReason } = board.board;
  assert.deepEqual(results.map((r) => r.fit), [78, 74, 69, 63, 58]);
  assert.equal(summary.passedFilter, 5);
  assert.equal(summary.aiScored, 5);
  assert.equal(summary.gradCount, 2);
  const cut = droppedByReason.find((d) => d.reason === LEFT_OUT_OF_DEMO);
  assert.equal(cut.count, 3, "two AI-scored roles and one still waiting");
  assert.equal(droppedByReason.reduce((n, d) => n + d.count, 0), filteredBefore + 3);
  assert.deepEqual(droppedByReason.map((d) => d.count), [...droppedByReason.map((d) => d.count)].sort((a, b) => b - a));
  // A waiting role on the board itself is still refused, and a board already short enough is left alone.
  assert.throws(() => liveDemoBoard(exported, { top: 8 }), /no AI fit yet/);
  assert.ok(!liveDemoBoard(sample(), { top: 20 }).board.droppedByReason.some((d) => d.reason === LEFT_OUT_OF_DEMO));
});

test("the committed demo board is public-safe: every role AI-scored, no email address or token", () => {
  const board = JSON.parse(read("../site/livedemo-board.json"));
  assert.ok(board.board.results.length >= 1 && board.board.results.length <= 150);
  assert.ok(board.board.results.every((r) => r.people.length >= 3 && r.people.every((p) => p.url.startsWith("https://www.linkedin.com/"))));
  assert.ok(board.board.results.every((r) => r.method === "ai" && typeof r.fit === "number"));
  assert.ok(board.setup.picked && board.setup.choices.roles.length);
  const text = JSON.stringify(board);
  assert.doesNotMatch(text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  assert.doesNotMatch(text, /eyJ[A-Za-z0-9_-]{20,}|user_id|access_token/);
});

// Runs site/livedemo.js in a sandbox with a fake browser: timers fire at once, and every request it makes to the
// network is recorded.
function loadDemo() {
  const board = liveDemoBoard(sample(), { weights: {} });
  const asked = [];
  const store = new Map();
  const context = {
    URL, Response, JSON, Date, Promise, Object, Math, String, Number, console,
    setTimeout: (fn) => setImmediate(fn),
    location: { origin: "https://rolehop.ai" },
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    document: { getElementById: () => null },
    fetch: async (url) => {
      asked.push(url);
      if (url === "/livedemo-board.json") return new Response(JSON.stringify(board));
      if (url === "/api/config") return new Response(JSON.stringify({ analytics: { key: "phc_public", host: "https://us.i.posthog.com" } }));
      return new Response("{}", { status: 404 });
    }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read("../site/livedemo.js"), context);
  const api = async (path, method = "GET", body) => {
    const res = await context.window.fetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  return { context, api, asked, board };
}

test("signing in on the demo goes straight in, with the resume on file and no board until Check my list", async () => {
  const { context, api } = loadDemo();
  assert.equal((await api("/api/me")).status, 401);
  const sessions = [];
  context.window.supabase.createClient().auth.onAuthStateChange((event, s) => sessions.push([event, s && s.access_token]));
  await new Promise((r) => setImmediate(r));
  await context.window.supabase.createClient().auth.signInWithOAuth({ provider: "google" });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sessions.at(-1), ["SIGNED_IN", "live-demo"]);
  const me = await api("/api/me");
  assert.equal(me.body.hasResume, true);
  assert.equal(me.body.resumeFileName, "taylor-brooks-resume.md");
  assert.equal((await api("/api/check")).body.latest, null);
  assert.ok((await api("/api/setup")).body.picked);
});

test("Check my list replays the saved board, every role new on the first check, and Sign out starts over", async () => {
  const { context, api, board } = loadDemo();
  await context.window.supabase.createClient().auth.signInWithOAuth({});
  const checked = await api("/api/check", "POST");
  assert.equal(checked.status, 200);
  assert.equal(checked.body.results.length, board.board.results.length);
  assert.ok(checked.body.results.every((r) => r.isNew));
  assert.equal(checked.body.summary.newCount, board.board.results.length);
  assert.equal(checked.body.summary.costUsd, 0);
  assert.equal(checked.body.ai.left, 300 - board.board.results.length);
  assert.equal((await api("/api/check?progress=1")).body.progress, null);
  const again = await api("/api/check", "POST");
  assert.ok(again.body.results.every((r) => !r.isNew));
  assert.equal(again.body.ai.left, 300 - board.board.results.length, "a replay spends the counter once");
  await context.window.supabase.createClient().auth.signOut();
  assert.equal((await api("/api/check")).status, 401);
});

test("the dials are kept in the tab, and the actions that need an account say so", async () => {
  const { context, api } = loadDemo();
  await context.window.supabase.createClient().auth.signInWithOAuth({});
  await api("/api/scoring", "POST", { weights: { size: 2 } });
  assert.deepEqual((await api("/api/scoring")).body.weights, { size: 2 });
  for (const [path, method] of [["/api/setup", "POST"], ["/api/watchlist", "POST"], ["/api/watchlist?id=1", "DELETE"], ["/api/resume", "POST"], ["/api/resume", "DELETE"], ["/api/account", "DELETE"]]) {
    const r = await api(path, method, {});
    assert.equal(r.status, 400, `${method} ${path}`);
    assert.match(r.body.error, /off in the live demo/);
  }
});

test("the demo never reaches the site's server except for the public analytics key", async () => {
  const { context, api, asked } = loadDemo();
  const config = await api("/api/config");
  assert.equal(config.body.analytics.app, "live_demo");
  await context.window.supabase.createClient().auth.signInWithOAuth({});
  await api("/api/me");
  await api("/api/check", "POST");
  await api("/api/setup", "POST", { auto: true });
  assert.deepEqual([...new Set(asked)].sort(), ["/api/config", "/livedemo-board.json"]);
});

test("analytics from the demo are tagged live_demo, and anything else stays hosted", () => {
  const src = read("../site/analytics.js");
  assert.match(src, /app: cfg\.app === "live_demo" \? "live_demo" : "hosted"/);
});
