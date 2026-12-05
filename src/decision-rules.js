// The rules of a decision on a role, shared by the laptop app (src/decisions.js) and the hosted site
// (api/decision.js): saved, applied, or passed with a reason. No file or network access, so both can use it.

export const DECISIONS = ["saved", "applied", "passed"];
export const PASS_REASONS = {
  function: "Wrong function",
  senior: "Too senior",
  location: "Wrong location",
  company: "Not interested in the company",
  other: "Something else"
};

// Returns what is wrong with a decision, or null. "clear" undoes one. Object.hasOwn, so "toString" is no reason.
export function decisionProblem(decision, reason) {
  if (decision === "clear") return null;
  if (!DECISIONS.includes(decision)) return `Unknown decision: ${String(decision).slice(0, 40)}`;
  if (decision === "passed" && !(typeof reason === "string" && Object.hasOwn(PASS_REASONS, reason))) return "Pick why it is not for you.";
  return null;
}

// What the accuracy check and the learning model will need later, as the app showed the role at the moment of the
// decision. It comes from the app's own saved board, never from the page. `url` is kept only when it is https, so
// the hosted tracker can link back to the posting.
export function snapshot({ role, from, method }) {
  return {
    title: role.title, company: role.company, location: role.location || "", ats: String(role.id).split(":")[0],
    fit: role.fit ?? null, method, dealbreaker: Boolean(role.dealbreaker), track: role.track || null,
    cohort: role.cohort || null, ageDays: role.ageDays ?? null, from,
    ...(typeof role.url === "string" && /^https:\/\//i.test(role.url) ? { url: role.url } : {})
  };
}
