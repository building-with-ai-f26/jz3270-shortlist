// The filter is the free, rule-based first pass. It runs before any AI call, so every posting
// it drops is a posting I don't pay to score. Every drop keeps its reason, so the user can see
// what was cut and catch a rule that is too strict.

const TRACK_RULES = [
  { track: "Pre-doc", pattern: /pre-?doc|predoctoral|pre-doctoral|research (assistant|associate|professional)/i },
  // Plurals count ("Internships", "Fellows", "Co-ops"); words that only start the same way ("International",
  // "Internal", "Cooperative") do not.
  { track: "Fellowship", pattern: /\bfellow(ship)?s?\b/i },
  // "Summer 2027 Student Associate" (the NFL) and "Summer 2027 MBA Associate" are internships too.
  { track: "Internship", pattern: /\bintern(ship)?s?\b|summer (associate|analyst)|\bsummer 20\d\d\b|\bstudent (associate|analyst|worker|assistant)s?\b|\bco-ops?\b/i },
  { track: "Program", pattern: /rotation(al)?|leadership (development )?program|early career|new grad|\bmba\b.*program|program.*\bmba\b|associate program/i }
];

// The title decides the track first, because a description can mention "interns" for a full-time role.
export function classifyTrack(title, text = "") {
  for (const rule of TRACK_RULES) {
    if (rule.pattern.test(title)) return rule.track;
  }
  const head = text.slice(0, 600);
  for (const rule of TRACK_RULES) {
    if (rule.track !== "Internship" && rule.pattern.test(head)) return rule.track;
  }
  return "Full-time";
}

// What a person is recruiting for (hosted setup, step 2). It decides which tracks pass, which years a title may name,
// and what the two columns hold. A full-time role after 2027 is the default, so preferences that never made this
// choice (the laptop app, and everyone before Dec 4) work as before. Next season's choices are one more entry each.
// An internship person is in the class of 2028 but works in summer 2027, so a title may name either year.
export const RECRUITING = {
  "fulltime-2027": {
    label: "A full-time role after graduating in 2027", kind: "fulltime", year: 2027, years: [2027], tracks: ["Full-time", "Program"],
    columns: [
      { title: "2027 and new grad", note: "New grad, campus, MBA 2027 and rotational programs." },
      { title: "Full-time, open now", note: "Other full-time roles that passed your filters." }
    ]
  },
  "internship-2027": {
    label: "A summer 2027 internship (first-years)", kind: "internship", year: 2027, years: [2027, 2028], tracks: ["Internship"],
    columns: [
      { title: "MBA summer internships", note: "Internships that ask for MBA or business school students, and summer associate roles." },
      { title: "Other internships", note: "Other internships that passed your filters. Some are for undergraduates." }
    ]
  }
};
export const DEFAULT_RECRUITING = "fulltime-2027";
// Object.hasOwn, so a saved value like "toString" falls back to the default.
export const recruitingOf = (prefs = {}) =>
  RECRUITING[Object.hasOwn(RECRUITING, prefs.setup?.recruiting ?? "") ? prefs.setup.recruiting : DEFAULT_RECRUITING];

// The cohort splits results into two columns. For a full-time search: roles built for people graduating in the
// chosen year ("2027 grad") and every other open full-time role ("Open now"). For an internship search: internships
// for MBA or graduate students, and every other internship. The cohort value is the column's key; the column's
// title comes from RECRUITING. The title is checked first; the description adds phrases that rarely appear in
// experienced-hire postings.
export const COHORTS = { grad: "2027 grad", open: "Open now" };
const GRAD_TITLE_2027 = /\b(new|recent|university|college|campus)[\s-]+grad(uate)?s?\b|\bnew[\s-]grad\b|\bearly[\s-]career\b|\bentry[\s-]level\b|\bclass of 202[67]\b|\b2027\b|\bmba\b|\brotation(al)?\b|leadership (development )?program|\b(associate|graduate) program\b/i;
const GRAD_TEXT_2027 = /class of 2027|graduating (in |by )?(may |june |spring |summer )?2027|2027 grad(uate)?s?\b|graduat(e|es|ing) in (may |june |spring |summer )?2027|(start|starting|begin|beginning)( date)?( in)?( the)? (summer|fall|june|july|august|september) (of )?2027|\bnew grad\b(?!uate)|(for|open to|designed for|targeted at|aimed at) (new|recent|upcoming) (college |university )?grad(uate)?s?\b|campus hire|early[- ]career program|(mba|master'?s) (candidates|students|graduates) (graduating|expected)|expected graduation (date )?(in |of |between |by )?[^.]{0,30}2027/i;
const gradCache = new Map([[2027, { title: GRAD_TITLE_2027, text: GRAD_TEXT_2027 }]]);
function gradPatterns(year) {
  if (!gradCache.has(year)) {
    const y = String(year);
    const swap = (re) => new RegExp(re.source.replace("202[67]", `(?:${year - 1}|${y})`).replaceAll("2027", y), "i");
    gradCache.set(year, { title: swap(GRAD_TITLE_2027), text: swap(GRAD_TEXT_2027) });
  }
  return gradCache.get(year);
}
// "Graduate student" and "master's" are left out: on Dec 4 they put engineering and design internships for MS students
// in the MBA column.
const MBA_INTERN_TITLE = /\bmba\b|summer associate|business school/i;
const MBA_INTERN_TEXT = /\bmba\b|business school (students?|candidates?)|summer associate/i;

export function classifyCohort(title, text = "", recruiting = RECRUITING[DEFAULT_RECRUITING]) {
  if (recruiting.kind === "internship") {
    return MBA_INTERN_TITLE.test(title || "") || MBA_INTERN_TEXT.test(text || "") ? COHORTS.grad : COHORTS.open;
  }
  const p = gradPatterns(recruiting.year);
  return p.title.test(title || "") || p.text.test(text || "") ? COHORTS.grad : COHORTS.open;
}

// A title that names a year meant for someone else ("2026 Summer Intern", "MBA Associate, Class of 2028").
// Only 2025 to 2029 count, and "FY2026" is not a match.
export function otherYear(title, recruiting = RECRUITING[DEFAULT_RECRUITING]) {
  for (const m of (title || "").matchAll(/\b(202[5-9])\b/g)) if (!recruiting.years.includes(Number(m[1]))) return m[1];
  return null;
}

// I match whole words, not pieces of words. A plain "contains" check let "Intern" match
// "International" and "NY" match "Germany". Plurals and "-ship" still count, so "Intern"
// matches "Internship" and "Fellow" matches "Fellowship".
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patternCache = new Map();

function wordPattern(word) {
  // A long-running server sees many people's word lists, so the cache is emptied before it grows large.
  if (patternCache.size > 5000) patternCache.clear();
  if (!patternCache.has(word)) {
    const core = word.trim().replace(/[\s,.;:]+$/, "");
    patternCache.set(word, core ? new RegExp(`(^|[^a-z0-9])${escapeRegex(core)}(s|es|ship|ships)?(?![a-z0-9])`, "i") : null);
  }
  return patternCache.get(word);
}

export function matchesAny(value, words) {
  const text = value || "";
  return words.find((w) => wordPattern(w)?.test(text)) || null;
}

// Places that mark a remote role as outside the US, and markers that keep it in ("US", "Remote, TX").
const ABROAD = /\b(canada|toronto|vancouver|montreal|mexico|united kingdom|uk|england|london|ireland|dublin|germany|berlin|france|paris|spain|madrid|portugal|lisbon|netherlands|amsterdam|belgium|switzerland|austria|italy|poland|romania|czech|hungary|bulgaria|croatia|serbia|ukraine|greece|turkey|sweden|norway|denmark|finland|estonia|latvia|lithuania|israel|tel aviv|egypt|south africa|nigeria|kenya|india|bangalore|bengaluru|pakistan|philippines|vietnam|indonesia|malaysia|thailand|singapore|china|hong kong|taiwan|korea|japan|tokyo|australia|sydney|new zealand|brazil|argentina|chile|colombia|peru|uruguay|costa rica|europe|emea|latam|latin america|apac|asia)\b/i;
const US_NAMES = /\b(united states|america|americas)\b/i;
const US_CODES = /\b(US|USA|U\.S\.A?\.?|NYC)\b|,\s*(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY])\b/;
export function abroadOnly(location = "") {
  return ABROAD.test(location) && !US_NAMES.test(location) && !US_CODES.test(location);
}

function daysSince(iso, now) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((now - t) / 86400000);
}

export function prefilter(posting, prefs, now = Date.now()) {
  const recruiting = recruitingOf(prefs);
  const track = classifyTrack(posting.title, posting.text);
  const cohort = classifyCohort(posting.title, posting.text, recruiting);
  const ageDays = daysSince(posting.postedAt, now);
  const base = { ...posting, track, cohort, ageDays };

  const excluded = matchesAny(posting.title, prefs.titleExclude || []);
  if (excluded) return { keep: false, posting: base, reason: `Title has "${excluded.trim().replace(/[,.;:]+$/, "")}"` };

  if ((prefs.tracks || []).length && !prefs.tracks.includes(track)) {
    return { keep: false, posting: base, reason: `Track is ${track}` };
  }

  const year = otherYear(posting.title, recruiting);
  if (year) return { keep: false, posting: base, reason: `For ${year}, not ${recruiting.years.join(" or ")}` };

  const locations = prefs.locations || [];
  if (locations.length && posting.location) {
    const hit = matchesAny(posting.location, locations);
    if (!hit) return { keep: false, posting: base, reason: `Location: ${posting.location}` };
    // "Remote" means remote in the US unless preferences set remoteAnywhere: a remote role that lists
    // only places abroad ("Remote - Canada", "EMEA") is cut, and one that also names a chosen city is kept.
    const cityHit = matchesAny(posting.location, locations.filter((l) => !/^\s*remote\s*$/i.test(l)));
    if (!cityHit && !prefs.remoteAnywhere && abroadOnly(posting.location)) {
      return { keep: false, posting: base, reason: `Location: ${posting.location} (remote outside the US)` };
    }
  }

  if (prefs.maxAgeDays && ageDays !== null && ageDays > prefs.maxAgeDays) {
    return { keep: false, posting: base, reason: `Posted ${ageDays} days ago` };
  }

  const included = prefs.titleInclude || [];
  if (included.length && !matchesAny(posting.title, included)) {
    return { keep: false, posting: base, reason: "No target keyword in title" };
  }

  return { keep: true, posting: base, reason: null };
}

export function runFilter(postings, prefs, now = Date.now()) {
  const kept = [];
  const dropped = [];
  for (const p of postings) {
    const r = prefilter(p, prefs, now);
    if (r.keep) kept.push(r.posting);
    else dropped.push({ ...r.posting, reason: r.reason, text: undefined });
  }
  return { kept, dropped };
}
