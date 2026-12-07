// The live demo at rolehop.ai/livedemo (src/livedemo.js builds the page from index.html). This file loads before
// app.js and stands in for sign-in and the server, so the real page runs on one saved board: the fictional Taylor
// Brooks resume, its choices, and a real check, from /livedemo-board.json (npm run build-livedemo). It never calls
// the site's /api/* routes except /api/config (for the analytics key), and never Supabase or the AI, so a visitor
// costs nothing and changes nothing.
//   - "Continue with Google" (or an email) goes straight in as the demo person, for this tab only.
//   - The resume and the choices are already there; Check my list replays the saved check behind the progress
//     cover, then shows the board.
//   - Save, Applied, Not for me and the dials work, kept in this tab (sessionStorage). Sign out starts over.
//   - Uploading, Find roles for me, changing choices, adding companies, Start over and Delete my account say that
//     they need a real sign-in.
(() => {
  const realFetch = window.fetch.bind(window);
  const saved = realFetch("/livedemo-board.json").then((r) => {
    if (!r.ok) throw new Error("The demo board is missing.");
    return r.json();
  });
  // The decision rules the server uses (src/decision-rules.js, copied by the build), loaded at the first decision.
  let rules = null;

  // How long the replay takes: reading boards, then "AI-scoring 3 of 8 roles", about as long as a short real check.
  const READING_MS = 2500;
  const SCORING_MS = 6000;
  const OFF = "That is off in the live demo. Sign in at rolehop.ai to try it with your own resume.";
  const AI = { on: true, limit: 300, perCheck: 150, left: 300, paused: null };

  // This tab's demo: { in, checks, decisions: { [postingId]: decision }, weights, aiLeft }.
  const KEY = "rolehop-livedemo";
  let state = {};
  try { state = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { state = {}; }
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: this visit only */ } };

  // ---------- Sign-in: the few Supabase calls app.js makes ----------

  const SESSION = { access_token: "live-demo" };
  let listener = null;
  const tell = (event) => setTimeout(() => listener?.(event, state.in ? SESSION : null), 0);
  const signIn = async () => { state = { in: true }; keep(); tell("SIGNED_IN"); return { error: null }; };
  const auth = {
    onAuthStateChange(cb) { listener = cb; tell("INITIAL_SESSION"); return { data: { subscription: { unsubscribe() { listener = null; } } } }; },
    signInWithOAuth: signIn,
    signInWithOtp: signIn,
    async signOut() { state = {}; keep(); tell("SIGNED_OUT"); return { error: null }; }
  };
  window.supabase = { createClient: () => ({ auth }) };

  // ---------- The server ----------

  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const ai = () => ({ ...AI, left: state.aiLeft ?? AI.left });
  const decisionList = () => Object.values(state.decisions || {}).sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt));

  // The saved board as a check made now would show it: on the first check every role is new, as it is for anyone.
  function boardNow(s) {
    const first = state.checks === 1;
    return {
      ...s.board,
      summary: { ...s.board.summary, runAt: state.checkedAt, newCount: first ? s.board.results.length : 0, scoredThisRun: 0, aiScoredThisRun: 0, waiting: 0, aiWaiting: 0, aiPaused: null, aiStopped: false, costUsd: 0 },
      results: s.board.results.map((r) => ({ ...r, isNew: first }))
    };
  }

  let replay = null;
  function progress() {
    if (!replay) return null;
    const t = Date.now() - replay.started;
    if (t < READING_MS) return { stage: "boards", done: 0, total: 0 };
    return { stage: "ai", done: Math.min(replay.total, Math.floor(((t - READING_MS) / SCORING_MS) * replay.total)), total: replay.total };
  }

  async function answer(path, method, body) {
    const s = await saved;
    const url = new URL(path, location.origin);
    const route = url.pathname;
    if (route === "/api/config") {
      let analytics = null;
      try { analytics = (await (await realFetch("/api/config")).json()).analytics || null; } catch { analytics = null; }
      return reply({ liveDemo: true, analytics: analytics && { ...analytics, app: "live_demo" } });
    }
    if (!state.in) return reply({ error: "Sign in first." }, 401);
    if (route === "/api/me") {
      return reply({ email: "Live demo", hasResume: true, resumeFileName: s.resume.fileName, resumeUploadedAt: s.resume.uploadedAt });
    }
    if (route === "/api/setup") return method === "GET" ? reply(s.setup) : reply({ error: OFF }, 400);
    if (route === "/api/watchlist") return method === "GET" ? reply(s.watchlist) : reply({ error: OFF }, 400);
    if (route === "/api/scoring") {
      if (method === "GET") return reply({ weights: state.weights || s.scoring.weights, context: s.scoring.context });
      state.weights = body?.weights || {};
      keep();
      return reply({ saved: true, weights: state.weights });
    }
    if (route === "/api/check") {
      if (method === "GET" && url.searchParams.has("progress")) return reply({ progress: progress() });
      if (method === "GET") return reply({ latest: state.checks ? boardNow(s) : null, ai: ai() });
      if (replay) return reply({ error: "A check is already running." }, 409);
      const scored = s.board.results.filter((r) => r.method === "ai").length;
      replay = { started: Date.now(), total: scored };
      try {
        await wait(READING_MS + SCORING_MS + 400);
      } finally {
        replay = null;
      }
      state.checks = (state.checks || 0) + 1;
      state.checkedAt = new Date().toISOString();
      if (state.checks === 1) state.aiLeft = Math.max(0, AI.left - scored);
      keep();
      return reply({ ...boardNow(s), ai: ai() });
    }
    if (route === "/api/decision") {
      if (method === "GET") return reply({ decisions: decisionList() });
      const { decisionProblem, snapshot } = await (rules ||= import("/vendor/decision-rules.js"));
      const postingId = String(body?.postingId || "");
      const problem = decisionProblem(body?.decision, body?.reason);
      if (problem) return reply({ error: problem }, 400);
      state.decisions = state.decisions || {};
      if (body.decision === "clear") {
        delete state.decisions[postingId];
        keep();
        return reply({ cleared: true, postingId });
      }
      const role = state.checks ? s.board.results.find((r) => r.id === postingId) : null;
      const snap = role ? snapshot({ role, from: "board", method: role.method || null }) : state.decisions[postingId]?.snapshot;
      if (!snap) return reply({ error: "That role is not on your latest board. Run a check and try again." }, 400);
      const decision = { postingId, decision: body.decision, reason: body.decision === "passed" ? body.reason : null, snapshot: snap, decidedAt: new Date().toISOString() };
      state.decisions[postingId] = decision;
      keep();
      return reply({ decision });
    }
    // Upload or remove a resume, delete the account, and anything else: only with a real sign-in.
    return reply({ error: OFF }, 400);
  }

  window.fetch = async (input, opts = {}) => {
    const path = typeof input === "string" ? input : input.url;
    if (!new URL(path, location.origin).pathname.startsWith("/api/")) return realFetch(input, opts);
    let body = null;
    try { body = typeof opts.body === "string" ? JSON.parse(opts.body) : null; } catch { body = null; }
    try {
      return await answer(path, (opts.method || "GET").toUpperCase(), body);
    } catch (err) {
      return reply({ error: err.message || "The live demo could not load." }, 500);
    }
  };

  // The banner's date: the day the saved check ran.
  saved.then((s) => {
    const when = document.getElementById("demoWhen");
    if (when && s.checkedAt) when.textContent = new Date(s.checkedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }).catch(() => {});
})();
