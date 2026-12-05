// What a person is recruiting for (src/filter.js RECRUITING): the tracks that pass, the years a title may name,
// and the two columns. The default must leave every earlier board as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RECRUITING, recruitingOf, classifyCohort, otherYear, prefilter, COHORTS } from "../src/filter.js";
import { buildPreferences } from "../src/setup.js";
import { guessRecruiting } from "../src/cloud/picks.js";
import { reasonType } from "../src/pipeline.js";

const intern = RECRUITING["internship-2027"];
const NOW = Date.parse("2026-12-04T15:00:00Z");
const posting = (title, text = "") => ({ id: title, title, text, location: "New York, NY", postedAt: new Date(NOW).toISOString() });

test("with no choice saved, the full-time 2027 search is used, and odd saved values fall back to it", () => {
  assert.equal(recruitingOf({}), RECRUITING["fulltime-2027"]);
  assert.equal(recruitingOf({ setup: { recruiting: "toString" } }), RECRUITING["fulltime-2027"]);
  assert.equal(recruitingOf({ setup: { recruiting: "internship-2027" } }), intern);
  // The default cohort rules are the ones from before Dec 4.
  assert.equal(classifyCohort("Rotational Leadership Program, MBA 2027"), COHORTS.grad);
  assert.equal(classifyCohort("Strategy Associate", "This role will start in summer 2027."), COHORTS.grad);
  assert.equal(classifyCohort("Associate, Data Center Development", "2-4 years in real estate development."), COHORTS.open);
});

test("a later class year swaps the year in the cohort rules", () => {
  const ft2028 = { kind: "fulltime", year: 2028, years: [2028] };
  assert.equal(classifyCohort("Strategy Associate", "This role will start in summer 2028.", ft2028), COHORTS.grad);
  assert.equal(classifyCohort("Strategy Associate", "This role will start in summer 2028."), COHORTS.open);
  assert.equal(classifyCohort("Strategy Associate", "This role will start in summer 2027.", ft2028), COHORTS.open);
});

test("for an internship search, MBA internships go in the first column and other internships in the second", () => {
  assert.equal(classifyCohort("MBA Summer Associate, Strategy", "", intern), COHORTS.grad);
  assert.equal(classifyCohort("Strategy Intern", "Open to first-year MBA students for summer 2027.", intern), COHORTS.grad);
  assert.equal(classifyCohort("Strategy Intern", "Pursuing a bachelor's degree, graduating in 2028.", intern), COHORTS.open);
});

test("a title that names another year is dropped with its reason; FY2026 is not a year", () => {
  assert.equal(otherYear("MBA Associate, Class of 2028"), "2028");
  assert.equal(otherYear("MBA Associate, Class of 2027"), null);
  assert.equal(otherYear("FY2026 Planning Analyst"), null);
  assert.equal(otherYear("MBA Intern, Class of 2028", intern), null, "an internship person is in the class of 2028");
  assert.equal(otherYear("Summer 2026 Intern", intern), "2026");
  const prefs = { tracks: ["Internship"], setup: { recruiting: "internship-2027" } };
  const r = prefilter(posting("Summer 2026 Strategy Intern"), prefs, NOW);
  assert.equal(r.keep, false);
  assert.equal(r.reason, "For 2026, not 2027 or 2028");
  assert.equal(reasonType(r.reason), "For another year");
  assert.equal(prefilter(posting("Strategy Analyst"), prefs, NOW).reason, "Track is Full-time");
  assert.equal(prefilter(posting("Strategy Intern, Summer 2027"), prefs, NOW).keep, true);
});

test("setup saves the choice and its tracks, keeps a saved choice when none is sent, and refuses unknown ones", () => {
  const p = buildPreferences({ recruiting: "internship-2027", roles: ["strategy"] });
  assert.deepEqual(p.tracks, ["Internship"]);
  assert.equal(p.setup.recruiting, "internship-2027");
  const again = buildPreferences({ roles: ["product"] }, p);
  assert.equal(again.setup.recruiting, "internship-2027", "a save without the choice keeps it");
  assert.deepEqual(again.tracks, ["Internship"]);
  const local = buildPreferences({ roles: ["strategy"] }, { tracks: ["Full-time", "Program", "Fellowship"] });
  assert.deepEqual(local.tracks, ["Full-time", "Program", "Fellowship"], "the laptop app never sends it, so its own tracks stay");
  assert.equal(local.setup.recruiting, undefined);
  assert.throws(() => buildPreferences({ recruiting: "toString" }), /Unknown recruiting choice/);
  assert.throws(() => buildPreferences({ recruiting: { evil: true } }), /Unknown recruiting choice/);
});

test("Find roles for me reads a first-year's class from the resume", () => {
  assert.equal(guessRecruiting("The Wharton School\nMBA Candidate, May 2028\nPhiladelphia, PA"), "internship-2027");
  assert.equal(guessRecruiting("NYU Stern School of Business, 2028\nMaster of Business Administration"), "internship-2027");
  assert.equal(guessRecruiting("NYU Stern School of Business\nMBA, May 2027"), "fulltime-2027");
  assert.equal(guessRecruiting("Product Manager, Microsoft, 2019 to 2026"), "fulltime-2027");
  assert.equal(guessRecruiting(""), "fulltime-2027");
});
