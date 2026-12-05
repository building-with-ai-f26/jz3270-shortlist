// The hosted site's sign-in (CLOUD-PLAN.md, step 3a): what the page is given, how the server checks a session,
// and the rules that keep scripts and secrets where they belong. Fake fetch only; nothing reaches Supabase.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GET as config } from "../api/config.js";
import { GET as me } from "../api/me.js";
import { looksSecret } from "../src/cloud/supabase.js";

const DEV = { SUPABASE_URL: "https://dev-ref.supabase.co/", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_never_share" };
const fakeJwt = (payload) => ["e30", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

async function withEnv(vars, fn) {
  const saved = { ...process.env };
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  try { return await fn(); } finally { process.env = saved; }
}
async function withFetch(fake, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = real; }
}

test("the page is given only the public address and key, never a secret", async () => {
  await withEnv(DEV, async () => {
    const res = config();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const body = await res.json();
    assert.deepEqual(body, { supabaseUrl: "https://dev-ref.supabase.co", publishableKey: "sb_publishable_test", analytics: null });
    assert.ok(!JSON.stringify(body).includes("secret"));
  });
  await withEnv({ SUPABASE_URL: undefined, SUPABASE_PUBLISHABLE_KEY: undefined }, async () => {
    assert.equal(config().status, 503, "not set up yet, said plainly");
  });
  await withEnv({ ...DEV, POSTHOG_KEY: "phc_public_project_key", VERCEL_ENV: "preview" }, async () => {
    assert.deepEqual((await config().json()).analytics, { key: "phc_public_project_key", host: "https://us.i.posthog.com", environment: "preview" });
  });
  await withEnv({ ...DEV, POSTHOG_KEY: "phx_personal_api_key_reads_everything" }, async () => {
    assert.equal((await config().json()).analytics, null, "a PostHog personal API key is never sent to the page");
  });
});

test("hosted analytics: only listed events and properties, nobody identified, every replay masked", () => {
  const js = fs.readFileSync(new URL("../site/analytics.js", import.meta.url), "utf8");
  for (const off of ["autocapture: false", "enable_heatmaps: false", "capture_performance: false", 'person_profiles: "identified_only"', "maskAllInputs: true", 'maskTextSelector: "*"']) {
    assert.ok(js.includes(off), off);
  }
  assert.match(js, /before_send: \(event\) => \(event && \(EVENTS\[event\.event\] \|\| SYSTEM_EVENTS\.includes/);
  assert.doesNotMatch(js, /identify\(/, "nobody is identified");
  // track() sends only the properties in this list, so the list itself must hold only counts and kinds.
  const allowed = [...js.matchAll(/^\s+([a-z_]+): \[([^\]]*)\],?$/gm)].flatMap(([, , props]) => props.match(/"[a-z_]+"/g) || []);
  assert.ok(allowed.length >= 8, "the property list was read");
  for (const prop of allowed) assert.doesNotMatch(prop, /title|company|email|school|resume|why|text|name|url/i, prop);
  const app = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
  const events = [...app.matchAll(/track\("([a-z_]+)"/g)].map((m) => m[1]);
  for (const e of events) assert.match(js, new RegExp(`^\\s+${e}: \\[`, "m"), `${e} is a listed event`);
});

test("a secret key pasted into the publishable setting is refused, not handed to the browser", async () => {
  assert.equal(looksSecret("sb_secret_abc"), true);
  assert.equal(looksSecret(fakeJwt({ role: "service_role" })), true, "the older service_role key");
  assert.equal(looksSecret(fakeJwt({ role: "anon" })), false, "the older anon key is public");
  assert.equal(looksSecret("sb_publishable_abc"), false);
  for (const wrong of ["sb_secret_oops", fakeJwt({ role: "service_role" })]) {
    await withEnv({ ...DEV, SUPABASE_PUBLISHABLE_KEY: wrong }, async () => {
      const res = config();
      assert.equal(res.status, 500);
      assert.ok(!(await res.text()).includes(wrong), "the key itself is never sent");
    });
  }
});

test("the server only trusts a session that Supabase vouches for, and reads the profile as that person", async () => {
  const calls = [];
  const fake = async (url, opts = {}) => {
    calls.push({ url, headers: opts.headers });
    if (url.endsWith("/auth/v1/user")) {
      return opts.headers.Authorization === "Bearer good-token"
        ? { ok: true, status: 200, json: async () => ({ id: "user-1", email: "sam@example.com" }) }
        : { ok: false, status: 401, json: async () => ({}) };
    }
    if (url.includes("/rest/v1/profiles")) {
      return { ok: true, status: 200, json: async () => [{ resume_file_name: "resume.pdf", resume_uploaded_at: "2026-11-19T12:00:00Z" }] };
    }
    throw new Error(`unexpected ${url}`);
  };
  await withEnv(DEV, () => withFetch(fake, async () => {
    const none = await me(new Request("https://site.test/api/me"));
    assert.equal(none.status, 401, "no session, no answer");
    const bad = await me(new Request("https://site.test/api/me", { headers: { Authorization: "Bearer forged" } }));
    assert.equal(bad.status, 401, "a token Supabase rejects is rejected");
    calls.length = 0;
    const ok = await me(new Request("https://site.test/api/me", { headers: { Authorization: "Bearer good-token" } }));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { email: "sam@example.com", hasResume: true, resumeFileName: "resume.pdf", resumeUploadedAt: "2026-11-19T12:00:00Z" });
    const profileCall = calls.find((c) => c.url.includes("/rest/v1/profiles"));
    assert.match(profileCall.url, /user_id=eq\.user-1/);
    assert.equal(profileCall.headers.Authorization, "Bearer good-token", "read as the person, so row level security applies");
    assert.equal(profileCall.headers.apikey, "sb_publishable_test", "never the secret key");
  }));
});

test("the page runs no inline scripts and builds nothing from server text as HTML", () => {
  const page = fs.readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
  const scripts = [...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 2);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /src="\/(vendor\/supabase|analytics|app)\.js"/, "scripts come from this site");
    assert.equal(body.trim(), "", "no inline script");
  }
  assert.doesNotMatch(page, /\son[a-z]+="/i, "no inline event handlers");
  assert.doesNotMatch(app, /innerHTML|insertAdjacentHTML|document\.write/, "text goes in with textContent");
  assert.match(app, /if \(\/\^https:\\\/\\\/\/i\.test\(v\)\) node\.href = v;/, "a link is kept only when it starts with https://");
  const privacy = fs.readFileSync(new URL("../site/privacy.html", import.meta.url), "utf8");
  assert.doesNotMatch(privacy, /<script/i, "the privacy page runs no script");
  assert.match(page, /href="\/privacy"/, "the privacy page is linked from the front page");
});

test("the site is called Rolehop, and the privacy page says it was called Shortlist", () => {
  const page = fs.readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
  const privacy = fs.readFileSync(new URL("../site/privacy.html", import.meta.url), "utf8");
  assert.match(page, /<title>Rolehop<\/title>/);
  assert.match(page, /class="wordmark"><svg class="mark"[^]*?<\/svg>Rolehop</, "the mark, then the name as text");
  for (const text of [page, app]) assert.doesNotMatch(text, /Shortlist/, "no old name on the page");
  assert.match(privacy, /<title>Privacy · Rolehop<\/title>/);
  assert.equal(privacy.match(/Shortlist/g).length, 1, "only the line that names the old name");
});

test("the logo: the favicon, the phone icon and the link preview are on the site, and the mark is decoration", () => {
  const read = (f) => fs.readFileSync(new URL(`../site/${f}`, import.meta.url));
  const page = read("index.html").toString();
  const privacy = read("privacy.html").toString();
  for (const html of [page, privacy]) {
    assert.match(html, /<link rel="icon" href="\/favicon-32\.png" sizes="32x32" type="image\/png" \/>/);
    assert.match(html, /<link rel="icon" href="\/icon\.svg" type="image\/svg\+xml" \/>/);
    assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png" \/>/);
    assert.match(html, /<svg class="mark"[^>]*aria-hidden="true"/, "screen readers read the name beside it, not the drawing");
  }
  assert.match(page, /<meta property="og:image" content="https:\/\/rolehop\.ai\/og\.png" \/>/);
  const size = (f) => { const b = read(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(size("favicon-32.png"), [32, 32]);
  assert.deepEqual(size("apple-touch-icon.png"), [180, 180]);
  assert.deepEqual(size("og.png"), [1200, 630], "the size link previews ask for");
  const svg = read("icon.svg").toString();
  assert.match(svg, /prefers-color-scheme: dark/, "the tab icon follows the browser's theme");
  assert.doesNotMatch(svg, /<script|href=|url\(/i, "the icon loads nothing and runs nothing");
});

test("the hosted dials run the laptop app's score math, copied in by the build", () => {
  const build = fs.readFileSync(new URL("../scripts/build-site.js", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
  assert.match(build, /path\.join\(ROOT, "src", "yourscore\.js"\), path\.join\(ROOT, "site", "vendor", "yourscore\.js"\)/);
  assert.match(app, /import\("\/vendor\/yourscore\.js"\)/, "from this site, so the security policy stays strict");
  assert.doesNotMatch(fs.readFileSync(new URL("../src/yourscore.js", import.meta.url), "utf8"), /^import /m, "the math imports nothing, so a browser can load it as it is");
});

test("the Product Page, the demo and the laptop app use the same mark as the hosted site", () => {
  const file = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url));
  for (const f of ["icon.svg", "favicon-32.png", "apple-touch-icon.png"]) {
    assert.ok(file(`docs/${f}`).equals(file(`site/${f}`)), `docs/${f} is a copy of site/${f}`);
  }
  assert.match(file("docs/index.html").toString(), /<link rel="icon" href="icon\.svg" type="image\/svg\+xml" \/>/);
  const iconLine = (f) => file(f).toString().split("\n").find((l) => l.includes('rel="icon"'));
  assert.equal(iconLine("docs/demo/index.html"), iconLine("public/index.html"), "the demo is built from the laptop app's page");
  assert.ok(decodeURIComponent(iconLine("public/index.html")).includes("M262.5 554A421.5 421.5 0 0 1 662.1 139.1"), "the laptop app's icon is the mark");
});

test("Send feedback is a plain email link, one address everywhere, and the privacy page gives the same one", () => {
  const page = fs.readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
  const privacy = fs.readFileSync(new URL("../site/privacy.html", import.meta.url), "utf8");
  const links = [...page.matchAll(/<a href="([^"]+)" data-feedback="([a-z_]+)">/g)];
  assert.deepEqual(links.map((m) => m[2]).sort(), ["footer", "header"], "in the header and the footer");
  const addresses = new Set(links.map((m) => new URL(m[1]).pathname));
  assert.equal(addresses.size, 1, "one feedback address");
  const [address] = addresses;
  assert.match(address, /^[a-z.]+@rolehop\.ai$/, "an address on the site's own domain");
  assert.ok(privacy.includes(`mailto:${address}`), "the privacy page gives the same address");
});

test("the security policy lets the page talk only to itself, the two Supabase projects and PostHog", () => {
  const vercel = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const csp = vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy").value;
  const connect = csp.match(/connect-src ([^;]+)/)[1].trim().split(/\s+/);
  assert.deepEqual(connect, ["'self'", "https://huvgdzobcgnvqhysfvlc.supabase.co", "https://ohagjyhptkisbynowupl.supabase.co", "https://us.i.posthog.com", "https://us-assets.i.posthog.com"]);
  assert.match(csp, /script-src 'self' https:\/\/us-assets\.i\.posthog\.com;/, "scripts only from this site and PostHog's loader");
  assert.equal(vercel.buildCommand, "node scripts/build-site.js");
});
