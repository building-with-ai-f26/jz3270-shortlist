// The hosted site (CLOUD-PLAN.md, steps 3 and 5). Supabase's library signs people in with Google or an email
// link and keeps the session in this browser; every request to /api/* carries the session, and the server checks
// it with Supabase again before doing anything. Signed in, the page has three steps (resume, what you want,
// Check my list) and then the board.
//
// Safety: everything from the server or a job board goes in with textContent through el(), never as HTML, and
// a link is only kept when it starts with https://, so a posting cannot run script on this page.
(() => {
  const $ = (id) => document.getElementById(id);
  const CARD_VIEWS = ["loading", "signedOut", "unavailable"];
  const showCard = (id) => { for (const v of CARD_VIEWS) $(v).hidden = v !== id; };
  const say = (text, bad = false) => { $("msg").textContent = text || ""; $("msg").classList.toggle("bad", bad); };
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GRAD = "2027 grad";
  // Product analytics (site/analytics.js): counts and kinds only, never resume text, titles or choices.
  const track = (event, props) => window.rolehopAnalytics?.track(event, props);
  const fileType = (name) => (/\.pdf$/i.test(name) ? "pdf" : /\.docx$/i.test(name) ? "docx" : "text");
  // Who a Reach out link finds (src/people.js gives each link a kind; boards from before Dec 7 have only labels).
  const kindOf = (p) => p.kind || (/alumni/i.test(p.label) ? "alumni" : /^Ex-/.test(p.label) ? "colleague" : /2nd-degree/i.test(p.label) ? "network"
    : /recruit/i.test(p.label) ? "recruiters" : /MBAs/i.test(p.label) ? "mbas" : "team");
  // The link type PostHog has counted since Build 2 ("connections" for 2nd-degree).
  const linkType = (p) => (kindOf(p) === "network" ? "connections" : kindOf(p));
  const SHOW_FIRST = 20;

  let toastTimer;
  function toast(text, bad = false) {
    const t = $("toast");
    t.textContent = text;
    t.classList.toggle("bad", bad);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 4500);
  }

  // Builds an element. Strings become text, "on..." props become listeners, and href is kept only for https.
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "className") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "href") { if (/^https:\/\//i.test(v)) node.href = v; }
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : String(c));
    return node;
  }

  const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
  // 2026-12-04 in this person's own time zone, for the spreadsheet (toISOString would give tomorrow's date on a US evening).
  function isoDay(when) {
    const d = new Date(when);
    if (Number.isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function ago(iso) {
    const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!(mins >= 1)) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} hr ago`;
    const days = Math.round(hrs / 24);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  const posted = (d) => (d === null || d === undefined ? "" : d <= 0 ? "posted today" : `posted ${d} day${d === 1 ? "" : "s"} ago`);

  let client;
  let session = null;
  let me = null;
  let setup = null;
  let board = null;
  // How much AI scoring this person has left today: { on, limit, perCheck, left, paused }, or null.
  let ai = null;
  let editing = false;
  // "Find roles for me": true while it runs, and the reason for the last picks, kept only on this page (never saved).
  let choosing = false;
  let chosen = null;
  // This person's decisions on roles, by posting id: { decision, reason, snapshot, decidedAt }. The board shows "open"
  // (everything not passed on) or one kind of decision as a list.
  let decisions = new Map();
  let view = "open";
  // Tune your ranking: the saved dials and what the math needs ({ weights, context } from /api/scoring), and the
  // score math itself, the laptop app's src/yourscore.js, which the build copies to /vendor/.
  let scoring = null;
  // The companies this person added from a careers link: { companies, max }.
  let own = null;
  let scoreMath = null;
  import("/vendor/yourscore.js").then((m) => { scoreMath = m; renderBoard(); }).catch(() => {});
  let picks = { recruiting: "fulltime-2027", roles: new Set(), cities: new Set(), sectors: new Set(), every: false, age: 14 };

  async function api(path, { method = "GET", body, headers = {} } = {}) {
    const isFile = body instanceof Blob;
    const res = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${session.access_token}`, ...(body !== undefined && !isFile ? { "Content-Type": "application/json" } : {}), ...headers },
      body: isFile ? body : body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Something went wrong (HTTP ${res.status}).`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ---------- Signed out or in ----------

  async function render(s) {
    session = s;
    if (!s) {
      $("app").hidden = true;
      $("account").hidden = true;
      $("landing").hidden = false;
      return showCard("signedOut");
    }
    try {
      const [m, st, last, mine, sc, ow] = await Promise.all([api("/api/me"), api("/api/setup"), api("/api/check"),
        api("/api/decision").catch(() => ({ decisions: [] })), api("/api/scoring").catch(() => null), api("/api/watchlist").catch(() => null)]);
      me = m;
      decisions = new Map((mine.decisions || []).map((d) => [d.postingId, d]));
      setup = st;
      board = last.latest;
      ai = last.ai || null;
      scoring = sc;
      own = ow;
      $("who").textContent = me.email || "your account";
      $("landing").hidden = true;
      $("account").hidden = false;
      $("app").hidden = false;
      // Tidy the address bar after coming back from Google or an email link.
      if (location.search) history.replaceState(null, "", location.pathname);
      loadPicks();
      renderResume();
      renderWants();
      renderBoard();
      updateGo();
    } catch (err) {
      $("app").hidden = true;
      $("account").hidden = true;
      $("landing").hidden = false;
      showCard("signedOut");
      say(`Your sign-in could not be checked (${err.message}). Please sign in again.`, true);
    }
  }

  // ---------- Step 1: the resume ----------

  function renderResume() {
    const has = Boolean(me.hasResume);
    $("resumeNone").hidden = has;
    $("resumeOnFile").hidden = !has;
    $("stepResume").classList.toggle("done", has);
    $("chooseForMe").disabled = !has || choosing;
    $("chooseAgain").disabled = !has || choosing;
    $("chooseInstead").disabled = !has || choosing;
    $("chooseHint").textContent = has
      ? "Rolehop reads your resume, picks the kinds of role and cities that fit it, looks at every company, and runs your first check. You can change anything after."
      : "Upload your resume first. Then Rolehop reads it, picks the kinds of role and cities that fit it, looks at every company, and runs your first check.";
    if (has) {
      $("resumeName").textContent = me.resumeFileName;
      $("resumeWhen").textContent = `Uploaded ${day(me.resumeUploadedAt)}, stored encrypted`;
    }
  }

  async function upload(file) {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return toast("That file is over 4 MB. Save a smaller PDF or the Word version.", true);
    toast(`Reading ${file.name}...`);
    try {
      const r = await api("/api/resume", { method: "POST", body: file, headers: { "X-File-Name": encodeURIComponent(file.name) } });
      me = { ...me, hasResume: true, resumeFileName: r.resumeFileName, resumeUploadedAt: r.resumeUploadedAt };
      chosen = null;
      renderResume();
      renderWants();
      updateGo();
      track("resume_uploaded", { file_type: fileType(r.resumeFileName) });
      toast(`Got it: ${r.characters.toLocaleString("en-US")} characters of resume text, contact details removed, stored encrypted.`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      $("resumeFile").value = "";
    }
  }

  // ---------- Step 2: what you want ----------

  function loadPicks() {
    const p = setup.picked;
    picks = { recruiting: p?.recruiting || "fulltime-2027", roles: new Set(p?.roles || []), cities: new Set(p?.cities || []), sectors: new Set(p?.sectors || []), every: Boolean(p?.everyCompany), age: p?.maxAgeDays || 14 };
    $("school").value = p?.school || "";
    $("pastCompanies").value = (p?.pastCompanies || []).join(", ");
    $("lookingFor").value = p?.lookingFor || "";
    editing = false;
  }

  const labelsOf = (list, keys) => list.filter((x) => keys.has(x.key)).map((x) => x.label);
  // "Every company" covers every starter company and the open directory's.
  const companiesPicked = () => (picks.every ? setup.choices.everyCompanies || 0
    : setup.choices.sectors.filter((s) => picks.sectors.has(s.key)).reduce((n, s) => n + s.companies, 0));
  const companiesText = () => companiesPicked().toLocaleString("en-US");

  // A chip toggles itself in place, so focus stays on it.
  function toggleChip(set, key) {
    return (e) => {
      if (set.has(key)) set.delete(key); else set.add(key);
      e.currentTarget.setAttribute("aria-pressed", String(set.has(key)));
    };
  }
  function chip(label, pressed, onclick, small) {
    return el("button", { type: "button", className: "chip", "aria-pressed": String(pressed), onclick }, label, small ? el("small", { text: ` ${small}` }) : null);
  }
  function renderChips() {
    const c = setup.choices;
    $("recruiting").replaceChildren(...(c.recruiting || []).map((r) => chip(r.label, picks.recruiting === r.key, (e) => {
      picks.recruiting = r.key;
      for (const b of $("recruiting").children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    })));
    $("roles").replaceChildren(...c.roles.map((r) => chip(r.label, picks.roles.has(r.key), toggleChip(picks.roles, r.key))));
    $("cities").replaceChildren(...c.cities.map((r) => chip(r.label, picks.cities.has(r.key), toggleChip(picks.cities, r.key))));
    $("sectors").replaceChildren(...c.sectors.map((s) => chip(s.label, picks.sectors.has(s.key), toggleChip(picks.sectors, s.key), String(s.companies))));
    $("every").replaceChildren(chip("Every company", picks.every, (e) => {
      picks.every = !picks.every;
      e.currentTarget.setAttribute("aria-pressed", String(picks.every));
    }, (c.everyCompanies || 0).toLocaleString("en-US")));
    $("ages").replaceChildren(...c.ages.map((a) => chip(`${a} days`, picks.age === a, (e) => {
      picks.age = a;
      for (const b of $("ages").children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    })));
  }

  // Step 2 has three views: the choice (Find roles for me, or narrow it down) before anything is saved, the form,
  // and one line of what is saved.
  function renderWants() {
    const saved = Boolean(setup.picked);
    $("stepWants").classList.toggle("done", saved);
    $("wantsChoice").hidden = saved || editing;
    $("wantsSummary").hidden = !saved || editing;
    $("wantsForm").hidden = !editing;
    if (saved && !editing) {
      const roles = labelsOf(setup.choices.roles, picks.roles);
      const cities = labelsOf(setup.choices.cities, picks.cities);
      const sectors = labelsOf(setup.choices.sectors, picks.sectors);
      const every = sectors.length === setup.choices.sectors.length;
      const recruiting = (setup.choices.recruiting || []).find((r) => r.key === picks.recruiting);
      $("wantsLine").textContent = [
        recruiting ? recruiting.label : null,
        roles.length ? roles.join(", ") : "MBA roles of any kind",
        cities.length ? cities.join(", ") : "any city",
        `posted in the last ${picks.age} days`,
        picks.every ? `every company (${companiesText()})` : every ? `every sector (${companiesText()} companies)` : `${sectors.join(", ")} (${companiesText()} companies)`,
        own?.companies.length ? `${own.companies.length} you added` : null
      ].filter(Boolean).join(" · ");
      const by = setup.picked.auto;
      $("wantsBy").hidden = !by;
      $("wantsBy").textContent = by === "ai" ? "Chosen for you by AI" : "Chosen for you from your resume";
      const why = chosenWhy();
      $("wantsWhy").hidden = !why;
      $("wantsWhy").textContent = why;
    } else if (editing) {
      renderChips();
    }
    renderOwn();
  }

  // ---------- Step 2, continued: companies added from a careers link ----------

  function renderOwn() {
    $("own").hidden = !setup.picked || !own;
    if ($("own").hidden) return;
    const list = own.companies;
    $("ownCount").textContent = list.length ? `(${list.length} of ${own.max})` : "";
    $("ownList").replaceChildren(...list.map((c) => el("li", {},
      el("b", { text: c.company }),
      el("small", { text: `${c.system}, added ${day(c.addedAt)}` }),
      el("button", { type: "button", className: "linkish", text: "Remove", "aria-label": `Remove ${c.company}`, onclick: () => removeCompany(c) }))));
  }

  async function addCompany(e) {
    e.preventDefault();
    const link = $("ownLink").value.trim();
    if (!link) return toast("Paste a careers link first.", true);
    $("ownAdd").disabled = true;
    toast("Reading that job board...");
    try {
      const r = await api("/api/watchlist", { method: "POST", body: { link, name: $("ownName").value.trim() } });
      if (r.added) {
        own.companies = [...own.companies.filter((c) => c.id !== r.company.id), r.company];
        track("company_added", { ats: r.company.ats });
      }
      $("ownLink").value = "";
      $("ownName").value = "";
      renderWants();
      toast(r.note);
    } catch (err) {
      toast(err.message, true);
    } finally {
      $("ownAdd").disabled = false;
    }
  }

  async function removeCompany(c) {
    try {
      await api(`/api/watchlist?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      own.companies = own.companies.filter((x) => x.id !== c.id);
      renderWants();
      track("company_removed", {});
      toast(`Removed ${c.company} from your list.`);
    } catch (err) {
      toast(err.message, true);
    }
  }

  // Why the last picks were made, for this visit only. The model's sentence goes in as text, never as HTML.
  function chosenWhy() {
    if (!chosen || !setup.picked?.auto) return "";
    if (chosen.by === "ai") return chosen.why ? `Why: ${chosen.why}` : "";
    if (chosen.paused === "person") return "Today's AI scores are used up, so these come from matching words in your resume.";
    if (chosen.paused === "site") return "AI is paused for everyone until midnight New York time, so these come from matching words in your resume.";
    return "These come from matching words in your resume. Change anything that looks off.";
  }

  // "Find roles for me": the server picks from the resume and saves, then the first check runs.
  async function chooseForMe() {
    if (!me?.hasResume) return toast("Upload your resume first.", true);
    choosing = true;
    renderResume();
    $("checkingTitle").textContent = "Reading your resume";
    $("checkingText").textContent = aiReady() ? "Picking the kinds of role and cities that fit it" : "Matching it against the kinds of role and cities";
    $("checkingBar").hidden = true;
    $("checkingNote").textContent = "";
    $("checking").hidden = false;
    $("app").inert = true;
    let saved = false;
    try {
      const r = await api("/api/setup", { method: "POST", body: { auto: true } });
      track("setup_saved", { roles_count: r.picked.roles.length, cities_count: r.picked.cities.length, sectors_count: r.picked.sectors.length, first_time: !setup.picked, from: "auto", chosen_by: r.chosen.by });
      setup.picked = r.picked;
      chosen = r.chosen;
      if (r.ai) ai = r.ai;
      loadPicks();
      saved = true;
    } catch (err) {
      toast(err.message, true);
    } finally {
      choosing = false;
      $("checking").hidden = true;
      $("app").inert = false;
      renderResume();
      renderWants();
      updateGo();
    }
    if (saved) await runCheck();
  }

  async function saveWants(e) {
    e.preventDefault();
    if (!picks.sectors.size && !picks.every) return toast("Pick at least one sector of companies, or every company.", true);
    $("saveWants").disabled = true;
    try {
      const body = {
        recruiting: picks.recruiting, roles: [...picks.roles], cities: [...picks.cities], sectors: [...picks.sectors], everyCompany: picks.every, maxAgeDays: picks.age,
        school: $("school").value.trim(), pastCompanies: $("pastCompanies").value.trim(), lookingFor: $("lookingFor").value.trim()
      };
      const r = await api("/api/setup", { method: "POST", body });
      track("setup_saved", { roles_count: body.roles.length, cities_count: body.cities.length, sectors_count: body.sectors.length, first_time: !setup.picked, from: "advanced" });
      setup.picked = { ...body, pastCompanies: body.pastCompanies.split(",").map((c) => c.trim()).filter(Boolean).slice(0, 3), auto: null };
      editing = false;
      renderWants();
      updateGo();
      toast(`Saved. Your checks cover ${Number(r.companies).toLocaleString("en-US")} companies.`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      $("saveWants").disabled = false;
    }
  }

  // ---------- Step 3: the check ----------

  function updateGo() {
    const ready = Boolean(me?.hasResume && setup?.picked);
    $("checkBtn").disabled = !ready;
    $("checkHint").textContent = !me?.hasResume
      ? "Upload your resume first."
      : !setup?.picked
        ? "Find roles for me, or narrow it down yourself."
        : `Covers ${companiesText()} companies' job boards. ${aiReady() ? (board ? "Only new roles get AI-scored, so later checks are quicker." : "The first check AI-scores every role that passes, in about a minute.") : "Takes a few seconds."}`;
    renderAiLeft();
  }

  // ---------- The AI allowance ----------

  // AI scoring will run on the next check: the site has it on, and neither this person nor the site is out.
  const aiReady = () => Boolean(ai?.on && ai.left > 0 && !ai.paused);

  // The counter under Check my list. The site's own spending is never sent to the page, only whether it is paused.
  function renderAiLeft() {
    const box = $("aiLeft");
    box.hidden = !ai?.on;
    if (!ai?.on) return;
    const share = Math.max(0, Math.min(1, ai.left / ai.limit));
    const meter = el("span", { className: "meter", "aria-hidden": "true" }, el("i", { style: `width: ${Math.round(share * 100)}%` }));
    let words;
    if (ai.paused === "site") {
      words = ["AI scoring is paused for everyone until midnight New York time, because the site's daily budget is used up. New roles wait until then."];
    } else if (ai.left <= 0) {
      words = [`You have used today's ${ai.limit} AI scores. New roles wait for AI scoring until midnight New York time.`];
    } else {
      words = ["AI scoring: ", el("b", { text: `${ai.left} of ${ai.limit}` }),
        ` roles left today. Each check AI-scores up to ${ai.perCheck} new roles. Resets at midnight New York time.`];
    }
    box.classList.toggle("out", !aiReady());
    box.replaceChildren(meter, el("span", {}, ...words));
  }

  // The cover screen while a check runs. The server writes how far the check has got into the check's own row, and
  // the page asks for it every PROGRESS_MS, so a first check that AI-scores a hundred roles shows a count.
  const PROGRESS_MS = 1500;
  function showProgress(p) {
    let text = `Reading today's roles from ${companiesText()} companies`;
    let share = null;
    if (p?.total && (p.stage === "ai" || p.stage === "details")) {
      const done = Math.min(p.done, p.total);
      text = p.stage === "ai" ? `AI-scoring ${done} of ${p.total} roles against your resume` : `Reading role details: ${done} of ${p.total}`;
      share = done / p.total;
    }
    $("checkingText").textContent = text;
    $("checkingBar").hidden = share === null;
    if (share !== null) $("checkingBar").firstElementChild.style.width = `${Math.round(share * 100)}%`;
  }

  async function runCheck() {
    $("checkBtn").disabled = true;
    const firstCheck = !board;
    let polling = null;
    let asking = false;
    const poll = async () => {
      if (asking) return;
      asking = true;
      try {
        const r = await api("/api/check?progress=1");
        if (polling) showProgress(r.progress);
      } catch {
        // A missed update is fine; the next one comes in a moment.
      } finally {
        asking = false;
      }
    };
    // A quick check never flashes the cover; a slower one gets it after a quarter second.
    const cover = setTimeout(() => {
      $("checkingTitle").textContent = "Checking your list";
      showProgress(null);
      $("checkingNote").textContent = !aiReady() ? ""
        : firstCheck ? "Your first check AI-scores every role that passes your filters, so it takes about a minute. Later checks only score new roles."
          : "Only new roles get AI-scored, so this is usually quicker.";
      $("checking").hidden = false;
      $("app").inert = true;
      polling = setInterval(poll, PROGRESS_MS);
    }, 250);
    try {
      board = await api("/api/check", { method: "POST" });
      if (board.ai) ai = board.ai;
      // What you want may have changed just before this check, and with it the kinds of role and the top city.
      scoring = await api("/api/scoring").catch(() => scoring);
      track("check_run", {
        ranked: board.summary.scored, new_count: board.summary.newCount, scoring: board.summary.method,
        ai_scored: board.summary.aiScoredThisRun || 0, ai_paused: board.summary.aiPaused || "none"
      });
      renderBoard();
      $("board").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    } catch (err) {
      toast(err.message, true);
    } finally {
      clearTimeout(cover);
      clearInterval(polling);
      polling = null;
      $("checking").hidden = true;
      $("app").inert = false;
      updateGo();
    }
  }

  // ---------- The board ----------

  // Roles are tiered by AI fit, or by your score once a dial is on, as on the laptop app. A role without an AI fit yet waits in a group of its own, in
  // the order keyword ranking put it, with no number: keyword scores only decide which roles get AI-scored first.
  const TIERS = [
    { key: "strong", name: "Strong fit", range: "AI fit 75 and up" },
    { key: "possible", name: "Possible", range: "AI fit 50 to 74" },
    { key: "long", name: "Long shot", range: "under 50, and dealbreakers" },
    { key: "waiting", name: "Not AI-scored yet", range: "" }
  ];
  function tier(r) {
    if (r.method !== "ai") return "waiting";
    if (r.dealbreaker) return "long";
    const v = r.score ?? r.fit;
    return v >= 75 ? "strong" : v >= 50 ? "possible" : "long";
  }
  // Why the roles still waiting have no AI fit yet: "off", "site", "person", "busy", "time" or "next".
  function waitingWhy(s = board?.summary || {}) {
    if (!ai?.on) return "off";
    if (s.aiPaused === "site" || ai.paused === "site") return "site";
    if (s.aiPaused === "person" || ai.left <= 0) return "person";
    if (s.aiPaused === "busy") return "busy";
    return s.aiStopped ? "time" : "next";
  }
  const WAITING_RANGE = {
    off: "AI scoring is off for now", site: "AI fits after midnight New York time", person: "AI fits after midnight New York time",
    busy: "AI fits on your next check", time: "AI fits on your next check", next: "AI fits on your next check"
  };

  function roleCard(r) {
    const t = tier(r);
    const meta = el("p", { className: "meta" },
      r.isNew ? el("span", { className: "newtag", text: "NEW" }) : null,
      el("b", { text: r.company }),
      r.location ? el("span", { text: r.location }) : null,
      posted(r.ageDays) ? el("span", { text: posted(r.ageDays) }) : null);
    const people = (r.people || []).filter((p) => /^https:\/\//.test(p.url));
    const column = r.cohort === GRAD ? "grad" : "open";
    const links = el("p", { className: "rlinks" },
      r.url ? el("a", { href: r.url, target: "_blank", rel: "noopener noreferrer", text: "Open posting ↗", onclick: () => track("posting_opened", { column }) }) : null,
      people.length ? el("button", { type: "button", className: "reachbtn", text: "Reach out", "aria-haspopup": "dialog", onclick: () => openReachOut(r) }) : null,
      // The card keeps its first 5 links; the Reach out panel shows them all.
      people.slice(0, 5).map((p) => el("a", { href: p.url, target: "_blank", rel: "noopener noreferrer", text: p.label, onclick: () => track("people_link_opened", { link_type: linkType(p) }) })));
    const byAI = r.method === "ai";
    const tunedRole = byAI && r.parts?.length > 0;
    const shownScore = r.score ?? r.fit ?? 0;
    const fit = byAI
      ? el("div", { className: `fit ${t}`, "aria-label": tunedRole ? `Your score ${shownScore}, from an AI fit of ${r.fit}` : `AI fit ${r.fit ?? 0}` },
        el("b", { text: String(shownScore) }), el("small", { text: tunedRole ? "score" : "fit" }))
      : el("div", { className: "fit waiting", "aria-label": "Not AI-scored yet" }, el("small", { text: "waiting" }));
    const card = el("article", { className: "role" },
      fit,
      el("div", {},
        el("h3", { text: r.title }),
        meta,
        tunedRole ? el("p", { className: "math", text: mathLine(r) }) : null,
        r.dealbreaker ? el("p", { className: "bar", text: r.dealbreaker }) : null,
        byAI && r.why ? el("p", { className: "why", text: r.why }) : null,
        byAI && r.gap ? el("p", { className: "gap", text: `Gap: ${r.gap}` }) : null,
        links,
        // A role passed on leaves the open board at once; Undo in "Passed on" brings it back.
        decisionSlot(r.id, (decision) => { if (decision === "passed" && view === "open") dropCard(card); })));
    return card;
  }

  // ---------- Reach out ----------
  // One dialog for every role: the role again, every LinkedIn search for who to talk to (built by src/people.js when
  // the check ran; Rolehop never fetches or stores anyone's name or profile), and a short note to copy. The note is
  // made here from the person's own school and past companies, and is never saved or sent anywhere.
  const NOTE_LIMIT = 200;
  const REACH_GROUPS = [
    ["Shared background", ["alumni", "colleague", "mbas"]],
    ["The team and hiring", ["team", "recruiters"]],
    ["Your network", ["network"]]
  ];
  const NOTE_TO = { alumni: "Alumni", colleague: "A former colleague", team: "Someone on the team", recruiter: "A recruiter" };
  // "Deal Desk Analyst - Americas" reads better in a note as "Deal Desk Analyst".
  const shortTitle = (t = "") => (t.split(/\s+[-\u2013|]\s+|\s*\(/)[0] || t).trim().slice(0, 70);

  function linkHint(kind, label, company) {
    return {
      alumni: `People at ${company} who went to ${label.replace(/ alumni$/, "")}. A shared school is the easiest way in.`,
      colleague: `People at ${company} who also worked at ${label.replace(/^Ex-/, "")}.`,
      mbas: `People at ${company} with an MBA, who made the same move you are making.`,
      team: `People on the team this role sits in.`,
      recruiters: `The people who run hiring at ${company}. Best for questions about the process.`,
      network: `People at ${company} your connections know, who could introduce you.`
    }[kind] || "";
  }

  function draftNote(to, r, links) {
    const school = (setup?.picked?.school || "").trim();
    const past = (links.find((p) => kindOf(p) === "colleague")?.label || "").replace(/^Ex-/, "");
    const me = school ? `an MBA student at ${school}` : "an MBA student";
    const role = `the ${shortTitle(r.title)} role at ${r.company}`;
    if (to === "alumni") return `Hi, I'm ${me} and saw you went there too. I'm interested in ${role}. Would you be open to a 15-minute chat about your path there?`;
    if (to === "colleague") return `Hi, I'm ${me}, and I worked at ${past} too. I'm interested in ${role}. Would you be open to a 15-minute chat about your move there?`;
    if (to === "recruiter") return `Hi, I'm ${me} and plan to apply for ${role}. Could I ask you a couple of quick questions about the process?`;
    return `Hi, I'm ${me} and interested in ${role}. Would you be open to a 15-minute chat about the team and the work?`;
  }

  function openReachOut(r) {
    const dialog = $("reachOut");
    const links = (r.people || []).filter((p) => /^https:\/\//.test(p.url));
    const has = (k) => links.some((p) => kindOf(p) === k);
    const tos = Object.keys(NOTE_TO).filter((k) => (k === "alumni" ? has("alumni") : k === "colleague" ? has("colleague") : true));
    let to = tos[0];
    const note = el("textarea", { id: "reachNote", rows: "5", "aria-describedby": "reachCount" });
    const count = el("p", { className: "reach-count", id: "reachCount" });
    const copy = el("button", { type: "button", className: "btn solid", text: "Copy note" });
    const counted = () => {
      const n = note.value.length;
      count.className = `reach-count${n > NOTE_LIMIT ? " over" : ""}`;
      count.textContent = n > NOTE_LIMIT
        ? `${n} of ${NOTE_LIMIT}: too long for a connection note on a free LinkedIn account. Fine for a message.`
        : `${n} of ${NOTE_LIMIT}. LinkedIn allows ${NOTE_LIMIT} characters in a connection note on a free account.`;
      copy.textContent = "Copy note";
    };
    const chips = el("div", { className: "chips", role: "group", "aria-label": "Who the note is for" });
    const pickTo = (k) => {
      to = k;
      for (const b of chips.children) b.setAttribute("aria-pressed", String(b.dataset.to === k));
      note.value = draftNote(k, r, links);
      counted();
    };
    chips.append(...tos.map((k) => {
      const b = el("button", { type: "button", className: "chip", "aria-pressed": "false", text: NOTE_TO[k], onclick: () => pickTo(k) });
      b.dataset.to = k;
      return b;
    }));
    note.addEventListener("input", counted);
    copy.addEventListener("click", async () => {
      // The clipboard API can be refused (some browsers, embedded views); the older copy command often still works.
      let copied = false;
      try {
        await navigator.clipboard.writeText(note.value);
        copied = true;
      } catch {
        note.select();
        try { copied = document.execCommand("copy"); } catch { copied = false; }
      }
      copy.textContent = copied ? "Copied" : "Press Command+C or Ctrl+C";
      track("note_copied", { to });
    });

    const t = tier(r);
    const byAI = r.method === "ai";
    const missing = !has("alumni") || !has("colleague");
    // replaceChildren would print an empty group or a missing hint as "null", so those are taken out first.
    $("reachBody").replaceChildren(...[
      el("div", { className: "reach-role" },
        byAI ? el("div", { className: `fit ${t}`, "aria-label": `AI fit ${r.fit ?? 0}` }, el("b", { text: String(r.score ?? r.fit ?? 0) }), el("small", { text: r.parts?.length ? "score" : "fit" }))
          : el("div", { className: "fit waiting", "aria-label": "Not AI-scored yet" }, el("small", { text: "waiting" })),
        el("div", {},
          el("h3", { id: "reachTitle", text: r.title }),
          el("p", { className: "meta" }, el("b", { text: r.company }), r.location ? el("span", { text: r.location }) : null, posted(r.ageDays) ? el("span", { text: posted(r.ageDays) }) : null),
          byAI && r.why ? el("p", { className: "why", text: r.why }) : null,
          r.url ? el("p", { className: "rlinks" }, el("a", { href: r.url, target: "_blank", rel: "noopener noreferrer", text: "Open posting ↗" })) : null)),
      el("h4", { text: "Who to talk to" }),
      ...REACH_GROUPS.map(([title, kinds]) => {
        const group = links.filter((p) => kinds.includes(kindOf(p)));
        return group.length ? el("div", { className: "reach-group" },
          el("p", { className: "reach-sub", text: title }),
          el("ul", { className: "reach-links" }, group.map((p) => el("li", {},
            el("a", { href: p.url, target: "_blank", rel: "noopener noreferrer", text: `${p.label} ↗`, onclick: () => track("people_link_opened", { link_type: linkType(p) }) }),
            el("small", { text: linkHint(kindOf(p), p.label, r.company) }))))) : null;
      }),
      missing ? el("p", { className: "fine", text: "Add your school and past companies under What you want, then check again, for alumni and former colleague links." }) : null,
      el("p", { className: "fine", text: "Each link is a LinkedIn search that opens in your own signed-in LinkedIn. Rolehop never looks anyone up or keeps their names." }),
      el("h4", { text: "Draft a note" }),
      chips,
      note,
      count,
      el("div", { className: "reach-end" }, copy, el("span", { className: "fine", text: "Add their first name after Hi. The note stays on this page; Rolehop never saves or sends it." }))
    ].filter(Boolean));
    pickTo(to);
    if (!dialog.open) dialog.showModal();
    $("reachBody").scrollTop = 0;
    track("reach_out_opened");
  }

  // Takes a passed role off the board without redrawing it, so "Show all" and the scroll position stay. A tier
  // heading left with no roles under it goes too, and the column counts follow.
  function dropCard(card) {
    const list = card.parentElement;
    card.remove();
    for (const head of list.querySelectorAll("p.tier")) {
      if (!head.nextElementSibling?.matches("article.role")) head.remove();
    }
    if (!list.querySelector("article.role, .more")) list.append(el("p", { className: "note", text: "Nothing left here. Roles you passed on are under Passed on." }));
    columnCounts();
  }

  function columnCounts() {
    const shown = (board?.results || []).filter((r) => decisions.get(r.id)?.decision !== "passed");
    $("gradCount").textContent = String(shown.filter((r) => r.cohort === GRAD).length);
    $("openCount").textContent = String(shown.filter((r) => r.cohort !== GRAD).length);
    return shown;
  }

  function fillColumn(listId, roles, showAll = false) {
    const shown = showAll ? roles : roles.slice(0, SHOW_FIRST);
    const nodes = [];
    for (const t of TIERS) {
      const inTier = shown.filter((r) => tier(r) === t.key);
      if (!inTier.length) continue;
      const range = t.key === "waiting" ? WAITING_RANGE[waitingWhy()] : tuned() ? t.range.replace("AI fit", "Your score") : t.range;
      nodes.push(el("p", { className: `tier ${t.key}` }, el("i", { "aria-hidden": "true" }), el("b", { text: t.name }), el("span", { text: range })));
      nodes.push(...inTier.map(roleCard));
    }
    if (!roles.length) nodes.push(el("p", { className: "note", text: "Nothing here yet. Try more kinds of role, cities or sectors." }));
    if (!showAll && roles.length > SHOW_FIRST) {
      nodes.push(el("button", { type: "button", className: "btn more", text: `Show all ${roles.length}`, onclick: () => fillColumn(listId, roles, true) }));
    }
    $(listId).replaceChildren(...nodes);
  }

  const count = (n, label, extra = "") => el("div", { className: `count ${extra}` }, el("b", { text: Number(n || 0).toLocaleString("en-US") }), el("span", { text: label }));

  function renderBoard() {
    $("board").hidden = !board;
    if (!board) return;
    const s = board.summary;
    const results = board.results || [];
    $("counts").replaceChildren(
      count(s.companies, "Companies checked"),
      count(s.found, "Open roles found"),
      count(s.passedFilter, "Passed your filters"),
      count(s.aiScored, "AI-scored so far"),
      count(s.newCount, "New since last check", "new"));
    $("methodNote").textContent = methodNote(s);
    renderViews();
    renderTune();
    $("cols").hidden = view !== "open";
    $("tracker").hidden = view === "open";
    if (view !== "open") renderTracker();
    const shown = columnCounts().map(withScore).sort(byScore);
    const grad = shown.filter((r) => r.cohort === GRAD);
    const open = shown.filter((r) => r.cohort !== GRAD);
    // The columns follow what this person is recruiting for; a board saved before Dec 4 has no labels and keeps the old ones.
    const [first, second] = s.columns || [];
    if (first) { $("gradLabel").textContent = first.title; $("gradNote").textContent = first.note; }
    if (second) { $("openLabel").textContent = second.title; $("openNote").textContent = second.note; }
    fillColumn("gradList", grad);
    fillColumn("openList", open);
    const dropped = board.droppedByReason || [];
    const total = dropped.reduce((n, d) => n + d.count, 0);
    $("filteredTitle").textContent = `Filtered out (${total.toLocaleString("en-US")}), and why`;
    $("filteredList").replaceChildren(...dropped.map((d) => el("li", { text: `${d.count.toLocaleString("en-US")}: ${d.reason}` })));
  }

  // What made this board's fits, what this check cost, and what is still waiting.
  function methodNote(s) {
    const parts = [`Checked ${ago(s.runAt)}.`];
    const roles = (n) => `${n} role${n === 1 ? "" : "s"}`;
    if (s.aiScoredThisRun) {
      parts.push(`This check AI-scored ${roles(s.aiScoredThisRun)} for $${Number(s.costUsd || 0).toFixed(3)}.` +
        (ai?.on ? ` ${ai.left} of ${ai.limit} left today.` : ""));
    }
    if (s.aiScored) parts.push("Each fit comes from Claude Haiku 5.5 reading the posting against your resume and what you are looking for.");
    if (!ai?.on && !s.aiScored) {
      parts.push("AI scoring is off on this site for now, so roles are listed without a fit, in the order of the words they share with your resume.");
    } else if (s.aiWaiting) {
      const wait = `${roles(s.aiWaiting)} wait${s.aiWaiting === 1 ? "s" : ""} for an AI fit`;
      parts.push({
        off: `${wait} until AI scoring is back on.`,
        site: `${wait} until midnight New York time, because the site's AI budget for today is used up.`,
        person: `${wait} until midnight New York time, when your daily AI scores reset.`,
        busy: `${wait}: AI scoring was busy, so try again in a minute.`,
        time: `${wait}: this check ran out of time, so they get one on your next check.`,
        next: `${wait} on your next check.`
      }[waitingWhy(s)]);
    }
    if (s.aiFailed) parts.push(`${s.aiFailed} AI answer${s.aiFailed === 1 ? "" : "s"} could not be read; those roles are tried again next time.`);
    if (s.waiting) parts.push(`${roles(s.waiting)} more get looked at on your next checks.`);
    return parts.join(" ");
  }

  // ---------- Tune your ranking ----------

  // Your score is the AI fit plus the dials, at most 25 points either way (src/yourscore.js). The dials cost nothing:
  // moving one re-ranks the board here, and the dials are saved a moment after the last move. No check runs.
  const DIAL_KEYS = ["size", "topCity", "junior", "programs", "freshness"];
  const LEVEL = ["off", "a little", "a lot"];
  const dialCount = (w) => (!w ? 0 : Object.values(w.roles || {}).filter(Boolean).length + DIAL_KEYS.filter((k) => w[k]).length +
    ((w.dream || []).length ? 1 : 0) + ((w.avoid || []).length ? 1 : 0));
  const tuned = () => Boolean(scoreMath && scoring && dialCount(scoring.weights));
  const signed = (n) => (n > 0 ? `+${n}` : String(n));

  // A role with an AI fit gets its score and every point behind it; a role still waiting keeps its place at the end.
  function withScore(r) {
    if (r.method !== "ai" || !scoreMath || !scoring) return r;
    const y = scoreMath.yourScore(r, scoring.weights, scoring.context);
    return { ...r, score: y.score, parts: y.parts, capped: y.capped };
  }
  const byScore = (a, b) => (a.method === "ai" ? 0 : 1) - (b.method === "ai" ? 0 : 1) || (b.score ?? b.fit ?? -1) - (a.score ?? a.fit ?? -1);
  // "AI fit 70 · Dream company +10 = 80", saying so when the dials hit their cap or the sum passes 100 (or 0).
  const mathLine = (r) => {
    const adjust = Math.max(-25, Math.min(25, r.parts.reduce((sum, p) => sum + p.points, 0)));
    return `AI fit ${r.fit} · ${r.parts.map((p) => `${p.label} ${signed(p.points)}`).join(" · ")}` +
      `${r.capped ? " (dials capped at 25)" : ""} = ${r.score}${r.fit + adjust !== r.score ? " (scores run 0 to 100)" : ""}`;
  };

  // The panel is drawn once for each set of dials from the server, so a slider is never redrawn under the pointer.
  let drawnFor = null;
  function renderTune() {
    const panel = $("tune");
    panel.hidden = !board || !scoring || !scoreMath || view !== "open";
    if (panel.hidden) return;
    const n = dialCount(scoring.weights);
    $("tuneState").textContent = n ? `(${n} on)` : "(all off)";
    if (drawnFor === scoring) return;
    drawnFor = scoring;
    const w = scoring.weights;
    const c = scoring.context || {};
    const group = (text) => el("p", { className: "dial-group", text });
    const families = (c.families || []).filter((f) => f.chosen);
    // replaceChildren takes nodes only, so the list is flattened and its gaps dropped first.
    $("dials").replaceChildren(...[
      families.length ? group("Kinds of role") : null,
      families.map((f) => slider(`role:${f.key}`, f.label, "When the title names this kind of role.", w.roles?.[f.key] || 0)),
      group("Company and place"),
      slider("size", "Startups or large companies", "A guess from the job system each company uses.", w.size || 0, { min: -2, left: "Large companies", right: "Startups" }),
      c.topCity ? slider("topCity", `In ${c.topCity.label}`, "Your first city.", w.topCity || 0) : null,
      group("The role itself"),
      slider("programs", c.programs?.label || "2027 and new grad", "Roles in your first column.", w.programs || 0),
      slider("freshness", "Newly posted", "Posted this week, the last 3 days most.", w.freshness || 0),
      slider("junior", "Junior titles", "Junior, Entry level, Coordinator, Assistant, Representative, Associate Product Manager and level one titles (Analyst I) lose points.", w.junior || 0, { sign: -1, left: "Leave them", right: "Push down" }),
      group("Companies"),
      names("dream", "Dream companies", "Each one gains 10 points. Separate names with commas.", w.dream || []),
      names("avoid", "Companies to avoid", "Each one loses 15 points.", w.avoid || [])
    ].flat().filter(Boolean));
  }

  // One dial as a slider: left is less, right is more. Size runs from large companies on the left to startups.
  function slider(key, name, help, value, { min = 0, left = "Less", right = "More", sign = 1 } = {}) {
    const show = (v) => (v ? signed(sign * scoreMath.POINTS[Math.abs(v)]) : "Off");
    const spoken = (v) => (v ? `${v < 0 ? `${left}, ` : ""}${LEVEL[Math.abs(v)]}, ${show(v)} points` : "off");
    const out = el("output", { text: show(value) });
    const input = el("input", { type: "range", min, max: 2, step: 1, value, "aria-label": name, "aria-valuetext": spoken(value) });
    input.addEventListener("input", () => {
      const v = Number(input.value);
      out.textContent = show(v);
      input.setAttribute("aria-valuetext", spoken(v));
      setDial(key, v);
    });
    return el("div", { className: "dial" },
      el("div", {}, el("b", { text: name }), help ? el("small", { text: help }) : null),
      el("div", { className: "slider" }, input, el("div", { className: "scale", "aria-hidden": "true" }, el("span", { text: left }), el("span", { text: right }))),
      out);
  }

  function names(kind, name, help, list) {
    const input = el("input", { type: "text", value: list.join(", "), "aria-label": name, autocomplete: "off", maxlength: 1800, placeholder: "Names, separated by commas" });
    input.addEventListener("input", () => setDial(kind, input.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 30)));
    return el("div", { className: "dial names" }, el("div", {}, el("b", { text: name }), el("small", { text: help })), input);
  }

  let saveTimer = null;
  function setDial(key, v) {
    const w = scoring.weights;
    if (key.startsWith("role:")) {
      w.roles = { ...(w.roles || {}) };
      if (v) w.roles[key.slice(5)] = v; else delete w.roles[key.slice(5)];
    } else {
      w[key] = v;
    }
    renderBoard();
    $("tuneSaved").textContent = "";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDials, 1200);
  }

  async function saveDials(retried = false) {
    $("tuneSaved").textContent = "Saving...";
    try {
      await api("/api/scoring", { method: "POST", body: { weights: scoring.weights } });
      $("tuneSaved").textContent = "Saved.";
      track("dials_saved", { dials_on: dialCount(scoring.weights) });
    } catch (err) {
      // Saving What you want a moment ago counts too; try once more after the 2 second gap.
      if (err.status === 429 && !retried) { saveTimer = setTimeout(() => saveDials(true), 2500); return; }
      $("tuneSaved").textContent = `Not saved: ${err.message}`;
    }
  }

  function resetDials() {
    if (!scoring || !scoreMath) return;
    scoring = { ...scoring, weights: structuredClone(scoreMath.EMPTY_WEIGHTS) };
    renderBoard();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDials, 300);
  }

  // ---------- Decisions: Save, Applied, Not for me ----------

  const PASS_LABELS = { function: "Wrong function", senior: "Too senior", location: "Wrong location", company: "Not interested in the company", other: "Something else" };
  const VIEWS = [{ key: "open", label: "Open" }, { key: "saved", label: "Saved" }, { key: "applied", label: "Applied" }, { key: "passed", label: "Passed on" }];
  const DECIDED = { saved: "Saved", applied: "Applied", passed: "Passed on" };

  // The buttons under a role. Not for me first asks why; once decided, the role shows its tag, the day, and Undo.
  // onChange(decision) runs after each saved change, so the board or the list can update around it.
  function decisionSlot(id, onChange) {
    const slot = el("div", { className: "decide" });
    let asking = false;
    const send = async (decision, reason) => {
      for (const b of slot.querySelectorAll("button")) b.disabled = true;
      try {
        await setDecision(id, decision, reason);
        asking = false;
        paint();
        onChange?.(decision);
      } catch (err) {
        toast(err.message, true);
        paint();
      }
    };
    const button = (text, onclick, className) => el("button", { type: "button", className, text, onclick });
    function paint() {
      const d = decisions.get(id);
      if (asking) {
        slot.replaceChildren(el("span", { text: "Why not?" }),
          ...Object.entries(PASS_LABELS).map(([key, label]) => button(label, () => send("passed", key))),
          button("Cancel", () => { asking = false; paint(); }, "linkish"));
      } else if (!d) {
        slot.replaceChildren(button("Save", () => send("saved")), button("Applied", () => send("applied")),
          button("Not for me", () => { asking = true; paint(); }));
      } else {
        const tag = d.decision === "passed" ? `Passed on: ${PASS_LABELS[d.reason] || "Something else"}` : DECIDED[d.decision];
        // replaceChildren would print a null as the word "null", so the optional button is left out instead.
        slot.replaceChildren(...[el("span", { className: `dtag ${d.decision}`, text: tag }), el("span", { text: day(d.decidedAt) }),
          d.decision === "saved" ? button("Applied", () => send("applied")) : null,
          button("Undo", () => send("clear"), "linkish")].filter(Boolean));
      }
    }
    paint();
    return slot;
  }

  async function setDecision(id, decision, reason) {
    const r = await api("/api/decision", { method: "POST", body: { postingId: id, decision, reason } });
    if (decision === "clear") decisions.delete(id);
    else decisions.set(id, r.decision);
    if (decision === "saved") track("role_saved");
    if (decision === "applied") track("role_applied");
    if (decision === "passed") track("role_passed", { reason });
    renderViews();
  }

  function renderViews() {
    const n = { open: (board?.results || []).filter((r) => decisions.get(r.id)?.decision !== "passed").length };
    for (const k of Object.keys(DECIDED)) n[k] = [...decisions.values()].filter((d) => d.decision === k).length;
    $("views").replaceChildren(...VIEWS.map((v) => el("button", {
      type: "button", className: "chip", "aria-pressed": String(view === v.key), onclick: () => { view = v.key; renderBoard(); }
    }, v.label, el("small", { text: ` ${n[v.key]}` }))));
  }

  // Saved, Applied or Passed on: every role with that decision, newest first, from the snapshot kept when it was made,
  // so a role stays on the list after it leaves the board.
  function renderTracker() {
    const list = [...decisions.entries()].filter(([, d]) => d.decision === view)
      .sort((a, b) => Date.parse(b[1].decidedAt) - Date.parse(a[1].decidedAt));
    $("trackerTitle").textContent = `${DECIDED[view]} (${list.length})`;
    $("trackerNote").textContent = view === "passed"
      ? "Roles you passed on, and why. Undo puts a role back on your board."
      : "Your list stays until you delete your account, even after Start over. The spreadsheet has every role you saved, applied to or passed on.";
    $("trackerList").replaceChildren(...(list.length
      ? list.map(([id, d]) => trackerCard(id, d))
      : [el("li", { className: "note", text: view === "passed" ? "Nothing passed on yet." : `Nothing ${DECIDED[view].toLowerCase()} yet. Use the buttons under a role on your board.` })]));
  }

  function trackerCard(id, d) {
    const s = d.snapshot || {};
    const byAI = s.method === "ai" && typeof s.fit === "number";
    const t = !byAI ? "waiting" : s.dealbreaker ? "long" : s.fit >= 75 ? "strong" : s.fit >= 50 ? "possible" : "long";
    return el("li", { className: "role" },
      byAI ? el("div", { className: `fit ${t}`, "aria-label": `AI fit ${s.fit}` }, el("b", { text: String(s.fit) }), el("small", { text: "fit" }))
        : el("div", { className: "fit waiting", "aria-label": "No AI fit" }, el("small", { text: "no fit" })),
      el("div", {},
        el("h3", { text: s.title || "A role" }),
        el("p", { className: "meta" }, el("b", { text: s.company || "" }), s.location ? el("span", { text: s.location }) : null),
        s.url ? el("p", { className: "rlinks" }, el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer", text: "Open posting ↗" })) : null,
        decisionSlot(id, () => renderBoard())));
  }

  // The spreadsheet, made in this browser from this person's own decisions and sent nowhere. Job board text that
  // starts with = + - @ could be read as a formula by a spreadsheet, so those cells start with an apostrophe.
  function csvCell(v) {
    let text = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function downloadList() {
    const order = { applied: 0, saved: 1, passed: 2 };
    const rows = [["Status", "Decided on", "Company", "Role", "Location", "AI fit", "Why not", "Link"],
      ...[...decisions.values()]
        .sort((a, b) => order[a.decision] - order[b.decision] || Date.parse(b.decidedAt) - Date.parse(a.decidedAt))
        .map((d) => {
          const s = d.snapshot || {};
          return [DECIDED[d.decision], isoDay(d.decidedAt), s.company, s.title, s.location, s.method === "ai" ? s.fit : "",
            d.decision === "passed" ? PASS_LABELS[d.reason] || "" : "", s.url || ""];
        })];
    const csv = "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    // A blob: address made on this page, not text from a server, so it is set here rather than through el().
    const a = document.createElement("a");
    a.href = url;
    a.download = `rolehop-list-${isoDay(Date.now())}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    track("list_downloaded");
  }

  // ---------- Your data ----------

  async function startOver() {
    if (!window.confirm("Remove your resume and every score and check made from it? Your choices and your saved, applied and passed roles stay.")) return;
    try {
      await api("/api/resume", { method: "DELETE" });
      track("resume_removed");
      me = { ...me, hasResume: false, resumeFileName: null, resumeUploadedAt: null };
      board = null;
      renderResume();
      renderBoard();
      updateGo();
      toast("Removed. Upload a resume to start again.");
      window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function deleteAccount() {
    const typed = window.prompt('This deletes your account and all your data, at once and for good. Type "delete my account" to go ahead.');
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== "delete my account") return toast("Not deleted: the words did not match.", true);
    try {
      await api("/api/account", { method: "DELETE", body: { confirm: "delete my account" } });
      track("account_deleted");
      window.posthog?.reset?.();
      await client.auth.signOut();
      say("Your account and all its data are deleted.");
    } catch (err) {
      toast(err.message, true);
    }
  }

  // ---------- Start ----------

  async function start() {
    let config;
    try {
      const res = await fetch("/api/config");
      config = await res.json();
      if (!res.ok) throw new Error(config.error || `HTTP ${res.status}`);
    } catch (err) {
      $("unavailableText").textContent = err.message || "Sign-in is not switched on here yet.";
      return showCard("unavailable");
    }

    window.rolehopAnalytics?.start(config.analytics);

    // PKCE: the sign-in comes back as a one-time code that only this browser can turn into a session.
    client = window.supabase.createClient(config.supabaseUrl, config.publishableKey, {
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    // Fires once on load with the current session, then on every sign-in, refresh and sign-out. A refresh only
    // swaps the token. Work is deferred so it never runs inside Supabase's own callback.
    client.auth.onAuthStateChange((event, s) => {
      if (event === "TOKEN_REFRESHED") { session = s; return; }
      setTimeout(() => render(s), 0);
    });

    $("google").addEventListener("click", async () => {
      say("Opening Google...");
      track("sign_in_started", { method: "google" });
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/` } });
      if (error) say(`Google sign-in did not start: ${error.message}`, true);
    });

    $("emailForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = $("email").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("Enter a full email address.", true);
      $("emailBtn").disabled = true;
      say("Sending...");
      const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/` } });
      $("emailBtn").disabled = false;
      if (error) say(`The link could not be sent: ${error.message}`, true);
      else {
        track("sign_in_started", { method: "email" });
        say(`Check ${email} for a sign-in link, and open it in this browser.`);
      }
    });

    $("tuneReset").addEventListener("click", resetDials);
    // The Reach out panel closes with its Close button, Esc (the browser's own), or a click outside it.
    $("reachClose").addEventListener("click", () => $("reachOut").close());
    $("reachOut").addEventListener("click", (e) => { if (e.target === $("reachOut")) $("reachOut").close(); });
    $("signOut").addEventListener("click", async () => {
      await client.auth.signOut();
      say("Signed out.");
    });

    $("resumeFile").addEventListener("change", (e) => upload(e.target.files[0]));
    const drop = $("drop");
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); upload(e.dataTransfer.files[0]); });
    $("wantsForm").addEventListener("submit", saveWants);
    $("ownForm").addEventListener("submit", addCompany);
    $("wantsEdit").addEventListener("click", () => { editing = true; renderWants(); });
    $("chooseMyself").addEventListener("click", () => { editing = true; renderWants(); });
    $("chooseForMe").addEventListener("click", chooseForMe);
    $("chooseAgain").addEventListener("click", chooseForMe);
    $("chooseInstead").addEventListener("click", chooseForMe);
    $("removeResume").addEventListener("click", startOver);
    $("checkBtn").addEventListener("click", runCheck);
    $("startOver").addEventListener("click", startOver);
    $("downloadList").addEventListener("click", downloadList);
    $("deleteAccount").addEventListener("click", deleteAccount);
    // Send feedback opens the person's own email app. Only that it was opened, and from where, goes to PostHog.
    for (const a of document.querySelectorAll("a[data-feedback]")) a.addEventListener("click", () => track("feedback_opened", { from: a.dataset.feedback }));
  }

  start();
})();
