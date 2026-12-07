import { test } from "node:test";
import assert from "node:assert/strict";
import { peopleLinks, peopleCompanyName, schoolLabel, teamFor, searchUrl } from "../src/people.js";

test("company names drop my watchlist suffixes", () => {
  assert.equal(peopleCompanyName("Adobe University"), "Adobe");
  assert.equal(peopleCompanyName("Blackstone Campus"), "Blackstone");
  assert.equal(peopleCompanyName("Prologis"), "Prologis");
});

test("school labels stay short", () => {
  assert.equal(schoolLabel("Columbia University"), "Columbia");
  assert.equal(schoolLabel("University of Michigan"), "Michigan");
  assert.equal(schoolLabel("NYU Stern"), "NYU Stern");
});

test("teamFor maps titles to a team to search", () => {
  assert.equal(teamFor("MBA Associate, Supply Chain Strategy"), "supply chain");
  assert.equal(teamFor("Acquisitions Associate"), "real estate");
  assert.equal(teamFor("Software Engineer"), null);
});

test("every kind of role finds its own team, and the narrow team wins over a shared word", () => {
  const cases = {
    "Investment Banking Associate": "investment banking",
    "Capital Markets Specialist I": "investment banking",
    "Venture Associate": "investing",
    "Private Equity Associate": "investing",
    "Investor Relations Manager": "investor relations",
    "Corporate Development Manager": "corporate development",
    "Strategy Consultant": "consulting",
    "Business Development Manager": "partnerships",
    "Strategic Partnerships Lead": "partnerships",
    "Revenue Operations Manager": "go-to-market",
    "Product Manager, GTM Agents": "product",
    "Analyst, GTM FP&A": "finance",
    "Senior Analyst, Product Analytics": "analytics",
    "Product Marketing Manager": "marketing",
    "General Manager, New Markets": "general management",
    "Sustainability Strategy Lead": "sustainability",
    "People Operations Partner": "people operations",
    "Chief of Staff to the CEO": "strategy",
    "Business Operations Associate": "operations"
  };
  for (const [title, team] of Object.entries(cases)) assert.equal(teamFor(title), team, title);
  const banking = peopleLinks({ company: "Moelis", title: "Investment Banking Associate", cohort: "Open now" }, {});
  assert.ok(banking.some((l) => l.label === "Investment banking team" && /Moelis\+investment\+banking/.test(l.url)));
});

test("search links are LinkedIn people searches and nothing else", () => {
  const url = new URL(searchUrl("NYU Stern Prologis"));
  assert.equal(url.origin + url.pathname, "https://www.linkedin.com/search/results/people/");
  assert.equal(url.searchParams.get("keywords"), "NYU Stern Prologis");
  assert.equal(new URL(searchUrl("Prologis", ["S"])).searchParams.get("network"), '["S"]');
});

test("each role gets 4 or 5 links built from my schools", () => {
  const grad = peopleLinks({ company: "Northwind Robotics", title: "MBA Associate, Supply Chain (Class of 2027)", cohort: "2027 grad" },
    { networkSchools: ["NYU Stern", "Columbia University"] });
  assert.deepEqual(grad.map((l) => l.label),
    ["NYU Stern alumni", "Columbia alumni", "2nd-degree connections", "University recruiters", "Supply chain team"]);
  assert.match(grad[1].url, /Columbia\+University\+Northwind/);

  const open = peopleLinks({ company: "Acme", title: "Analyst", cohort: "Open now" }, { networkSchools: ["NYU Stern"] });
  assert.deepEqual(open.map((l) => l.label), ["NYU Stern alumni", "2nd-degree connections", "Recruiters", "MBAs there"]);
  assert.deepEqual(peopleLinks({ company: "" }, {}), []);
});

test("past companies give former colleague links after alumni, never the role's own company, and the card keeps 5", () => {
  const prefs = { networkSchools: ["NYU Stern"], pastCompanies: ["Microsoft", "Deloitte", "Bain"] };
  const role = { company: "Datadog", title: "Product Manager II", cohort: "Open now" };
  const card = peopleLinks(role, prefs);
  assert.deepEqual(card.map((l) => l.label), ["NYU Stern alumni", "Ex-Microsoft", "Ex-Deloitte", "2nd-degree connections", "Recruiters"]);
  assert.equal(new URL(card[1].url).searchParams.get("keywords"), "Microsoft Datadog");
  const panel = peopleLinks(role, prefs, { limit: 8 });
  assert.deepEqual(panel.map((l) => l.kind), ["alumni", "colleague", "colleague", "network", "recruiters", "team", "mbas"]);
  assert.ok(!panel.some((l) => l.label === "Ex-Bain"), "two past companies at most");
  // Someone who worked at Microsoft, looking at a Microsoft role, gets no "Ex-Microsoft at Microsoft" link.
  assert.deepEqual(peopleLinks({ company: "Microsoft", title: "Analyst", cohort: "Open now" }, { pastCompanies: ["microsoft"] }, { limit: 8 }).map((l) => l.kind),
    ["network", "recruiters", "mbas"]);
});

test("with no schools set, there are no alumni links instead of a guessed school", () => {
  const open = peopleLinks({ company: "Acme", title: "Analyst", cohort: "Open now" }, {});
  assert.deepEqual(open.map((l) => l.label), ["2nd-degree connections", "Recruiters", "MBAs there"]);
});
