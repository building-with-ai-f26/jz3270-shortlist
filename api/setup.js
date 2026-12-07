// GET /api/setup: the choices on offer (kinds of role, cities, how recent, sectors of companies) and this
// person's picks. POST /api/setup: save their picks. The same choices as the laptop app's setup (src/setup.js),
// turned into the same preferences the filter reads. Read as the person (row level security); saved by the server
// only after every choice is checked, so the saved preferences are always ones this route built.
//
// { everyCompany: true } searches every company: every starter company plus the open directory's (about 10,000),
// read by title in each check (src/cloud/check.js), so every sector is saved with it.
//
// POST /api/setup with { auto: true } is "Find roles for me": the server reads the resume, picks the kinds of role
// and cities (src/cloud/picks.js: one AI question, or free word matching), and saves them with every sector and
// AUTO_AGE_DAYS, keeping the school, the past companies and "What I'm looking for". The reason for the picks goes back to the page but
// is not saved, since it is drawn from the resume, which is stored only encrypted.
import { asUser, asServer, ok } from "../src/cloud/supabase.js";
import { ROLE_FAMILIES, CITIES, AGE_CHOICES, STARTER_SECTORS, buildPreferences } from "../src/setup.js";
import { hostedStarter } from "../src/cloud/postings.js";
import { everyCompanyCount } from "../src/cloud/directory.js";
import { checkPrefs } from "../src/cloud/check.js";
import { RECRUITING, DEFAULT_RECRUITING } from "../src/filter.js";
import { decryptResume, encryptionKey } from "../src/cloud/crypto.js";
import { choosePicks, guessRecruiting } from "../src/cloud/picks.js";
import { aiStatus } from "../src/cloud/allowance.js";
import { handle, json, requireUser, readJsonBody, HttpError } from "../src/cloud/http.js";

const q = encodeURIComponent;
const MAX_LOOKING_FOR = 2000;
// "Microsoft, Deloitte": one line, split on commas; src/setup.js keeps at most 3 names.
const MAX_PAST_COMPANIES = 200;
// A per-person rate limit on saving, from the time of the last save.
const SAVE_GAP_MS = 2000;
export const AUTO_AGE_DAYS = 14;

function choices() {
  const starter = hostedStarter();
  return {
    roles: Object.entries(ROLE_FAMILIES).map(([key, r]) => ({ key, label: r.label })),
    cities: Object.entries(CITIES).map(([key, c]) => ({ key, label: c.label })),
    ages: AGE_CHOICES,
    recruiting: Object.entries(RECRUITING).map(([key, r]) => ({ key, label: r.label })),
    sectors: Object.entries(STARTER_SECTORS).map(([key, label]) => ({ key, label, companies: starter.filter((c) => c.sector === key).length })),
    everyCompanies: everyCompanyCount()
  };
}

async function current(user) {
  const [prefsRes, profileRes] = await Promise.all([
    asUser(user, `/rest/v1/preferences?select=prefs,updated_at&user_id=eq.${q(user.id)}`),
    asUser(user, `/rest/v1/profiles?select=looking_for&user_id=eq.${q(user.id)}`)
  ]);
  await ok(prefsRes, "Reading your choices");
  await ok(profileRes, "Reading your profile");
  const row = (await prefsRes.json())[0];
  return { prefs: row?.prefs || null, updatedAt: row?.updated_at || null, lookingFor: (await profileRes.json())[0]?.looking_for || "" };
}

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  const { prefs, lookingFor } = await current(user);
  return json({
    choices: choices(),
    picked: prefs?.setup ? {
      recruiting: prefs.setup.recruiting || DEFAULT_RECRUITING,
      roles: prefs.setup.roles || [],
      cities: prefs.setup.cities || [],
      sectors: prefs.setup.sectors || [],
      everyCompany: Boolean(prefs.setup.everyCompany),
      maxAgeDays: prefs.maxAgeDays || 14,
      school: (prefs.networkSchools || [])[0] || "",
      pastCompanies: prefs.pastCompanies || [],
      lookingFor,
      auto: prefs.setup.auto || null
    } : null
  });
});

// Saved settings this screen does not ask about are kept, unless they fail the check's own rules; then saving
// starts clean, so damaged choices are repaired by saving again.
function keptSettings(saved) {
  try { return checkPrefs(saved || {}); } catch { return {}; }
}
const tooSoon = (updatedAt) => updatedAt && Date.now() - Date.parse(updatedAt) < SAVE_GAP_MS;

function savePrefs(user, prefs) {
  return asServer("/rest/v1/preferences?on_conflict=user_id", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { user_id: user.id, prefs }
  }).then((res) => ok(res, "Saving your choices"));
}

// "Find roles for me".
async function chooseForMe(user) {
  const { prefs: saved, updatedAt, lookingFor } = await current(user);
  if (tooSoon(updatedAt)) throw new HttpError("Saving too fast. Wait a moment and try again.", 429);
  const existing = keptSettings(saved);
  const res = await ok(await asUser(user, `/rest/v1/profiles?select=resume_ciphertext&user_id=eq.${q(user.id)}`), "Reading your resume");
  const stored = (await res.json())[0]?.resume_ciphertext;
  if (!stored) throw new HttpError("Upload your resume first.");
  const resume = decryptResume(stored, user.id, encryptionKey());

  const picks = await choosePicks(user, { resume, lookingFor });
  const sectors = Object.keys(STARTER_SECTORS);
  // A saved choice of what they are recruiting for is kept; the first time, the resume decides it, for free.
  const recruiting = existing.setup?.recruiting || guessRecruiting(resume);
  const prefs = buildPreferences({
    recruiting, roles: picks.roles, cities: picks.cities, maxAgeDays: AUTO_AGE_DAYS, schools: existing.networkSchools || [], scoring: "keywords"
  }, existing);
  // A saved choice of every company is kept too.
  const everyCompany = Boolean(existing.setup?.everyCompany);
  prefs.setup = { ...prefs.setup, sectors, auto: picks.by, ...(everyCompany ? { everyCompany } : {}) };
  await savePrefs(user, prefs);

  return {
    saved: true,
    companies: everyCompany ? everyCompanyCount() : hostedStarter().length,
    picked: { recruiting, roles: picks.roles, cities: picks.cities, sectors, everyCompany, maxAgeDays: AUTO_AGE_DAYS, school: (prefs.networkSchools || [])[0] || "", pastCompanies: prefs.pastCompanies || [], lookingFor, auto: picks.by },
    chosen: { by: picks.by, why: picks.why, paused: picks.paused, costUsd: Number(picks.costUsd.toFixed(6)) },
    ai: await aiStatus(user).catch(() => null)
  };
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJsonBody(request);
  if (body.auto === true) return json(await chooseForMe(user));
  if (body.everyCompany !== undefined && typeof body.everyCompany !== "boolean") throw new HttpError("Every company is a yes or a no.");
  const everyCompany = body.everyCompany === true;
  const sectors = everyCompany ? Object.keys(STARTER_SECTORS) : [...new Set(Array.isArray(body.sectors) ? body.sectors : [])];
  const unknown = sectors.filter((s) => !Object.hasOwn(STARTER_SECTORS, s));
  if (unknown.length) throw new HttpError(`Unknown sector: ${unknown.join(", ")}`);
  if (!sectors.length) throw new HttpError("Pick at least one sector of companies.");
  const lookingFor = String(body.lookingFor || "").trim();
  if (lookingFor.length > MAX_LOOKING_FOR) throw new HttpError(`Keep "What I'm looking for" under ${MAX_LOOKING_FOR} characters.`);
  if (body.pastCompanies !== undefined && typeof body.pastCompanies !== "string") throw new HttpError("Past companies are one line of names, split by commas.");
  if ((body.pastCompanies || "").length > MAX_PAST_COMPANIES) throw new HttpError(`Keep past companies under ${MAX_PAST_COMPANIES} characters.`);

  const { prefs: saved, updatedAt, lookingFor: savedLookingFor } = await current(user);
  const existing = keptSettings(saved);
  if (tooSoon(updatedAt)) throw new HttpError("Saving too fast. Wait a moment and try again.", 429);

  let prefs;
  try {
    prefs = buildPreferences({
      recruiting: body.recruiting,
      roles: body.roles || [],
      cities: body.cities || [],
      maxAgeDays: body.maxAgeDays ?? 14,
      schools: body.school ? [String(body.school)] : [],
      // Not sent (an older page) keeps the saved list; sent empty clears it.
      ...(body.pastCompanies === undefined ? {} : { pastCompanies: body.pastCompanies.split(",") }),
      scoring: "keywords"
    }, existing);
  } catch (err) {
    throw new HttpError(err.message);
  }
  prefs.setup = { ...prefs.setup, sectors, ...(everyCompany ? { everyCompany } : {}) };
  await savePrefs(user, prefs);
  if (lookingFor !== savedLookingFor) {
    await ok(await asServer("/rest/v1/profiles?on_conflict=user_id", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { user_id: user.id, looking_for: lookingFor }
    }), "Saving what you are looking for");
  }
  const companies = everyCompany ? everyCompanyCount() : hostedStarter().filter((c) => sectors.includes(c.sector)).length;
  return json({ saved: true, companies });
});
