// `npm run check-hosted` runs the hosted app's whole workflow, and tries to break it, against the real development
// database: it creates two throwaway accounts (A and B), has A upload the fictional Sam Rivera resume, pick
// choices and run checks, then has B try to reach A's resume, scores and checks, and has A hit the check limit,
// remove the resume and delete the account. B also tries "Find roles for me". It calls the same functions Vercel
// runs (api/*.js) with real fetch.
// It deletes everything it created at the end, even when a check fails.
//
// Free: AI scoring runs against a fake OpenRouter (scripts/fake-openrouter.js), with made-up fits and costs, so the
// allowance, the site's daily budget and the counter are tested on the real database without spending. The site's
// budget row for today is put back as it was at the end.
//
// Needs the dev project's SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY in .env, and postings
// in the dev database (`npm run refresh-postings`). Refuses production. Without RESUME_ENCRYPTION_KEY it uses a
// throwaway key that lives only in this process.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/env.js";
import { ROOT } from "../src/pipeline.js";
import { STARTER_SECTORS } from "../src/setup.js";
import { aiDay, AI_ROLES_PER_DAY, AI_ROLES_PER_CHECK, SITE_DAILY_USD } from "../src/cloud/allowance.js";
import { useFakeOpenRouter, FAKE_COST } from "./fake-openrouter.js";

loadEnv(ROOT);
const fakeAI = useFakeOpenRouter();
const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY || "";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
if (!URL_ || !PUB || !SECRET || /replace/.test(PUB + SECRET)) {
  console.error("Add the dev project's SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY to .env (see .env.example).");
  process.exit(1);
}
if (URL_.includes("ohagjyhptkisbynowupl")) {
  console.error("This creates and deletes test accounts, so it only runs against the development database.");
  process.exit(1);
}
if (!process.env.RESUME_ENCRYPTION_KEY) process.env.RESUME_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");

const api = {
  resume: await import("../api/resume.js"),
  setup: await import("../api/setup.js"),
  check: await import("../api/check.js"),
  account: await import("../api/account.js"),
  me: await import("../api/me.js"),
  decision: await import("../api/decision.js"),
  scoring: await import("../api/scoring.js"),
  watchlist: await import("../api/watchlist.js")
};
const site = (token, method, route, { body, headers = {}, query = "" } = {}) =>
  api[route][method](new Request(`https://hosted-check.test/api/${route}${query}`, {
    method, body, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }
  }));
async function rest(method, p, { key = PUB, token, body, prefer } = {}) {
  const res = await fetch(`${URL_}${p}`, {
    method,
    headers: { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}
const rows = (r) => (Array.isArray(r.json) ? r.json : []);

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

const run = crypto.randomBytes(4).toString("hex");
const people = {};
const today = aiDay();
const siteBefore = rows(await rest("GET", `/rest/v1/site_spend?select=roles_scored,cost_usd&day=eq.${today}`, { key: SECRET }))[0] || null;
const usageOf = async (id) => rows(await rest("GET", `/rest/v1/ai_usage?select=roles_scored,cost_usd&user_id=eq.${id}&day=eq.${today}`, { key: SECRET }))[0] || { roles_scored: 0, cost_usd: 0 };
const aiScoresOf = async (id) => rows(await rest("GET", `/rest/v1/scores?select=posting_id&method=eq.ai&user_id=eq.${id}`, { key: SECRET })).length;
try {
  for (const who of ["a", "b"]) {
    const email = `hosted-check-${who}-${run}@example.com`;
    const password = crypto.randomBytes(24).toString("base64url");
    const made = await rest("POST", "/auth/v1/admin/users", { key: SECRET, body: { email, password, email_confirm: true } });
    if (!made.json?.id) throw new Error(`Could not create a test account (HTTP ${made.status})`);
    const session = await rest("POST", "/auth/v1/token?grant_type=password", { body: { email, password } });
    if (!session.json?.access_token) throw new Error(`Could not sign the test account in (HTTP ${session.status})`);
    people[who] = { id: made.json.id, token: session.json.access_token };
  }
  const { a, b } = people;

  // The workflow, as account A.
  const pdf = fs.readFileSync(path.join(ROOT, "fixtures", "resume-sample.pdf"));
  let res = await site(a.token, "POST", "resume", { body: pdf, headers: { "X-File-Name": "resume-sample.pdf" } });
  const upload = await res.json();
  check("A uploads a PDF resume", res.status === 200, `${upload.characters || 0} characters kept`);
  const stored = rows(await rest("GET", `/rest/v1/profiles?select=resume_ciphertext&user_id=eq.${a.id}`, { key: SECRET }))[0];
  check("the database holds only ciphertext", Boolean(stored?.resume_ciphertext?.startsWith("v1:")) && !/Rivera|supplier/i.test(stored.resume_ciphertext));

  res = await site(a.token, "POST", "setup", { body: JSON.stringify({ roles: ["strategy", "supplyChain"], cities: ["newYork", "remote"], sectors: ["supplyChain", "ai", "consumer"], maxAgeDays: 14, school: "Example Business School", pastCompanies: "Microsoft, Deloitte", lookingFor: "Strategy and operations roles in New York or remote." }) });
  const setup = await res.json();
  check("A saves choices", res.status === 200, `${setup.companies} companies`);
  const pastBack = (await (await site(a.token, "GET", "setup")).json()).picked?.pastCompanies || [];
  check("A's past companies come back as saved", JSON.stringify(pastBack) === '["Microsoft","Deloitte"]', pastBack.join(", "));
  res = await site(a.token, "POST", "setup", { body: JSON.stringify({ sectors: ["ai"], pastCompanies: "x".repeat(201) }) });
  check("past companies over 200 characters are refused", res.status === 400, `HTTP ${res.status}`);

  // While the first check runs, the page asks how far it has got; B asks too, and should see nothing of A's.
  let started = Date.now();
  const running = site(a.token, "POST", "check");
  const seen = [];
  let bSaw = null;
  let asked = 0;
  const finished = running.then(() => true);
  while (!(await Promise.race([finished, new Promise((r) => setTimeout(() => r(false), 400))]))) {
    const p = await (await site(a.token, "GET", "check", { query: "?progress=1" })).json();
    asked++;
    if (p.progress) seen.push(p.progress);
    const fromB = await (await site(b.token, "GET", "check", { query: "?progress=1" })).json();
    if (fromB.progress) bSaw = fromB.progress;
  }
  res = await running;
  const first = await res.json();
  const s = first.summary || {};
  check("A's first check ranks roles", res.status === 200 && first.results?.length > 0,
    `${((Date.now() - started) / 1000).toFixed(1)} s, ${s.found} roles found, ${s.passedFilter} passed, ${s.scoredThisRun} scored, ${s.waiting} waiting, $${s.costUsd}`);
  if (first.results?.length) {
    const top = first.results.slice(0, 3).map((r) => `${r.fit} ${r.title} (${r.company})`).join("; ");
    console.log(`      top 3: ${top}`);
  }
  check("every role links to a web page or nothing", (first.results || []).every((r) => r.url === "" || /^https:\/\//.test(r.url)));
  check("every role has an Ex-Microsoft link for the Reach out panel, and at most 8 links",
    (first.results || []).length > 0 && first.results.every((r) => r.people.length <= 8 && r.people.every((p) => p.url.startsWith("https://www.linkedin.com/")) &&
      (/^(microsoft|deloitte)$/i.test(r.company) || r.people.some((p) => p.kind === "colleague" && p.label === "Ex-Microsoft"))),
    `${first.results?.[0]?.people?.map((p) => p.label).join(", ")}`);
  const stages = [...new Set(seen.map((p) => p.stage))];
  const lastAI = seen.filter((p) => p.stage === "ai").at(-1);
  check("while it ran, A could read how far it had got", seen.length > 0 && seen.every((p) => ["details", "ai"].includes(p.stage) && p.total > 0 && p.done <= p.total),
    `${asked} asks; stages ${stages.join(", ") || "none"}${lastAI ? `; last "AI-scoring ${lastAI.done} of ${lastAI.total}"` : ""}`);
  check("B could not read A's progress", bSaw === null);
  check("once it finished there is no progress to read", (await (await site(a.token, "GET", "check", { query: "?progress=1" })).json()).progress === null);
  check("every drop keeps its reason", (first.droppedByReason || []).every((d) => d.reason && d.count > 0));

  // AI scoring, against the fake OpenRouter.
  const firstAI = s.aiScoredThisRun || 0;
  let usage = await usageOf(a.id);
  check(`A's first check AI-scores every role that passed, up to ${AI_ROLES_PER_CHECK}`, firstAI > 0 && fakeAI.calls === firstAI &&
    (s.aiWaiting === 0 || firstAI === AI_ROLES_PER_CHECK), `${firstAI} AI-scored, ${s.aiWaiting} waiting, ${s.passedFilter} passed, $${s.costUsd}`);
  check("no keyword number reaches the page", first.results.every((r) => r.method === "ai" || (r.fit === null && r.why === null)));
  check("the counter goes down by what was scored", first.ai?.left === AI_ROLES_PER_DAY - firstAI && usage.roles_scored === firstAI,
    `${first.ai?.left} of ${first.ai?.limit} left; ai_usage ${usage.roles_scored} roles, $${usage.cost_usd}`);
  check("the check's cost is what OpenRouter reported", Math.abs(s.costUsd - firstAI * FAKE_COST) < 1e-6 && Math.abs(Number(usage.cost_usd) - firstAI * FAKE_COST) < 1e-6);
  check("AI fits come first on the board", first.results.findIndex((r) => r.method !== "ai") === -1 ||
    first.results.slice(first.results.findIndex((r) => r.method !== "ai")).every((r) => r.method !== "ai"));

  // The site's daily budget: with today's row at the cap, AI pauses for everyone and the board still lists every role.
  await rest("POST", "/rest/v1/site_spend?on_conflict=day", { key: SECRET, body: { day: today, cost_usd: SITE_DAILY_USD }, prefer: "resolution=merge-duplicates" });
  const callsBefore = fakeAI.calls;
  res = await site(a.token, "POST", "check");
  const paused = await res.json();
  check("at the site's daily budget, AI pauses and the board still lists every role", res.status === 200 && fakeAI.calls === callsBefore &&
    paused.results?.length >= first.results.length && (s.aiWaiting === 0 || paused.summary?.aiPaused === "site"),
    `${paused.summary?.aiPaused}, ${paused.results?.length} on the board`);
  res = await site(a.token, "GET", "check");
  const read = await res.json();
  check("the page learns only that AI is paused, never the site's spending", read.ai?.paused === "site" &&
    Object.keys(read.ai).sort().join(",") === "left,limit,on,paused,perCheck" && !/cost|spend/i.test(JSON.stringify(read.ai)));
  check("A's usage was given back when the site could not cover it", (await usageOf(a.id)).roles_scored === firstAI);
  await rest("PATCH", `/rest/v1/site_spend?day=eq.${today}`, { key: SECRET, body: { cost_usd: siteBefore ? siteBefore.cost_usd : 0, roles_scored: siteBefore ? siteBefore.roles_scored : 0 } });

  started = Date.now();
  res = await site(a.token, "POST", "check");
  const second = await res.json();
  check("A's next check reuses saved scores and AI-scores only new ones", res.status === 200 && second.results.length >= first.results.length,
    `${((Date.now() - started) / 1000).toFixed(1)} s, ${second.summary?.scoredThisRun} newly ranked, ${second.summary?.aiScoredThisRun} newly AI-scored, ${second.results.length} on the board`);
  usage = await usageOf(a.id);
  check("no role was paid for twice: AI scores saved equal roles counted", (await aiScoresOf(a.id)) === usage.roles_scored && fakeAI.calls === usage.roles_scored,
    `${usage.roles_scored} counted, ${fakeAI.calls} calls`);
  res = await site(a.token, "GET", "check");
  const aBoard = (await res.json()).latest;
  check("A's last board comes back", res.status === 200 && aBoard?.summary?.scored > 0);

  // Decisions: A saves one role, passes on another with a reason, and undoes a third; the server keeps the snapshot.
  const [r1, r2, r3] = aBoard?.results || [];
  const decide = (who, body) => site(who.token, "POST", "decision", { body: JSON.stringify(body) });
  const saved = await decide(a, { postingId: r1?.id, decision: "saved", snapshot: { title: "Made up" } });
  const passed = await decide(a, { postingId: r2?.id, decision: "passed", reason: "senior" });
  await decide(a, { postingId: r3?.id, decision: "applied" });
  const undone = await decide(a, { postingId: r3?.id, decision: "clear" });
  const aDecisions = (await (await site(a.token, "GET", "decision")).json()).decisions || [];
  check("A saves, passes with a reason and undoes, and the list comes back", saved.status === 200 && passed.status === 200 && undone.status === 200 &&
    aDecisions.length === 2 && aDecisions.some((d) => d.decision === "passed" && d.reason === "senior"), `${aDecisions.length} decisions`);
  check("the saved snapshot is the board's, not what the page sent", aDecisions.find((d) => d.postingId === r1?.id)?.snapshot?.title === r1?.title);

  // The end of the allowance: with 2 left, a check can AI-score at most 2.
  await rest("PATCH", `/rest/v1/ai_usage?user_id=eq.${a.id}&day=eq.${today}`, { key: SECRET, body: { roles_scored: AI_ROLES_PER_DAY - 2 } });
  res = await site(a.token, "POST", "check");
  const nearEnd = await res.json();
  usage = await usageOf(a.id);
  check("near the end of the allowance a check gets only what is left", res.status === 200 && nearEnd.summary.aiScoredThisRun <= 2 && usage.roles_scored <= AI_ROLES_PER_DAY,
    `${nearEnd.summary.aiScoredThisRun} AI-scored, ${nearEnd.ai?.left} left, ${usage.roles_scored} counted`);

  // Attacks, as account B and as a signed-out visitor.
  check("B cannot read A's resume", rows(await rest("GET", `/rest/v1/profiles?select=resume_ciphertext&user_id=eq.${a.id}`, { token: b.token })).length === 0);
  check("B cannot read A's scores", rows(await rest("GET", `/rest/v1/scores?select=posting_id&user_id=eq.${a.id}`, { token: b.token })).length === 0);
  check("B cannot read A's checks", rows(await rest("GET", `/rest/v1/runs?select=id&user_id=eq.${a.id}`, { token: b.token })).length === 0);
  check("B cannot read A's decisions", rows(await rest("GET", `/rest/v1/decisions?select=posting_id&user_id=eq.${a.id}`, { token: b.token })).length === 0);
  res = await site(b.token, "POST", "decision", { body: JSON.stringify({ postingId: r1?.id, decision: "saved" }) });
  check("B cannot decide on a role from A's board", res.status === 400, `HTTP ${res.status}`);
  const forgedDecision = await rest("POST", "/rest/v1/decisions", { token: b.token, body: { user_id: b.id, posting_id: "made-up", decision: "saved", snapshot: {} } });
  check("B cannot write a decision directly", forgedDecision.status === 401 || forgedDecision.status === 403, `HTTP ${forgedDecision.status}`);
  const forged = await rest("POST", "/rest/v1/scores", { token: b.token, body: { user_id: b.id, posting_id: first.results?.[0]?.id || "x", method: "keywords", cache_key: "x", fit: 100 } });
  check("B cannot write a score for itself", forged.status === 401 || forged.status === 403, `HTTP ${forged.status}`);
  check("B cannot read A's AI usage", rows(await rest("GET", `/rest/v1/ai_usage?select=roles_scored&user_id=eq.${a.id}`, { token: b.token })).length === 0);
  const reset = await rest("POST", "/rest/v1/ai_usage", { token: b.token, body: { user_id: b.id, day: today, roles_scored: -1000 } });
  const lowered = await rest("PATCH", `/rest/v1/ai_usage?user_id=eq.${a.id}`, { token: a.token, body: { roles_scored: 0 }, prefer: "return=representation" });
  check("nobody can write their own AI usage to get more", (reset.status === 401 || reset.status === 403) && (lowered.status === 401 || lowered.status === 403 || rows(lowered).length === 0),
    `HTTP ${reset.status} and ${lowered.status}`);
  const spend = await rest("GET", "/rest/v1/site_spend?select=cost_usd", { token: b.token });
  check("signed-in people cannot see the site's spending", rows(spend).length === 0, `HTTP ${spend.status}`);
  const overwrite = await rest("PATCH", `/rest/v1/preferences?user_id=eq.${a.id}`, { token: b.token, body: { prefs: {} }, prefer: "return=representation" });
  check("B cannot change A's choices", rows(overwrite).length === 0, `HTTP ${overwrite.status}, ${rows(overwrite).length} rows changed`);
  res = await site(b.token, "POST", "check");
  check("B's check uses B's account, not A's resume", res.status === 400 && /resume/i.test((await res.json()).error));
  await rest("POST", "/rest/v1/runs", { key: SECRET, body: { user_id: b.id, run_at: new Date().toISOString(), summary: { status: "running" } } });
  res = await site(b.token, "POST", "check");
  check("while an earlier check is still running, the next one is refused", res.status === 409, `HTTP ${res.status}`);
  res = await site(null, "POST", "check");
  check("a signed-out visitor cannot run a check", res.status === 401);
  res = await site("forged.token.value", "GET", "me");
  check("a made-up session token is refused", res.status === 401);
  const anonPostings = await rest("GET", "/rest/v1/postings?select=id&limit=1");
  check("signed-out visitors cannot read postings", rows(anonPostings).length === 0, `HTTP ${anonPostings.status}`);
  res = await site(a.token, "DELETE", "account", { body: JSON.stringify({ confirm: "yes" }) });
  check("deleting an account needs the exact confirmation", res.status === 400);

  // Find roles for me, as B: refused without a resume, then one AI call (the fake answers with one unknown key).
  res = await site(b.token, "POST", "setup", { body: JSON.stringify({ auto: true }) });
  check("Find roles for me needs a resume first", res.status === 400 && /resume/i.test((await res.json()).error));
  await site(b.token, "POST", "resume", { body: pdf, headers: { "X-File-Name": "resume-sample.pdf" } });
  const picksBefore = fakeAI.picks;
  const bUsedBefore = (await usageOf(b.id)).roles_scored;
  res = await site(b.token, "POST", "setup", { body: JSON.stringify({ auto: true }) });
  const auto = await res.json();
  check("Find roles for me picks from the resume with one AI call", res.status === 200 && auto.chosen?.by === "ai" && fakeAI.picks === picksBefore + 1,
    `${auto.picked?.roles?.join(", ")} · ${auto.picked?.cities?.join(", ")} · ${auto.companies} companies · $${auto.chosen?.costUsd}`);
  check("only known kinds of role and cities are kept, with every sector", JSON.stringify(auto.picked?.roles) === '["product","strategy"]' &&
    JSON.stringify(auto.picked?.cities) === '["newYork"]' && auto.picked?.sectors?.length === Object.keys(STARTER_SECTORS).length);
  const bPrefs = rows(await rest("GET", `/rest/v1/preferences?select=prefs&user_id=eq.${b.id}`, { key: SECRET }))[0]?.prefs;
  check("the picks are saved like the form's, and the reason is not saved", bPrefs?.setup?.auto === "ai" && bPrefs.titleInclude?.includes("Product Manager") &&
    bPrefs.locations?.includes("New York") && !JSON.stringify(bPrefs).includes("made-up pick"));
  const bUsage = await usageOf(b.id);
  check("it counts as 1 of B's AI scores today, at its real cost", bUsage.roles_scored === bUsedBefore + 1 && auto.ai?.left === AI_ROLES_PER_DAY - bUsedBefore - 1 &&
    Math.abs(Number(bUsage.cost_usd) - FAKE_COST) < 1e-6, `${auto.ai?.left} of ${auto.ai?.limit} left`);
  res = await site(b.token, "GET", "setup");
  const bSetup = await res.json();
  check("the page reads the picks back, marked as chosen by AI", res.status === 200 && bSetup.picked?.auto === "ai");
  check("a Class of 2027 resume is read as a full-time search", bSetup.picked?.recruiting === "fulltime-2027" && bSetup.choices?.recruiting?.length === 2,
    bSetup.picked?.recruiting);
  // What they are recruiting for: B switches to a summer internship (setup saves are 2 seconds apart).
  await new Promise((r) => setTimeout(r, 2100));
  res = await site(b.token, "POST", "setup", { body: JSON.stringify({ recruiting: "internship-2027", roles: ["strategy"], sectors: ["ai"], maxAgeDays: 30 }) });
  const bIntern = rows(await rest("GET", `/rest/v1/preferences?select=prefs&user_id=eq.${b.id}`, { key: SECRET }))[0]?.prefs;
  check("B can switch to a summer internship search, which keeps only internships", res.status === 200 &&
    bIntern?.setup?.recruiting === "internship-2027" && JSON.stringify(bIntern.tracks) === '["Internship"]', `HTTP ${res.status}`);

  // Every company: B searches every starter company and the open directory's, read by title in one database search.
  await new Promise((r) => setTimeout(r, 2100));
  res = await site(b.token, "POST", "setup", { body: JSON.stringify({ everyCompany: true, roles: ["strategy", "product"], cities: ["newYork"], sectors: [], maxAgeDays: 14 }) });
  const everySaved = await res.json();
  check("B can search every company", res.status === 200 && everySaved.companies > 9000, `${everySaved.companies} companies`);
  // The made-up "still running" check from earlier would refuse this one, so it is marked as ended first.
  await rest("PATCH", `/rest/v1/runs?user_id=eq.${b.id}&summary->>status=eq.running`, { key: SECRET, body: { summary: { status: "failed" } } });
  const everyStarted = Date.now();
  res = await site(b.token, "POST", "check");
  const every = await res.json();
  const everySeconds = Math.round((Date.now() - everyStarted) / 1000);
  check("an Every company check reads by title, and counts what the search left out", res.status === 200 && every.summary?.everyCompany === true &&
    every.summary.found > every.summary.passedFilter && (every.droppedByReason || []).some((d) => /^No target keyword in title, or a place/.test(d.reason)),
    res.status === 200 ? `${every.summary?.found?.toLocaleString("en-US")} roles in the window, ${every.summary?.passedFilter} passed, ${every.summary?.aiScoredThisRun} AI-scored, ${everySeconds} seconds`
      : `HTTP ${res.status}: ${every.error}`);

  // Tune your ranking: the dials are checked like the laptop app's, belong to one person, and saving them runs nothing.
  await new Promise((r) => setTimeout(r, 2100));
  const runsOf = async (id) => rows(await rest("GET", `/rest/v1/runs?select=id&user_id=eq.${id}`, { key: SECRET })).length;
  const bRunsBefore = await runsOf(b.id);
  res = await site(b.token, "POST", "scoring", { body: JSON.stringify({ weights: { size: 7 } }) });
  check("dials outside the scale are refused", res.status === 400, `HTTP ${res.status}`);
  res = await site(b.token, "POST", "scoring", { body: JSON.stringify({ weights: { roles: { strategy: 2 }, freshness: 1, dream: ["Acme"] } }) });
  const bDials = rows(await rest("GET", `/rest/v1/preferences?select=prefs&user_id=eq.${b.id}`, { key: SECRET }))[0]?.prefs?.weights;
  check("B can save dials, and saving them runs no check", res.status === 200 && bDials?.roles?.strategy === 2 && bDials?.dream?.[0] === "Acme" &&
    (await runsOf(b.id)) === bRunsBefore, `HTTP ${res.status}`);
  res = await site(a.token, "GET", "scoring");
  const aDials = await res.json();
  check("A reads only its own dials", res.status === 200 && !aDials.weights?.roles?.strategy && !(aDials.weights?.dream || []).length, `HTTP ${res.status}`);

  // Add a company from its careers link: only the five job systems' own hosts, a list only its owner sees or
  // changes, the server alone writes it, and Remove.
  const addCompany = (token, link, name) => site(token, "POST", "watchlist", { body: JSON.stringify({ link, name }) });
  res = await addCompany(b.token, "https://evil.example.com/careers");
  check("a link outside the five job systems is refused", res.status === 400, `HTTP ${res.status}`);
  res = await addCompany(b.token, "https://job-boards.greenhouse.io/anthropic", "B's pick");
  const bAdded = await res.json();
  check("B can add a company the daily fetch already reads, under B's own name", res.status === 200 && bAdded.added && bAdded.company?.company === "B's pick" && /already reads/.test(bAdded.note || ""), `HTTP ${res.status}`);
  res = await addCompany(b.token, `https://jobs.lever.co/rolehop-check-${crypto.randomBytes(4).toString("hex")}`);
  check("a board that does not answer is refused", res.status === 400 && /did not answer/.test((await res.json()).error || ""), `HTTP ${res.status}`);
  res = await site(a.token, "GET", "watchlist");
  check("A cannot see B's companies", res.status === 200 && (await res.json()).companies.length === 0, `HTTP ${res.status}`);
  res = await site(a.token, "DELETE", "watchlist", { query: `?id=${bAdded.company?.id}` });
  check("A cannot remove B's company", res.status === 404, `HTTP ${res.status}`);
  const forgedCompany = await rest("POST", "/rest/v1/watchlist", { token: b.token, body: { user_id: b.id, company: "Made up", ats: "lever", board: "made-up" } });
  check("B cannot write the list directly", forgedCompany.status === 401 || forgedCompany.status === 403, `HTTP ${forgedCompany.status}`);
  res = await site(b.token, "DELETE", "watchlist", { query: `?id=${bAdded.company?.id}` });
  const bLeft = await (await site(b.token, "GET", "watchlist")).json();
  check("B can remove its company", res.status === 200 && bLeft.companies.length === 0, `HTTP ${res.status}`);

  // The per-person rate limit (five checks in ten minutes, counted from rows written before any work) and one
  // check at a time.
  const burst = await Promise.all(Array.from({ length: 6 }, () => site(a.token, "POST", "check").then((r) => r.status)));
  const ran = burst.filter((code) => code === 200).length;
  check("6 checks sent at once do not get past the limit", ran <= 1 && burst.every((code) => [200, 409, 429].includes(code)),
    `${ran} ran, ${burst.filter((c) => c === 409).length} refused as still running, ${burst.filter((c) => c === 429).length} over the limit`);
  res = await site(a.token, "POST", "check");
  check("the next check is refused too", res.status === 429);
  const wipe = await rest("DELETE", `/rest/v1/runs?user_id=eq.${a.id}`, { token: a.token, prefer: "return=representation" });
  check("A cannot delete its own past checks to reset the limit", wipe.status === 401 || wipe.status === 403 || rows(wipe).length === 0, `HTTP ${wipe.status}`);
  // Two uploads in a row (the first upload was over 10 seconds ago by now, so this pair is the test).
  await site(a.token, "POST", "resume", { body: pdf, headers: { "X-File-Name": "resume-sample.pdf" } });
  res = await site(a.token, "POST", "resume", { body: pdf, headers: { "X-File-Name": "resume-sample.pdf" } });
  check("a second upload within 10 seconds is refused", res.status === 429);

  // Remove resume, then delete the account.
  const usedBeforeStartOver = (await usageOf(a.id)).roles_scored;
  res = await site(a.token, "DELETE", "resume");
  const left = await Promise.all(["profiles?select=resume_ciphertext", "scores?select=posting_id", "runs?select=summary"].map((t) => rest("GET", `/rest/v1/${t}&user_id=eq.${a.id}`, { key: SECRET })));
  check("Start over removes the resume and its scores, and clears past boards", res.status === 200 && !rows(left[0])[0]?.resume_ciphertext && rows(left[1]).length === 0 &&
    rows(left[2]).length > 0 && rows(left[2]).every((r) => !r.summary.results));
  res = await site(a.token, "POST", "resume", { body: pdf, headers: { "X-File-Name": "resume-sample.pdf" } });
  check("Start over does not reset the upload limit", res.status === 429);
  check("Start over does not reset the AI allowance", (await usageOf(a.id)).roles_scored === usedBeforeStartOver, `${usedBeforeStartOver} still counted`);
  res = await site(a.token, "DELETE", "account", { body: JSON.stringify({ confirm: "delete my account" }) });
  const gone = await rest("GET", `/auth/v1/admin/users/${a.id}`, { key: SECRET });
  check("Delete my account removes the account", res.status === 200 && gone.status === 404, `HTTP ${gone.status}`);
  if (gone.status === 404) delete people.a;
} catch (err) {
  check("the run finished", false, err.message);
} finally {
  for (const who of Object.values(people)) await rest("DELETE", `/auth/v1/admin/users/${who.id}`, { key: SECRET });
  // The fake checks' made-up costs come off the site's budget again.
  if (siteBefore) await rest("PATCH", `/rest/v1/site_spend?day=eq.${today}`, { key: SECRET, body: siteBefore });
  else await rest("DELETE", `/rest/v1/site_spend?day=eq.${today}`, { key: SECRET });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed. ${fakeAI.calls} AI calls, all to the fake OpenRouter ($0). Test accounts deleted.`);
process.exit(failed ? 1 : 0);
