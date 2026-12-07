// "Who could I reach out to?" For each role I build 3-5 LinkedIn search links instead of pulling
// names myself. LinkedIn's terms forbid automated collection, and its own search, opened while the
// user is logged in, shows real and current people. Nothing about anyone is fetched or stored here.

const SEARCH = "https://www.linkedin.com/search/results/people/";

// Words I add to my own watchlist names ("Adobe University", "Blackstone Campus") that are not
// part of the company's real name on LinkedIn.
export function peopleCompanyName(company = "") {
  return company.replace(/\s+(university|campus|college|early career)$/i, "").trim();
}

// The first match wins, so the narrow teams come before the broad words (strategy, operations, finance, product)
// that many titles share: "Product Manager, GTM Agents" is the product team, "Business Development Manager" is
// partnerships and not real estate, and "Analyst, GTM FP&A" is finance.
const TEAMS = [
  [/supply chain|sourcing|procurement|logistics|fulfillment/i, "supply chain"],
  [/deployment|forward deployed/i, "deployment strategist"],
  [/product manag/i, "product"],
  [/investment bank|\bm&a\b|mergers|capital markets|leveraged finance|restructuring/i, "investment banking"],
  [/investor relations/i, "investor relations"],
  [/venture|private equity|growth equity|investing|\binvestor\b/i, "investing"],
  [/corporate development|corp dev/i, "corporate development"],
  [/fp&a|treasury/i, "finance"],
  [/consult|advisory|transformation/i, "consulting"],
  [/business development|partnerships?\b|alliances|partner manager/i, "partnerships"],
  [/go-to-market|go to market|\bgtm\b|revenue operations|revops|sales strategy|sales operations|commercial strategy|monetization/i, "go-to-market"],
  [/real estate|acquisitions|site selection|development manager|portfolio/i, "real estate"],
  [/people (operations|strategy|partner)|hr business partner|\bhrbp\b|human resources|talent management|organizational development/i, "people operations"],
  [/sustainab|\besg\b|climate|social impact|decarboni|energy transition/i, "sustainability"],
  [/analytics|insights|business intelligence|pricing|data strategy/i, "analytics"],
  [/marketing|brand manag/i, "marketing"],
  [/general manag|business lead|entrepreneur in residence/i, "general management"],
  [/strateg|chief of staff/i, "strategy"],
  [/operations|\bops\b/i, "operations"],
  [/finance/i, "finance"],
  [/product/i, "product"],
  [/rotation|leadership (development )?program/i, "rotational program"]
];

// "Columbia University" reads long on a link; the search itself still uses the full name.
export function schoolLabel(school = "") {
  return school.replace(/^university of\s+/i, "").replace(/\s+university$/i, "").trim() || school;
}

export function teamFor(title = "") {
  const hit = TEAMS.find(([re]) => re.test(title));
  return hit ? hit[1] : null;
}

export function searchUrl(keywords, network) {
  const q = new URLSearchParams({ keywords, origin: network ? "FACETED_SEARCH" : "GLOBAL_SEARCH_HEADER" });
  if (network) q.set("network", JSON.stringify(network));
  return `${SEARCH}?${q.toString()}`;
}

// Each link has a kind, so the hosted Reach out panel can group them and pick who a note is written to:
// alumni, colleague (worked at one of the person's past companies), network (2nd-degree), recruiters, team, mbas.
// `limit` keeps the first few: 5 for a card (the laptop app and the hosted board), more for the hosted panel.
export function peopleLinks(posting, prefs = {}, { limit = 5 } = {}) {
  const company = peopleCompanyName(posting.company);
  if (!company) return [];
  // No schools or past companies set means no alumni or former colleague links, rather than a guess.
  const schools = (prefs.networkSchools || []).slice(0, 2);
  const past = (prefs.pastCompanies || []).filter((c) => c.toLowerCase() !== company.toLowerCase()).slice(0, 2);
  const isGrad = posting.cohort === "2027 grad";
  const team = teamFor(posting.title);

  const links = schools.map((school) => ({ kind: "alumni", label: `${schoolLabel(school)} alumni`, url: searchUrl(`${school} ${company}`) }));
  // People whose profiles name both companies: mostly people at this company who once worked at the past one.
  for (const p of past) links.push({ kind: "colleague", label: `Ex-${p}`, url: searchUrl(`${p} ${company}`) });
  links.push({ kind: "network", label: "2nd-degree connections", url: searchUrl(company, ["S"]) });
  links.push({ kind: "recruiters", label: isGrad ? "University recruiters" : "Recruiters", url: searchUrl(`${company} ${isGrad ? "university recruiting" : "recruiter"}`) });
  if (team) links.push({ kind: "team", label: `${team[0].toUpperCase()}${team.slice(1)} team`, url: searchUrl(`${company} ${team}`) });
  // MBAs who joined the company are the next-best shared background, and keep every role at 4 or more links.
  links.push({ kind: "mbas", label: "MBAs there", url: searchUrl(`${company} MBA`) });
  return links.slice(0, limit);
}
