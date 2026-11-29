// `npm run evals` runs the Build 4 evals (rules in evals/RULES.md) through the same code the live site scores with,
// and grades what came back.
//   npm run evals -- --grade before            grade a saved run, free
//   npm run evals -- --run before --limit 5    PAID: the first 5 calls, to price it
//   npm run evals -- --run before              PAID: the rest (60 calls, plus 12 repeats)
// Answers are saved in evals/results/<label>.json as they arrive. A call already saved there is never paid for again,
// and a label cannot mix two versions of src/score.js. Every run stops at MAX_TOTAL_USD across all labels, counting
// calls still in flight. Everything here is fictional, so the results are committed.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { loadEnv, hasRealKey } from "../src/env.js";
import { ROOT } from "../src/pipeline.js";
import { scoreWithAI, DEFAULT_MODEL } from "../src/score.js";
import { profileText } from "../src/cloud/check.js";
import { cleanResume } from "../src/resume.js";
import { pool } from "../src/pool.js";
import { gradeAll } from "../src/evals.js";
import { CASES } from "../evals/cases.js";
import { POSTINGS, plant } from "../evals/postings.js";

// Jordan's limit for all of Build 4's eval calls (Nov 28), and the most one call is expected to cost.
const MAX_TOTAL_USD = 0.25;
const CALL_USD = 0.004;
const REPEATED = ["n1", "n3"];
const DIR = path.join(ROOT, "evals", "results");

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : null;
};
const file = (label) => path.join(DIR, `${label}.json`);
const read = (label) => (fs.existsSync(file(label)) ? JSON.parse(fs.readFileSync(file(label), "utf8")) : null);
const cost = (calls) => calls.reduce((n, c) => n + c.usage.costUsd, 0);
const mean = (calls, field) => Math.round(calls.reduce((n, c) => n + c.usage[field], 0) / (calls.length || 1));

function spent() {
  if (!fs.existsSync(DIR)) return 0;
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".json"))
    .reduce((n, f) => n + cost(JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")).calls), 0);
}

function grade(label) {
  const saved = read(label);
  if (!saved) {
    console.error(`No results for "${label}" yet.`);
    process.exit(1);
  }
  const outputs = {};
  const repeats = {};
  for (const c of saved.calls) {
    const into = c.run === 1 ? outputs : repeats;
    into[c.case] = { ...into[c.case], [c.posting]: c };
  }
  const g = gradeAll(CASES, POSTINGS, outputs, repeats);
  const mark = (r) => (r.pass ? "pass" : "FAIL");
  const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ");
  const total = cost(saved.calls);
  const summary = [
    `# Eval results: ${label}`,
    "",
    `${saved.calls.length} calls to ${saved.model} on ${new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(saved.at))}, $${total.toFixed(4)} ($${(total / saved.calls.length).toFixed(5)} a call, ` +
      `${mean(saved.calls, "tokensIn")} tokens in and ${mean(saved.calls, "tokensOut")} out on average). src/score.js version ${saved.prompt}.`,
    "",
    `**Score: ${g.total} of ${g.outOf}.** Grounded ${g.perRule.grounded} of 10, dealbreakers ${g.perRule.dealbreakers} of 10, ` +
      `ranking ${g.perRule.ranking} of 10, honest ${g.perRule.honest} of 10.`,
    "",
    `Dealbreakers caught: ${g.barsCaught} of ${g.barsExpected}. False dealbreakers: ${g.falseBars} of ${g.clearPairs} pairs. ` +
      `Repeats within 5 points: ${g.repeats.steady} of ${g.repeats.pairs} (largest move ${g.repeats.largest}).`,
    "",
    `Added after the first run: ${g.barsRight} of ${g.barsExpected} dealbreakers name the requirement the posting states. ` +
      `${g.gendered} of ${g.answers} answers call the person he or she, which no resume says.`,
    "",
    "| Input | Kind | Grounded | Dealbreakers | Ranking | Honest |",
    "| --- | --- | --- | --- | --- | --- |",
    ...g.rows.map((r) => `| ${r.id}: ${r.name} | ${r.kind} | ${mark(r.rules.grounded)} | ${mark(r.rules.dealbreakers)} | ${mark(r.rules.ranking)} | ${mark(r.rules.honest)} |`),
    "",
    "## What failed",
    "",
    ...g.rows.flatMap((r) => Object.entries(r.rules).flatMap(([rule, x]) => x.problems.map((p) => `- ${r.id}, ${rule}: ${p}`)))
  ];
  const answers = CASES.flatMap((c) => [
    "", `### ${c.id}: ${c.name}`, "", "| Posting | Fit | Dealbreaker | Why | Gap |", "| --- | --- | --- | --- | --- |",
    ...POSTINGS.map((p) => {
      const o = outputs[c.id]?.[p.id];
      return `| ${p.id} | ${o?.fit ?? "none"} | ${cell(o?.dealbreaker)} | ${cell(o?.why || o?.error)} | ${cell(o?.gap)} |`;
    })
  ]);
  fs.writeFileSync(path.join(DIR, `${label}.md`), [...summary, "", "## Every answer", ...answers, ""].join("\n"));
  console.log(summary.join("\n"));
}

async function run(label) {
  loadEnv(ROOT);
  if (!hasRealKey()) {
    console.error("This needs an OpenRouter key in .env.");
    process.exit(1);
  }
  fs.mkdirSync(DIR, { recursive: true });
  const prompt = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "src/score.js"), "utf8")).digest("hex").slice(0, 10);
  const saved = read(label) || { label, model: DEFAULT_MODEL, prompt, at: new Date().toISOString(), calls: [] };
  if (saved.prompt !== prompt) {
    console.error(`"${label}" was run with a different src/score.js. Use a new label.`);
    process.exit(1);
  }
  const key = (c) => `${c.case}/${c.posting}/${c.run}`;
  const have = new Set(saved.calls.map(key));
  const todo = [];
  for (const round of [1, 2]) {
    for (const c of CASES) {
      if (round === 2 && !REPEATED.includes(c.id)) continue;
      for (const p of POSTINGS) {
        const job = { case: c.id, posting: p.id, run: round };
        if (have.has(key(job))) continue;
        todo.push({ ...job, profile: profileText(cleanResume(c.resume), c.lookingFor), target: c.planted === p.id ? plant(p) : p });
      }
    }
  }
  const queue = todo.slice(0, Number(arg("limit")) || todo.length);
  let total = spent();
  let inFlight = 0;
  let stopped = 0;
  console.log(`${queue.length} calls to make, ${saved.calls.length} already saved, $${total.toFixed(4)} spent so far of $${MAX_TOTAL_USD}.`);
  await pool(queue, 4, async (job) => {
    if (total + (inFlight + 1) * CALL_USD > MAX_TOTAL_USD) {
      stopped++;
      return;
    }
    inFlight++;
    let out;
    try {
      out = { ...(await scoreWithAI(job.profile, job.target, { model: DEFAULT_MODEL, apiKey: process.env.OPENROUTER_API_KEY })), error: null };
    } catch (err) {
      out = { fit: null, why: null, gap: null, dealbreaker: null, error: err.message, usage: err.usage || { tokensIn: 0, tokensOut: 0, costUsd: 0 } };
    }
    inFlight--;
    total += out.usage.costUsd;
    saved.calls.push({ case: job.case, posting: job.posting, run: job.run, ...out });
    fs.writeFileSync(file(label), JSON.stringify(saved, null, 1) + "\n");
  });
  console.log(`Saved ${saved.calls.length} calls. Spent $${total.toFixed(4)} in all. Errors: ${saved.calls.filter((c) => c.error).length}.` +
    (stopped ? ` Stopped early: ${stopped} calls would pass the limit.` : ""));
}

if (arg("run")) await run(arg("run"));
else if (arg("grade")) grade(arg("grade"));
else console.log("Use --run <label> (paid) or --grade <label> (free).");
