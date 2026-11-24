// GET /api/health on the hosted site: says the app is up, which environment answered (preview or production),
// which commit it runs, and whether AI scoring is on, so a preview link, a rollback and a missing OpenRouter key
// can be checked at a glance. AI scoring is "on" only when this environment has OPENROUTER_API_KEY (the same test
// the check uses); the key itself, and every other environment value, is never returned. Vercel runs each file in
// api/ as a function; the local app (npm start) does not use this folder.
import { aiOn } from "../src/cloud/allowance.js";

export function GET() {
  return Response.json(
    {
      ok: true,
      environment: process.env.VERCEL_ENV || "local",
      commit: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || null,
      aiScoring: aiOn(process.env) ? "on" : "off"
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
