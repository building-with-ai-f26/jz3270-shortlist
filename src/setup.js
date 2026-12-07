// Setup turns a few plain choices (kinds of roles, cities, schools) into the preferences file the
// filter reads, so nobody has to edit JSON by hand. The first-run screen sends these choices.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOOKING_FOR } from "./resume.js";
import { hasRealKey } from "./env.js";
import { RECRUITING, DEFAULT_RECRUITING } from "./filter.js";

const CONFIG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "config");
const SAMPLE_PROFILE = path.join(CONFIG, "profile.example.md");
const EXAMPLE_PREFERENCES = path.join(CONFIG, "preferences.example.json");
const STARTER_FILE = path.join(CONFIG, "starter-watchlist.json");
const MAX_LOOKING_FOR = 2000;

// Every MBA search starts from these. They catch programs and roles built for people graduating in 2027,
// whatever the function.
const BASE_TITLES = ["MBA", "Associate", "Analyst", "New Grad", "Graduate", "University", "Early Career", "Campus", "2027"];
const BASE_SEARCHES = ["MBA", "2027", "new grad", "university", "rotational", "early career"];

// Each kind of role adds title words (a title needs at least one to pass the filter) and searches to run
// on Workday and SmartRecruiters boards. Each search is one more request per Workday company, so I keep them short.
// Signals are the narrower title phrases that mark a strong match when explore ranks roles; broad filter words
// like "Business", "Development" or "Program" are left out because they also fit sales and IT titles.
export const ROLE_FAMILIES = {
  strategy: { label: "Strategy and operations", titles: ["Strategy", "Strategist", "Operations", "Business", "Chief of Staff", "Deployment"], searches: ["strategy", "operations"], signals: ["Strategy", "Strategist", "Strategic", "Operations", "BizOps", "Chief of Staff"] },
  product: { label: "Product management", titles: ["Product Manager", "Product Management"], searches: ["product manager"], signals: ["Product Manager", "Product Management", "Product Lead"] },
  finance: { label: "Finance and corporate development", titles: ["Finance", "Corporate Development", "Corp Dev", "FP&A", "Investment"], searches: ["finance", "corporate development"], signals: ["Finance", "Financial", "Corporate Development", "Corp Dev", "FP&A", "Investment"] },
  // Added Dec 6 so the choices fit classmates beyond strategy and product. Signals stay narrow, since "Find roles
  // for me" counts them in a resume when AI is off: plain "Analytics", "Venture", "Impact" and "Insights" are left out
  // for that reason, since resumes use them for other things.
  banking: { label: "Banking and capital markets", titles: ["Investment Banking", "M&A", "Mergers", "Capital Markets", "Leveraged Finance", "Restructuring"], searches: ["investment banking"], signals: ["Investment Banking", "Investment Banker", "M&A", "Mergers", "Capital Markets", "Leveraged Finance"] },
  investing: { label: "Venture capital and investing", titles: ["Venture", "Private Equity", "Investor", "Investing", "Growth Equity"], searches: ["venture"], signals: ["Venture Capital", "Venture Partner", "Venture Associate", "Venture Investor", "Private Equity", "Growth Equity", "Investor Relations", "Investing"] },
  consulting: { label: "Consulting", titles: ["Consultant", "Consulting", "Advisory", "Transformation"], searches: ["consulting"], signals: ["Consultant", "Consulting", "Advisory", "Transformation"] },
  bizDev: { label: "Business development and partnerships", titles: ["Business Development", "Partnerships", "Partnership", "Alliances", "Partner Manager"], searches: ["business development"], signals: ["Business Development", "Strategic Partnerships", "Partnerships", "Alliances", "Partner Manager"] },
  goToMarket: { label: "Go-to-market and revenue strategy", titles: ["Go-to-Market", "Go to Market", "GTM", "Revenue Operations", "RevOps", "Sales Strategy", "Sales Operations", "Commercial Strategy", "Monetization"], searches: ["go-to-market"], signals: ["Go-to-Market", "Go to Market", "GTM", "Revenue Operations", "RevOps", "Sales Strategy", "Commercial Strategy", "Monetization"] },
  marketing: { label: "Marketing", titles: ["Marketing", "Brand", "Growth"], searches: ["marketing"], signals: ["Marketing", "Brand Manager", "Growth Marketing"] },
  analytics: { label: "Analytics and insights", titles: ["Analytics", "Insights", "Business Intelligence", "Pricing", "Data Strategy"], searches: ["analytics"], signals: ["Business Analytics", "Analytics Manager", "Analytics Lead", "Product Analytics", "Marketing Analytics", "Business Intelligence", "Consumer Insights", "Pricing Strategy", "Data Strategy"] },
  generalManagement: { label: "General management", titles: ["General Manager", "General Management", "Business Lead", "Founder", "Entrepreneur in Residence", "Launch"], searches: ["general manager"], signals: ["General Manager", "General Management", "Business Lead", "Founder's Associate", "Entrepreneur in Residence", "Launch Manager"] },
  supplyChain: { label: "Supply chain", titles: ["Supply Chain", "Sourcing", "Procurement", "Logistics"], searches: ["supply chain"], signals: ["Supply Chain", "Sourcing", "Procurement", "Logistics", "Fulfillment"] },
  realEstate: { label: "Real estate", titles: ["Real Estate", "Acquisitions", "Development"], searches: ["real estate"], signals: ["Real Estate", "Acquisitions", "Development Manager", "Asset Management", "Site Selection"] },
  sustainability: { label: "Sustainability and impact", titles: ["Sustainability", "ESG", "Climate", "Social Impact", "Impact Investing", "Decarbonization", "Energy Transition"], searches: ["sustainability"], signals: ["Sustainability", "ESG", "Climate", "Social Impact", "Impact Investing", "Decarbonization", "Energy Transition"] },
  people: { label: "People and HR strategy", titles: ["People Operations", "People Strategy", "People Partner", "HR Business Partner", "HRBP", "Human Resources", "Talent Management", "Organizational Development"], searches: ["people operations"], signals: ["People Operations", "People Strategy", "People Partner", "HR Business Partner", "HRBP", "Talent Management", "Organizational Development"] },
  programs: { label: "Rotational and leadership programs", titles: ["Rotational", "Leadership", "Program"], searches: ["leadership program"], signals: ["Rotational", "Rotation", "Leadership Development", "Leadership Program"] }
};

// Each city lists the place names job boards use for it. A posting passes if its location has any of them.
// State codes are left out on purpose ("WA", "MA"), except NY and NJ, which boards use on their own.
// How recent a role must be to reach the board. Older ones show under Filtered out with their reason.
export const AGE_CHOICES = [7, 14, 30];

export const CITIES = {
  newYork: { label: "New York", locations: ["New York", "NY", "New Jersey", "NJ", "Brooklyn", "Jersey City", "Stamford"] },
  bayArea: { label: "San Francisco Bay Area", locations: ["San Francisco", "Bay Area", "Palo Alto", "Mountain View", "Menlo Park", "Redwood City", "Santa Clara", "San Jose", "Sunnyvale", "Oakland"] },
  losAngeles: { label: "Los Angeles", locations: ["Los Angeles", "Santa Monica", "Culver City", "El Segundo", "Hawthorne", "Long Beach", "Irvine", "Costa Mesa"] },
  boston: { label: "Boston", locations: ["Boston", "Cambridge, MA", "Somerville"] },
  chicago: { label: "Chicago", locations: ["Chicago"] },
  seattle: { label: "Seattle", locations: ["Seattle", "Bellevue", "Redmond"] },
  dc: { label: "Washington, DC", locations: ["Washington, DC", "Washington DC", "Arlington, VA", "McLean", "Reston"] },
  austin: { label: "Austin", locations: ["Austin"] },
  dallas: { label: "Dallas", locations: ["Dallas", "Fort Worth", "Plano", "Irving"] },
  atlanta: { label: "Atlanta", locations: ["Atlanta"] },
  denver: { label: "Denver", locations: ["Denver", "Boulder"] },
  miami: { label: "Miami", locations: ["Miami"] },
  remote: { label: "Remote", locations: ["Remote"] }
};

// Sectors of the starter company list. Each heading in config/companies.example.txt is one of these labels,
// and `npm run build-starter` turns the list into config/starter-watchlist.json, tagged by sector.
export const STARTER_SECTORS = {
  ai: "AI and software",
  hardtech: "Aerospace, defense and hard tech",
  climate: "Energy and climate",
  supplyChain: "Supply chain and logistics",
  fintech: "Fintech and financial services",
  banking: "Banking and investing",
  consulting: "Consulting",
  consumer: "Consumer and marketplaces",
  consumerGoods: "Consumer goods and retail",
  media: "Media, sports and entertainment",
  health: "Health",
  realEstate: "Real estate and proptech"
};

// Settings setup does not ask about. A user's own values for these are kept.
const DEFAULTS = {
  tracks: ["Full-time", "Program"],
  titleExclude: [
    "Senior Staff", "Staff ", "Principal", "Director", "Head of", "Vice President", "VP,", "Lead ", "Senior Manager", "Engineer",
    "Software", "Recruiter", "Counsel", "Technician"
  ],
  maxAgeDays: 14,
  maxToScore: 40,
  workdayMaxPerSearch: 40
};

const unique = (list) => [...new Set(list)];

// Companies the person worked at, for "Ex-Microsoft" Reach out links (src/people.js): at most 3, each a short name.
export const PAST_COMPANIES_MAX = 3;
export function cleanPastCompanies(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .map((c) => String(c).replace(/\s+/g, " ").trim().slice(0, 60))
    .filter((c) => c && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()))
    .slice(0, PAST_COMPANIES_MAX);
}

function pick(keys, table, what) {
  const list = Array.isArray(keys) ? keys : [];
  // Object.hasOwn, not "in": "toString" or "constructor" are not choices.
  const unknown = list.filter((k) => typeof k !== "string" || !Object.hasOwn(table, k));
  if (unknown.length) throw new Error(`Unknown ${what}: ${unknown.join(", ")}`);
  return unique(list);
}

// answers = { roles: ["strategy", ...], cities: ["newYork", ...], schools: ["NYU Stern", ...] }
// No cities means no location filter. No roles means only the 2027 and MBA title words.
// Setup owns titleInclude, locations, workdaySearch, networkSchools, scoring and (when sent) maxAgeDays and
// pastCompanies; everything else in `existing` is kept.
export function buildPreferences(answers = {}, existing = {}) {
  const roles = pick(answers.roles, ROLE_FAMILIES, "role type");
  const cities = pick(answers.cities, CITIES, "city");
  // "ai" scores with a model through OpenRouter (needs a key); "keywords" is free and needs nothing.
  const scoring = answers.scoring === undefined ? (existing.scoring || "ai") : answers.scoring;
  if (answers.maxAgeDays !== undefined && !AGE_CHOICES.includes(Number(answers.maxAgeDays))) throw new Error(`Pick ${AGE_CHOICES.join(", ")} days`);
  const age = answers.maxAgeDays === undefined ? {} : { maxAgeDays: Number(answers.maxAgeDays) };
  const past = answers.pastCompanies === undefined ? {} : { pastCompanies: cleanPastCompanies(answers.pastCompanies) };
  if (!["ai", "keywords"].includes(scoring)) throw new Error(`Unknown scoring: ${scoring}`);
  const schools = unique((Array.isArray(answers.schools) ? answers.schools : [])
    .map((s) => String(s).trim().slice(0, 80))
    .filter(Boolean));
  // What they are recruiting for (src/filter.js RECRUITING). Only the hosted setup asks; when it is not sent, a
  // saved choice is kept, and without one the person's own tracks are kept too.
  const recruitingKey = answers.recruiting === undefined ? existing.setup?.recruiting : answers.recruiting;
  if (recruitingKey !== undefined && !Object.hasOwn(RECRUITING, recruitingKey)) throw new Error(`Unknown recruiting choice: ${recruitingKey}`);
  const recruiting = recruitingKey === undefined ? null : RECRUITING[recruitingKey];
  const year = String(recruiting?.year || RECRUITING[DEFAULT_RECRUITING].year);
  const forYear = (list) => list.map((w) => (w === "2027" ? year : w));

  return {
    ...DEFAULTS,
    ...existing,
    titleInclude: unique([...forYear(BASE_TITLES), ...roles.flatMap((r) => ROLE_FAMILIES[r].titles)]),
    locations: unique(cities.flatMap((c) => CITIES[c].locations)),
    workdaySearch: unique([...forYear(BASE_SEARCHES), ...roles.flatMap((r) => ROLE_FAMILIES[r].searches)]),
    networkSchools: schools,
    scoring,
    ...age,
    ...past,
    ...(recruiting ? { tracks: recruiting.tracks } : {}),
    // The choices themselves, so the setup screen can show them again later.
    setup: { roles, cities, ...(recruiting ? { recruiting: recruitingKey } : {}) }
  };
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}

// Preferences written before setup existed have no `setup` record, so I work out which choices
// they already match: a role counts if one of its searches is there or all of its title words are,
// and a city counts if its main name is listed.
// Title phrases explore ranks by: the MBA basics plus the signals of every chosen kind of role.
const BASE_SIGNALS = ["MBA", "2027", "New Grad", "Early Career", "Associate Program"];
export function rankSignals(prefs = {}) {
  const roles = prefs.setup?.roles || inferChoices(prefs).roles;
  return [...new Set([...BASE_SIGNALS, ...roles.flatMap((r) => ROLE_FAMILIES[r]?.signals || [])])];
}

function inferChoices(prefs) {
  const searches = new Set((prefs.workdaySearch || []).map((s) => s.toLowerCase()));
  const titles = new Set((prefs.titleInclude || []).map((s) => s.toLowerCase()));
  const locations = new Set(prefs.locations || []);
  const matches = (r) => r.searches.some((s) => searches.has(s)) || r.titles.every((t) => titles.has(t.toLowerCase()));
  return {
    roles: Object.keys(ROLE_FAMILIES).filter((k) => matches(ROLE_FAMILIES[k])),
    cities: Object.keys(CITIES).filter((k) => locations.has(CITIES[k].locations[0]))
  };
}

export function lookingForText(profile = "") {
  const m = profile.match(LOOKING_FOR);
  return m ? profile.slice(m.index + m[0].length).trim() : "";
}

// Replaces the "What I'm looking for" section and leaves the resume above it alone.
export function withLookingFor(profile = "", text) {
  const m = profile.match(LOOKING_FOR);
  const top = (m ? profile.slice(0, m.index) : profile).trimEnd();
  return `${top || "# Profile"}\n\n## What I'm looking for\n\n${text.trim()}\n`;
}

// Everything above "What I'm looking for", which is the resume.
function resumePart(profile = "") {
  const m = profile.match(LOOKING_FOR);
  return (m ? profile.slice(0, m.index) : profile).trim();
}

// The starter companies, built from config/companies.example.txt by `npm run build-starter`.
export function readStarter() {
  return readJson(STARTER_FILE, { companies: [] }).companies;
}

const boardKey = (w) => `${w.ats}:${w.board}`.toLowerCase();

// Before setup saved any sectors, a sector counts as chosen if at least half its starter companies are on the watchlist.
function inferSectors(watchlist, starter) {
  const have = new Set(watchlist.map(boardKey));
  return Object.keys(STARTER_SECTORS).filter((k) => {
    const list = starter.filter((c) => c.sector === k);
    return list.length > 0 && list.filter((c) => have.has(boardKey(c))).length * 2 >= list.length;
  });
}

// Chosen sectors add their starter companies. Unchosen sectors remove only their starter companies,
// so a company the user added themselves is never taken off the watchlist.
export function applySectors(watchlist, sectors, starter) {
  const chosen = new Set(sectors);
  const unchosen = new Set(starter.filter((c) => !chosen.has(c.sector)).map(boardKey));
  const kept = watchlist.filter((w) => !unchosen.has(boardKey(w)));
  const have = new Set(kept.map(boardKey));
  const added = starter
    .filter((c) => chosen.has(c.sector) && !have.has(boardKey(c)))
    .map(({ company, ats, board, url }) => (url ? { company, ats, board, url } : { company, ats, board }));
  return [...kept, ...added];
}

// What the setup screen shows: the choices on offer and what this user picked.
// A fresh install still has the fictional sample profile. sampleResume tells the screen to ask for a
// real resume, and the sample's own "What I'm looking for" is left out of the form.
export function readSetup(dataDir, starter = readStarter()) {
  const prefs = readJson(path.join(dataDir, "preferences.json"), {});
  const watchlist = readJson(path.join(dataDir, "watchlist.json"), []);
  const profile = fs.existsSync(path.join(dataDir, "profile.md")) ? fs.readFileSync(path.join(dataDir, "profile.md"), "utf8") : "";
  const sample = fs.readFileSync(SAMPLE_PROFILE, "utf8");
  const sampleResume = !resumePart(profile) || resumePart(profile) === resumePart(sample);
  const lookingFor = lookingForText(profile);
  // On a fresh install the preferences and watchlist are the starter examples, which are not this user's choice.
  // That stays true after a resume upload, since the start page asks for the resume before anything is saved.
  const examplePrefs = JSON.stringify(prefs) === JSON.stringify(readJson(EXAMPLE_PREFERENCES, null));
  const fresh = !prefs.setup && (sampleResume || examplePrefs);
  const chosen = prefs.setup || (fresh ? { roles: [], cities: [] } : inferChoices(prefs));
  return {
    roles: chosen.roles,
    cities: chosen.cities,
    sectors: chosen.sectors || (fresh ? [] : inferSectors(watchlist, starter)),
    schools: fresh ? [] : (prefs.networkSchools || []),
    lookingFor: lookingFor === lookingForText(sample) ? "" : lookingFor,
    sampleResume,
    watchlistCount: watchlist.length,
    // Whether a key is saved, never the key itself.
    scoring: prefs.scoring || "ai",
    // A fresh install starts at 14 days; anyone else sees their own setting, even one not offered here.
    maxAgeDays: fresh ? 14 : (prefs.maxAgeDays ?? 14),
    ageChoices: AGE_CHOICES,
    hasKey: hasRealKey(),
    options: {
      roles: Object.entries(ROLE_FAMILIES).map(([key, r]) => ({ key, label: r.label })),
      cities: Object.entries(CITIES).map(([key, c]) => ({ key, label: c.label })),
      sectors: Object.entries(STARTER_SECTORS).map(([key, label]) => ({ key, label, count: starter.filter((c) => c.sector === key).length }))
    }
  };
}

// Saves the setup form. The profile is only rewritten if "What I'm looking for" actually changed,
// because any change to the profile means every saved score is redone (and paid for) on the next check.
// The watchlist only changes when the form sends sectors.
export function saveSetup(input = {}, dataDir, starter = readStarter()) {
  const prefsPath = path.join(dataDir, "preferences.json");
  const existing = readJson(prefsPath, {});
  const prefs = buildPreferences(input, existing);
  const sectors = input.sectors === undefined ? null : pick(input.sectors, STARTER_SECTORS, "sector");
  const savedSectors = sectors || existing.setup?.sectors;
  if (savedSectors) prefs.setup.sectors = savedSectors;

  const lookingFor = typeof input.lookingFor === "string" ? input.lookingFor.trim() : "";
  if (lookingFor.length > MAX_LOOKING_FOR) throw new Error(`Keep "What I'm looking for" under ${MAX_LOOKING_FOR} characters.`);

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(prefsPath, JSON.stringify(prefs, null, 2) + "\n");

  if (sectors) {
    const watchlistPath = path.join(dataDir, "watchlist.json");
    const watchlist = applySectors(readJson(watchlistPath, []), sectors, starter);
    fs.writeFileSync(watchlistPath, JSON.stringify(watchlist, null, 2) + "\n");
  }

  const profilePath = path.join(dataDir, "profile.md");
  const profile = fs.existsSync(profilePath) ? fs.readFileSync(profilePath, "utf8") : "";
  if (lookingFor && lookingFor !== lookingForText(profile)) fs.writeFileSync(profilePath, withLookingFor(profile, lookingFor));

  return readSetup(dataDir, starter);
}

// ---------- Your scoring ----------
// The dials that turn the AI fit into "your score" (src/yourscore.js does the math). They are saved in
// preferences.json as `weights` and change nothing about what is fetched, filtered or paid for.

// What the score math needs from setup: every kind of role with its title phrases, and the first chosen city.
export function scoringContext(prefs = {}) {
  const chosen = prefs.setup || inferChoices(prefs);
  const city = CITIES[(chosen.cities || [])[0]];
  return {
    families: Object.entries(ROLE_FAMILIES).map(([key, f]) => ({ key, label: f.label, signals: f.signals, chosen: (chosen.roles || []).includes(key) })),
    topCity: city ? { label: city.label, words: city.locations } : null
  };
}

const level = (v, min, max, name) => {
  const n = Number(v ?? 0);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  return n;
};
const names = (list, name) => {
  if (list !== undefined && !Array.isArray(list)) throw new Error(`${name} must be a list.`);
  const out = [...new Set((list || []).map((s) => String(s).trim().slice(0, 60)).filter(Boolean))];
  if (out.length > 30) throw new Error(`Keep ${name} to 30 companies.`);
  return out;
};

// Checks every dial: 0 (ignore), 1 (a little) or 2 (a lot); size runs from -2 (large companies) to 2 (startups).
export function cleanWeights(input = {}) {
  const roles = {};
  for (const [k, v] of Object.entries(input.roles || {})) {
    if (!(k in ROLE_FAMILIES)) throw new Error(`Unknown role type: ${k}`);
    const n = level(v, 0, 2, ROLE_FAMILIES[k].label);
    if (n) roles[k] = n;
  }
  return {
    roles,
    size: level(input.size, -2, 2, "Company size"),
    topCity: level(input.topCity, 0, 2, "Top city"),
    junior: level(input.junior, 0, 2, "Junior titles"),
    programs: level(input.programs, 0, 2, "Programs"),
    freshness: level(input.freshness, 0, 2, "Freshness"),
    dream: names(input.dream, "dream companies"),
    avoid: names(input.avoid, "companies to avoid")
  };
}

export function readScoring(dataDir) {
  const prefs = readJson(path.join(dataDir, "preferences.json"), {});
  const profile = fs.existsSync(path.join(dataDir, "profile.md")) ? fs.readFileSync(path.join(dataDir, "profile.md"), "utf8") : "";
  return { weights: cleanWeights(prefs.weights || {}), lookingFor: lookingForText(profile), context: scoringContext(prefs) };
}

// Saves the dials. "What I'm looking for" is rewritten only if it changed, since that means every role is
// scored again on the next check.
export function saveScoring(input = {}, dataDir) {
  const prefsPath = path.join(dataDir, "preferences.json");
  const prefs = readJson(prefsPath, {});
  prefs.weights = cleanWeights(input.weights || {});
  const lookingFor = typeof input.lookingFor === "string" ? input.lookingFor.trim() : "";
  if (lookingFor.length > MAX_LOOKING_FOR) throw new Error(`Keep "What I'm looking for" under ${MAX_LOOKING_FOR} characters.`);
  fs.writeFileSync(prefsPath, JSON.stringify(prefs, null, 2) + "\n");
  const profilePath = path.join(dataDir, "profile.md");
  const profile = fs.existsSync(profilePath) ? fs.readFileSync(profilePath, "utf8") : "";
  const changed = Boolean(lookingFor) && lookingFor !== lookingForText(profile);
  if (changed) fs.writeFileSync(profilePath, withLookingFor(profile, lookingFor));
  return { ...readScoring(dataDir), lookingForChanged: changed };
}
