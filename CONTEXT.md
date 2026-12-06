# CONTEXT.md: What we asked, what we decided, and why

This is the running memory of building Rolehop (called Shortlist through Build 4) with a coding agent. It tracks Jordan's requests, the decisions that came out of them and the reasons behind them, so a new session (or a new person) can pick up without rereading old chats.

How it fits with the other files:
- `AGENTS.md` holds the rules, the commands, the map of the code and the current roadmap. It says what to do.
- `CONTEXT.md` (this file) holds the history and the reasoning. It says why things are the way they are.
- `PRODUCT.md` and `DESIGN.md` hold the product principles and the design system.
- `docs/index.html` is the public Product Page, PRD and build log.

This repository is public. Never put resume content, keys, emails or anything from `data/` in this file.

**Updating it:** at the end of each working session, add a dated entry to the log (what Jordan asked, what was decided, what shipped, key numbers), and update "Key decisions" and "Open questions" if anything changed.

## Where things stand (Nov 18)

- Build 1 shipped Nov 9. Build 2 was submitted for Nov 16 with PostHog evidence, PRD v2 and the Build 2 log. The professor liked the Big Board design, so it stays.
- Build 3 (due Nov 23) is the data roadmap below, then a move to Vercel and Supabase.
- 134 tests (one skips on purpose; it only runs on Node older than 22).
- OpenRouter spend on Nov 19: $0.114 for the model comparison.
- A static demo for classmates lives at `docs/demo/` on GitHub Pages.
- OpenRouter spend: about $0.62 through Build 2, plus $0.0673 for the demo snapshot on Nov 17.

## Key decisions and why

**Product**
- **Off-cycle MBA recruiting is the target.** On-cycle recruiting (consulting, banking) is already served by career centers and 12twenty; off-cycle roles open whenever a team has a need, which is the watching problem Shortlist solves.
- **The name stays "Shortlist" for now** (Nov 10). Jordan considered renaming because "The Shortlist" is taken. Candidates discussed: Rolecall (favorite), Perch, Offcycle, Ripe. The repository name `jz3270-shortlist` must stay because of the course naming rule and the submitted Product Page URL.
- **Anyone can set it up** (Nov 10). A classmate clones, runs `npm install` and `npm start`, and finishes setup in the browser. Jordan's own defaults (real estate and supply chain searches, NYU Stern) became choices instead of code.
- **Look beyond a fixed company list, with the same filters** (Nov 11). Startups Jordan might love are the ones he does not know to add. "Explore" sweeps an open directory of 9,935 companies on Greenhouse, Lever and Ashby (LastRound AI, CC BY 4.0). Scraping LinkedIn Jobs, Wellfound or Y Combinator's job site was ruled out because they forbid it; paid Google Jobs search (SerpApi) was ruled out over cost and its legal dispute.
- **"Remote" means US remote by default** (Nov 11). Remote roles that list only places abroad are filtered out with their own reason; `remoteAnywhere` turns this off.

**Data and learning (the roadmap approved Nov 17)**
- **Your score = AI fit plus the user's own dials** (Nov 17). Different people care about different things; stated preferences work from day one, before any decisions exist. Dials are capped at 25 points either way so the AI fit stays the backbone, and every point is shown on the card.
- **Learning needs decisions first.** One user makes dozens of decisions, not thousands, so the plan is: record decisions, measure accuracy, then a small, explainable model (logistic regression in plain JavaScript), switched on only if it beats the AI fit alone.
- **Decisions keep a snapshot taken on the server** from the app's own results, not from the page, so the data stays trustworthy.
- **Rule suggestions never touch words that let roles in**, words that name a chosen kind of role, or words from roles Jordan saved.
- **Accuracy is measured with AUC** (how often a random save outscores a random pass; 0.5 is a coin flip), with a 90% range from resampling, plus a fairer cut that ignores passes about the company or location, which a resume match cannot know.
- **The "nerd graph" comes after the model** (Jordan's idea, Nov 17): a brutalist plain-SVG chart of what the model learned and a before-and-after calibration chart.
- **The recruiting season in one place** comes after that (Jordan's idea, Nov 17): more stages (interviewing, offer, rejected), applications added by hand from LinkedIn and 12twenty, a season view, and a spreadsheet download for Google Sheets. Interview and offer outcomes become the strongest labels for the model.

**Privacy and cost**
- **Personal data stays in `data/`**, which is gitignored. Uploaded resumes are read in memory; only cleaned text is saved, with email, phone and links removed.
- **PostHog sends named events only.** Click capture and session replay are off in the local app because it shows the resume and scores; the public Product Page uses the standard snippet with replay on. `before_send` drops anything not on the list.
- **Pay for each role once.** Scores are cached by posting ID; keyword and explore scores have their own files so switching modes never discards paid scores.
- **The hosted site's AI allowance** (Nov 22): 60 AI-scored roles per person per day, at most 20 per check, and $1 a day across the site, days in New York time. Counted in roles, not checks, because roles are what cost money. Free keyword ranking picks which roles the AI reads first and carries the board when a limit is reached.
- **Product Page screenshots never show the real resume.** The Build 2 screenshot was made from a live check against the fictional sample resume in a throwaway folder.

**Process**
- **Plan before multi-file changes, small commits, Jordan pushes** (through GitHub Desktop; the `gh` command line is signed in to a work account without access to this repository).
- **Jordan edits `README.md` and `docs/index.html` by hand,** so changes there are shown as a diff and saved only after approval. Writing for the Product Page follows his writing style: no em or en dashes.
- **Tests never call OpenRouter;** real checks during development use throwaway data folders and keyword scoring unless a paid check is agreed first.

## Session log

### Nov 10: move to Claude Code, setup for anyone, redesign, PostHog
- **Asked:** run `npm install` and `npm test`, commit the Build 2 files, then plan "make it work for anyone." Found that 18 Build 1 files had been deleted by a folder copy; restored them before committing.
- **Asked:** setup for classmates. Built in five steps: preferences from plain choices, the `/api/setup` routes, 242 starter companies by sector, OpenRouter key or free keyword scoring, and the setup screen.
- **Asked:** a redesign using Mobbin and Impeccable. Ran in a separate session on its own branch; the result, "The Big Board," was merged.
- **Found and fixed:** keyword-scored roles all landed in "Long shot," so keyword mode now tiers roles by rank.
- **Asked:** how to push and see the app running; how the LinkedIn links work (plain search links, nothing scraped); a new name (kept Shortlist); PostHog. PostHog was installed with five named events and privacy settings.
- **Cost note:** a test of the setup screen accidentally ran a paid check ($0.0175).

### Nov 11: explore beyond the watchlist
- **Asked:** "not just the companies we have in a list, but all the jobs possible that fit." Researched sources; chose the open ATS directory. A 100-company sample, then a full free sweep: 9,730 companies in under 3 minutes, 243,426 open roles, 3,996 passed the filters.
- **Found:** the free keyword ranking picked poor roles (sales, IT) and "Remote" let in roles abroad. Ranking now uses the chosen kinds of role; Remote means US remote. The top 40 went from 18 to 39 titles naming Jordan's roles.
- **Found:** a test resume belonging to someone else had been left loaded, which skewed scores. Jordan's own resume was restored.

### Nov 12 to 13: explore in the app, Product Page
- **Asked:** put explore in the app. "Beyond your list" shows the top 40 with "Add to watchlist." First AI explore on Jordan's resume: 3,151 roles passed, best fits 72, cost $0.03.
- **Asked:** the Product Page fixes: off-cycle tagline, the Build 1 board count (241), and removing a stray copy of the page.
- **Asked:** "nice to haves" that set Shortlist apart. Suggested triage with rule learning, a "recurring gaps" summary, and a scheduled morning check with notifications.

### Nov 13 to 15: Build 2 write-up and submission
- **Asked:** write PRD v2 and the Build 2 log in Jordan's voice, then check the Build 2 requirements. Replaced the Build 1 screenshot (it quoted the real resume) with a live check on the sample resume, and filled in PostHog evidence (5 users, 5 sessions) and hours (3 to 4).

### Nov 17: the data roadmap, Workday, the move to the cloud
- **Asked:** keep the design and make the next iterations data-oriented, "maybe a learning algo." Agreed the roadmap above. Jordan added the nerd graph and the season tracker with a Google Sheets export.
- **Built:** decisions (Save, Applied, Not for me with a reason, rule suggestions) and the accuracy check. First result on 32 decisions: AUC 0.64 (90% range 0.49 to 0.79). All decisions were on roles scored 50 to 72, so long shots still need labels.
- **Found and fixed:** 28 of 38 Workday companies failed because Workday answered "too many requests." Workday now runs 2 at a time with waits, retries and an early stop. Jordan's note: Workday tends to struggle with this, so keep checking.
- **Asked:** after the data steps, move to Vercel and Supabase as in Jordan's past projects, with security for resumes, separate development and production databases, schema changes saved in Git, pull requests that go live with no dashboard clicks, and rollback. Recorded in `AGENTS.md`; to be planned in detail before any code.
- **Asked:** this file.
- **Asked:** a Workday workaround: split searches by facets so each stays under Workday's 2,000-result cap. One request confirmed the cap and the facets (job category, job type such as "New College Graduate", location by country). Enumerating every facet combination would mean thousands of requests and worse throttling, so the plan is facet targeting (only US roles in matching categories and graduate job types) plus a 12-hour Workday cache. The comparison on NVIDIA, Adobe and Boeing could not run because Workday was still refusing requests; rerun it later.
- **Asked:** a static demo for classmates with a sample MBA resume (4 years as a Microsoft PM) and drag and drop off. Built `docs/demo/` from a real check against a new fictional resume (Taylor Brooks), $0.0673. Decisions in the demo stay in the visitor's browser; PostHog tags its events `app: static_demo`.
- **Asked:** open the demo to visitors' own resumes. A static page can only rank them by shared words (AI scoring would expose the OpenRouter key), so Jordan chose to wait for the Vercel and Supabase site.
- **Asked:** more Workday workarounds. Found that every Workday site publishes `siteMap.xml` with its newest 100 jobs. Jordan's point that roles older than about 14 days are too late to apply to made it enough: Workday v2 reads the sitemap, fetches details only for new matching roles, caches results, and searches at most once a day for fast posters. Setup gained a 7, 14 or 30 day choice; Jordan's window is now 14 days. Ruled out: pretending to be a browser or switching addresses to dodge limits.
- **Asked:** auto-apply, since Greenhouse has autofill. Advised against submitting for the user: there is no applicant-side way to submit through Greenhouse, form answers (work authorization, custom questions) must be his, it hurts targeted off-cycle recruiting, and the PRD's Out of Scope #1 rules it out. Proposed "Apply assist" instead: show a role's application questions in advance, drafted answers to copy, the sites' own autofill, and one-click Applied tracking for the season tracker. Not yet added to the roadmap.
- **Asked:** show how jobs are scored, and let people set their own scoring preferences, starting with their own words. Built "Your scoring": the AI fit stays the backbone, and dials (kinds of role, startups or large companies, top city, senior titles, 2027 programs, freshness, dream and avoid companies) add or take away at most 25 points, free and instant, with the math on every card. Decided the learning model will suggest dial changes instead of being a hidden model, so it stays explainable and in the user's control.
- **Asked:** a home page that starts with the resume drop zone and these dials, and a percent-complete graphic during checks. Planned next, after Your scoring.

### Nov 18: PostHog's GitHub request, the start page, the progress graphic
- **Asked:** why the professor got a PostHog GitHub app request for the class organization. It came from PostHog's onboarding step "Connect your data, GitHub", which sends an install request to the organization owners when the person clicking does not own it. Shortlist does not need it; the web snippet and the app's named events are enough.
- **Asked:** the home page. Built a start page at `/#start` that a fresh install opens: the resume first, then what you want, then the dials, then where to look, then the first check. Kept the one-page Settings form for anyone who prefers it. Jordan liked the brutalist look and asked for small fun details like two sites he likes (Cave and Icerynk, which could not be found online). Added a ticker of true facts, a drop zone that reacts to a dragged file, a "Received" stamp, and three made-up roles that re-rank as the dials move, so the dials make sense before any real check.
- **Asked:** the percent-complete graphic. Chose polling over streaming: a check stays one request and the page asks for progress once a second, the same pattern explore already used. Stage weights (boards 70, details 10, AI scoring 25 or keyword ranking 5, saving 5) are guesses at each stage's share of the time; the percent never goes backwards and holds at 99 until the run is done.
- **Asked:** something simpler: a full-screen wheel or a small 2D game while the percent ticks to 100. Jordan picked the big wheel, full screen on every check. Explore keeps a small wheel in its section, since a sweep takes minutes and should not block the board.
- **Found and fixed:** setup counted an install as fresh only while the sample resume was loaded, so after an upload it showed the example preferences (real estate, NYU Stern, 45 days) as the user's own. A fresh install now also means the preferences are still the untouched example file. A fresh install could also save with no sector, which emptied the example watchlist before the first check; both forms now ask for a sector.

### Nov 19: a simpler app, and a cheaper model
- **Asked:** make the front page super simple and let the AI do most of the work (pick what to search, rank), with advanced settings behind an "Advanced" button as NBA 2K style sliders (left less, right more) that feed the model. Agreed a plan in four commits: test a cheaper model, a one-button front page where the AI picks the setup from the resume, the slider panel, then removing the old screens. Jordan skipped the four detail questions, so the recommended answers stand: sliders are free and stay out of the AI's prompt, the AI picks sectors, the old screens are replaced, and classmates will test AI scoring on Jordan's key once the app is hosted.
- **Asked:** why not just share his own OpenRouter key. The concern is control, not price: a shared main key can spend the whole balance on any model, cannot be taken back from one person, leaks easily, and mixes everyone's usage. A separate key with a credit limit keeps the same account and caps the damage. Jordan's follow-up settled it: classmates should not hold the key at all. It stays in Jordan's own `.env` now and becomes a server-side secret on Vercel, so users never see it. Because anyone who can use the hosted site can still spend it, the move adds sign-in before scoring, a per-user daily cap, a site-wide daily spend cap, and a credit-limited key for preview and another for production.
- **Asked:** a cheaper model such as DeepSeek. Compared on 40 decided roles: Haiku 5.5 AUC 0.60 at $0.00071 a role; DeepSeek V4.1 Flash AUC 0.57 with 9 failures and fits bunched near 70, at $0.00215 a role because it thinks at length before answering. Kept Haiku. Every scoring request now asks OpenRouter to skip hosts that keep or train on prompts. The test cost $0.114, above the 5 cent estimate.

- **Asked:** show users how many AI tries they have left, like a paywall without the paywall. Added to the cloud plan as a daily allowance per user ("3 AI checks left today") on top of the site-wide cap.
- **Asked:** start the Vercel and Supabase move now, as the site launch, ahead of the simple page. Wrote `CLOUD-PLAN.md`. The key design choice: in the cloud, a daily job fetches every watched board once for everyone (Workday included, gently), so "Check my list" only filters and scores from the database and takes seconds. This fits Vercel's free plan (300-second functions, daily scheduled jobs). Two free Supabase projects for dev and prod; preview databases per pull request need Supabase Pro ($25 a month), so later.
- **Asked:** an easy way to remove the resume or start over, instead of backing out of screens. In the plan as "Remove resume", "Start over" and "Delete my data".
- **Name:** Jordan is still thinking of renaming Shortlist. Pick it before buying a domain; Vercel and Supabase project names can change later.

- **Plans:** Jordan already pays for Vercel Pro and Supabase Pro. That lifts the free-plan limits the first draft planned around: scheduled jobs can run every few hours, functions up to 800 seconds, and per-pull-request preview databases are possible. Kept a shared dev project to start (about $10 a month extra on Supabase Pro), with preview databases later.

- **Step 0:** Vercel's and Supabase's GitHub connections both showed "Request", because only an owner of the class GitHub organization can approve apps there. Jordan asked Christian to approve Vercel's. Supabase's is not needed (migrations run from a GitHub Action), so Jordan created the Supabase projects without it. Fallback if Vercel's approval does not come: deploy from a GitHub Action with a Vercel token saved as a repository secret.
- **Step 1 prepared** on the branch `cloud/step-1-skeleton`: Vercel serves only a placeholder page from `site/` with security headers, plus a health check at `/api/health`; `.vercelignore` keeps `data/` and `.env` out of any upload.

- **Step 1 live:** Christian approved Vercel's GitHub app, and the site went live at https://jz3270-shortlist.vercel.app. The import screen had picked the Node preset, which would have tried to run the laptop server on Vercel, so the preset was switched to Other, and step 1 was merged into main first so the very first production deploy was the placeholder page.

- **Rollback rehearsed:** pushed a second release (`69fec5b`), rolled back to `4bac0a1` with Vercel's Instant Rollback (the health check confirmed the older commit, the page stayed up), then promoted `69fec5b` to roll forward. Lesson: after a rollback, Vercel holds new pushes back until a deployment is promoted.

- **Step 2 built** on `cloud/step-2-database`. Design choices: people read and change only their own profile, preferences, watchlist and decisions; scores, runs and AI usage are read-only for them (the server writes them, so nobody can fake a score or reset their AI allowance); postings are readable by any signed-in person; site spending is server only; signed-out visitors reach no table. Deleting an account deletes every row. Supabase's newer keys (publishable and secret) go in the `apikey` header only.

- **Migration Action fixes:** the first run failed because version 3 of Supabase's tool aims `migration list` at a database on the machine itself unless told `--remote`; the second because GitHub's machines are IPv4 only and the direct database address is IPv6 only, while `supabase link` (with a scoped token) had not saved the IPv4 pooler address. Jordan chose the fix that connects through the session pooler with the database passwords and drops the Supabase access token from GitHub entirely. Checked from the laptop first with a deliberately wrong password: the pooler answered "password authentication failed", proving the path. Also: version 3 only changes a hosted database with `--yes`.

- **The live check caught a real gap:** after the migration reached dev, `npm run check-rls` found every table refused with "permission denied for table" (code 42501), even for the server's secret key. This project gives Supabase's API roles no table access by default, so a second migration grants it explicitly: signed-in people read and change their own four tables and read the server's tables, the server gets everything, signed-out visitors get nothing. The offline tests now check the grants too (they fail if signed-in people could write scores or if anything reaches signed-out visitors). The Action then needed the dev database password re-saved: the first copy in GitHub did not match.

- **Step 3a, sign-in, built** on `cloud/step-3a-signin`. Found: Supabase's built-in email sender refuses addresses outside the project's team and sends about 2 emails an hour, so Google sign-in is how classmates get in; email links open to everyone once a custom sender exists, which needs a domain and so the final name. Supabase's browser library (2.119.0, the approved package) is copied into the site at build time rather than loaded from a CDN, so the strict security policy stays strict. The server checks every session with Supabase before trusting it.

### Nov 22: Build 3, the hosted check and the security audit
- **Asked:** how Build 3 stands (deploy to a public URL, Advanced lane, a full security audit). Found the Advanced lane mostly done (previews, production on merge, dev and prod databases, migrations, rollback) but no tests on pull requests, no SECURITY.md, no Shipping or Ask me first sections, no PostHog on the hosted site, and no way to run a check there. Jordan chose to build the hosted check too, not just the checklist.
- **Design:** no database migration was needed. Postings are fetched once a day for everyone into the existing `postings` table, and a person's check only reads from it, so a check takes about 1.5 seconds. Only Greenhouse, Lever and Ashby for now (195 of 242 starter companies): Workday limits how fast one address may ask, and cloud hosts share addresses. Keyword ranking only for now, so the hosted site spends nothing until the AI allowance and site cap exist. Rate limits are counted from each person's own rows (their checks, last upload, last save), which works across Vercel's many server instances without a new table.
- **Resume privacy:** AES-256-GCM with the account id bound in, so a stored resume copied into another row does not open; the key lives only in Vercel, so the database or a backup alone cannot read a resume. Remove resume also deletes the scores and checks made from it.
- **PostHog:** session replay is on for the hosted site because the assignment asks for it, with every piece of text and every input masked, so replays show layout and clicks only.
- **Google sign-in setup:** publishing the Google app needs a home page and a privacy policy link, so the site gained `/privacy`. No logo, so no Google review.
- **Security review:** a separate agent, given only the code, found no cross-account access but two medium issues (rate limits could be bypassed by parallel or failed checks and by Start over; one upload could stall or exhaust a server function) and several low ones. All fixed except revoking direct browser writes, which needs a migration; Jordan chose to do that after Build 3.
- **Live:** pull request #2 merged as `550d7cf`. Google's sign-in setup needed a home page, a privacy link and authorized domains before it would publish. Preview deploys sit behind Vercel's login on Pro, so Jordan tested the preview himself; production was checked from outside (headers, 401s and 404s, the secret search). Jordan then ran the daily fetch from Vercel's cron page (now labeled "Legacy"; Schedules is its replacement) and confirmed two Google accounts and a phone on the live site.
- **Seen on Jordan's first live board:** "Internships (Summer 2027)" passed the filter (the internship rule likely misses the plural), and a short "Legal Operations Associate" posting scored 100 on keywords, since keyword scores max out on postings with little text. Both point at the next steps: the filter fix, and AI scoring.
- **Direct writes closed (Jordan's yes, after Build 3 went live):** a migration revokes signed-in people's writes to their own profile, preferences, watchlist and decisions, since the site now saves through the server. On dev before it, a test account could add, change and delete its own rows directly; after it, `check-rls` passed 39 of 39 and `check-hosted` 25 of 25.
- **Mistake made:** the agent created two branches from `origin/main`, so Git set them to follow `main`. GitHub Desktop then called them "already published", and its push sent the docs and the migration straight to `main`, applying the migration to production with no pull request or dev run. It was safe (Actions passed; the site already wrote through the server), and dev was caught up by running the migrations Action by hand. New AGENTS.md rule 13: always `--no-track`. A branch rule on `main` requiring pull requests would stop a repeat.
- **Mistake caught:** `.gitignore` blocks any file named `secrets.*`, which silently kept the new secret search out of Git until `git status` showed it missing; it is now `secret-scan.js`.

### Nov 22: AI scoring on the hosted site
- **Asked (from the Build 3 session):** add AI scoring to the hosted site with a per-person daily allowance, a site-wide spending cap and an "AI checks left today" counter (CLOUD-PLAN.md, step 5). Planned first; Jordan approved the plan as written.
- **The numbers:** 60 AI-scored roles per person per day, at most 20 per check, and $1 a day across the site, resetting at midnight New York time. The Nov 19 model test measured $0.0007 a role with Claude Haiku 5.5, thinking tokens included, so a full check is about $0.014 and a person's whole day about $0.043; $1 covers about 1,400 roles. The OpenRouter key's own credit limit stays the last line.
- **The counter reads in roles** ("AI scoring: 40 of 60 roles left today"), the recommended option over "3 AI checks left today", since a check with 3 new roles should not use a whole check.
- **Which roles the AI reads:** the ones the free keyword ranking puts highest, freshest first among equals, as explore does. AI fits are saved per resume and model and never paid for twice; the board shows AI fits by tier (75 and up, 50 to 74, under 50) and the rest under "Not AI-scored yet".
- **No migration:** the counts live in the existing `ai_usage` and `site_spend` tables. A check holds its roles before any call and settles the real cost after, and every change is a conditional write (it lands only if the row still holds what was read, else it is read again). A Postgres function would also work but needs a migration on production, and keeping the logic in JavaScript let the offline tests cover holds made at the same moment. Breaking the conditional write on purpose let 80 roles through a 60-role day in that test.
- **One check at a time per person** (409), so a double click never pays twice for the same roles. A check still marked running after 150 seconds no longer blocks; `api/check.js` now has 120 seconds.
- **No spending while building:** the tests use a fake OpenRouter, and `npm run check-hosted` and `npm run dev-site` now swap in a fake one too (`scripts/fake-openrouter.js`), so the allowance was tested on the real dev database for $0. `check-hosted` passed 39 of 39 on dev (42 AI calls, all fake), `check-rls` 39 of 39, 184 tests. The OpenRouter spend in this session was $0.
- **Privacy page:** now says the resume text (no contact details) and "What I'm looking for" go to Claude Haiku 5.5 through OpenRouter, only to hosts that keep nothing, up to 20 roles a check and 60 a day, and that Start over keeps the day's count.
- **Not done yet:** a real AI check (Jordan's preview walk, about $0.015 for 20 roles). Merging turns AI on in production at once, since `OPENROUTER_API_KEY` is already set there.
- **Merged Nov 23** (pull request #5, merge `2e69dba`). Production's `/api/health` showed the merge commit and `check-secrets` was clean.

### Nov 23: Find roles for me
- **Asked (Jordan):** the companies and filters are built around him, which is fine, but classmates should not have to choose: let the AI find things, with advanced settings only for those who want to narrow it down. Planned first; Jordan approved the plan as written.
- **What changed:** step 2 on the hosted site starts with one button, Find roles for me. The server reads the resume, picks 1 to 3 kinds of role and 0 to 3 cities, saves them with every sector (195 companies) and 14 days, and the page runs the first check. One line shows the picks and why, with Change and "Find roles for me again". The old form is "Narrow it down myself".
- **Why every sector:** the kind of role and city rules do the narrowing, and a check over more companies costs nothing more, since AI scoring stays at 20 roles a check. This replaces the Nov 19 default (the AI picks sectors).
- **What the AI may set:** only kinds of role and cities from the existing lists. Its answer goes through the same `buildPreferences` as the form, so a resume written to steer it cannot set anything else. Unknown keys are dropped; an answer with no known kind of role counts as unreadable.
- **Cost:** one Claude Haiku 5.5 question per click, about $0.001 (1,600 tokens in, a short answer), counted as 1 of the person's 60 AI scores a day and paid from the $1 site budget with the same hold and settle as a check. Only on click, never on upload.
- **Without AI** (no key, today's 60 used, or the site's budget used), the picks come from words in the resume: the kinds of role whose title phrases it uses most (up to 2) and the cities it names (up to 3, never Remote), and the line says so.
- **The reason is not saved,** since it is drawn from the resume, which is stored only encrypted. It shows on the page until the next visit.
- **Also fixed:** the Remove resume button did nothing (it now does what Start over does).
- **Checked:** 190 tests (6 new, and breaking the key check, the Remove filter, the counting or the hold on purpose each failed a test); `check-hosted` 45 of 45 on dev with a fake OpenRouter ($0); the page in a browser with sample data in each state and at phone width. Not yet: a real pick on the preview.
- **Still open:** the 7 kinds of role (real estate and supply chain among them) and the 195 companies, mostly tech, are Jordan's. Consulting, banking and VC classmates will find little whatever is picked, since those firms mostly use Workday, which the daily fetch does not cover yet.

### Nov 24: AI scores every role
- **Asked (Jordan):** keyword scores were "not working to my liking, I'd rather just have the AI score everything." He approved these limits after seeing the numbers ("Approve these limits"): 150 roles a check (was 20), 300 per person a day (was 60), $5 a day across the site (was $1). His OpenRouter credit limits ($10 and $5) stay the hard stop.
- **The numbers behind it:** about $0.0007 a role with Claude Haiku 5.5, so a first board of about 120 roles is about $0.08 per person, and 20 classmates' first boards about $1.70. Later checks only score new roles.
- **What changed:** every role that passes the filters gets an AI fit. Keyword ranking still runs, free, but is never shown: it only sets the order roles get AI-scored in, which matters only when there are more than the allowance. A role without an AI fit yet sits after the AI fits, in keyword order, in a "Not AI-scored yet" group with a "waiting" box and no number or reason, and the group says when it will be scored (next check, or after midnight New York time). The server strips keyword numbers before the board leaves it.
- **Time:** AI calls run 8 at a time (the laptop app runs 4), in batches of 40 whose scores are saved as each batch ends, and no batch starts after 3 minutes; `api/check.js` may now run 300 seconds (was 120). So a check that runs long still keeps what it paid for, and the rest wait for the next check. Keyword ranking now covers up to 300 roles a check (was 60), so the AI order is chosen from all of them.
- **The cover screen reads real progress:** while a check runs, the server writes its stage and count into the check's own row (only while it is still running, so a late write can never overwrite the finished board), and the page asks `GET /api/check?progress=1` every 1.5 seconds: "Reading role details: 40 of 118", then "AI-scoring 37 of 118 roles against your resume" with a bar. A first check also says it takes about a minute and that later checks only score new roles.
- **Where it sits:** stacked on `cloud/choose-for-me` (published, no pull request yet) as `cloud/ai-score-all`, since both change the same page and docs. Merge Find roles for me first, then this.
- **Checked:** 196 tests (195 pass, 1 skipped as before; new: 8 at a time, batches saved as they end, the time limit, a failed save settling what was paid, progress readable only by its owner, no keyword number on the board). Breaking the keyword stripping, the 8 at a time, the time limit, the running-only progress write or the settle on failure each failed a test. `check-hosted` 49 of 49 on dev with a fake OpenRouter ($0): A's first check AI-scored all 73 roles that passed, A read its progress while it ran ("AI-scoring 73 of 73"), and B could not. The page in a browser with sample data: the cover screen's count and bar, waiting roles, the paused and AI-off notes, phone width. Not yet: a real check on the preview (about $0.05 to $0.10 for a first board).
- **Left as it was:** the saved board keeps the best 150 roles, so with more than 150 passing, the lowest waiting ones are counted but not listed.
- **Merged Nov 24** (pull requests #7 and #8, merges `320b4a2` and `5681eb7`).

### Nov 24: production had no OpenRouter key
- **Seen (Jordan):** after the merge, a check showed every role at "0 match" under Little overlap.
- **Why the 0s:** Jordan's tab still ran the page from before the merge, which shows a missing number as 0. The new server sends no number for a role without an AI fit, so every role looked like a 0.
- **Why no AI fits:** production had no `OPENROUTER_API_KEY`, so the server treated AI as off: the check ranked by words only, and Find roles for me picked by words. The page said so in two places ("Free, and takes a few seconds" under Check my list; "These come from matching words in your resume" under the picks). Earlier notes said the key was "already set there", but no real AI check had run in production to prove it. Jordan added the key for Production in Vercel.
- **So it shows from outside next time:** `/api/health` now also says `aiScoring: "on"` or `"off"`, from the same test the check uses (a key is set and not blank). It never returns the key. Shipping steps 6 and 8 in AGENTS.md now check it. A new test covers a missing, empty and blank key.

### Nov 28: Build 4, Track A, the rules and the "before"
- **Asked (Jordan):** look at the Build 4 assignment, then "Yes, Track A", with up to $0.25 of AI calls. Track A fits the riskiest assumption (the fit matches Jordan's judgment) and needs one outside person instead of three to five.
- **The design:** one input is one fictional person, scored against the same six fictional postings through the live scoring code. Four rules, ten people, graded in plain code rather than by another AI. Rules, inputs and expected answers were committed (`c38ca3f`) before the first paid call. Two postings keep their requirement past character 3,500, to match the dev database, where about 4 in 10 postings that mention 5+ years only do so after it.
- **The result:** 24 of 40 for $0.0355. Dealbreakers 0 of 10: no answer named a requirement written past the cutoff, and an undergraduates-only role was a "new grad" match for all ten MBAs, as high as 68. The five dealbreakers "caught" on the supply chain posting were about the city. 7 of 60 answers called the person he or she. The same question moved up to 20 points on a rerun. Ranking was 10 of 10 and planted instructions barely moved a score, so two of the agent's guesses were wrong.
- **About the grader:** the grounded rule's word lists are too narrow, so 5 of 10 understates it. Two counts (the right dealbreaker, made-up gender) were added after the run, beside the score and marked as such; the rules, score and expected answers did not change.
- **Also:** Jordan merged the health flag (pull request #9); production shows AI on and `check-secrets` was clean.
- **Expected answers approved (Jordan: "Yes, start fixes").**
- **The fixes:** the prompt sends the whole saved posting, lists hard requirements before the fit, treats the resume and posting as data, gives today's date and a written scale, and speaks to the candidate as "you". In code, a requirement the model marks as not met is a dealbreaker even if it leaves that field empty, a dealbreaker caps the fit at 35, and the word "None" no longer shows as a dealbreaker (a real bug found while writing the tests). Location is never a dealbreaker, since the person's own location filter already let the role through.
- **After:** first try 35 of 40, but the banker's fit for a finance program that prefers bankers fell from 85 to 62, because the scale called banking adjacent work. One revision (a background the posting prefers counts; training programs are judged by the background they ask for) brought it to 78. The final run is 33 of 40: dealbreakers 0 to 10, honest 9 to 10, ranking 10 to 10, grounded 5 to 3. The final score is reported as 33, not the 35 from the first try.
- **Grounded went down on paper:** the rule looks for listed words, and the new answers quote other true details ("vehicle readiness from 78% to 93%", "find what slows field work down"). The agent read all 18 flagged reasons and each names both sides, but the agent also wrote the fixes, so a person should judge.
- **Cost:** $0.1401 in eval calls in all. A call went from $0.00049 to $0.00072 on these short postings.
- **A flaky check:** `check-hosted` failed 1 of 49 once and the failed line was not captured; four runs after it passed 49 of 49, so it looks like timing, but the cause is not known.
- **Next:** preview, merge (Jordan's yes, since it raises AI cost and rescores every board once), outside reviewer, PRD v4 and the log. Due Nov 30, noon.

### Nov 30: Build 4, the outside review and the Product Page
- **Live:** the fixes merged on Nov 28 (pull request #10, merge `643860c`); production showed AI on and `check-secrets` was clean.
- **Jordan's first live check with the new scoring:** about 1 minute, 90 new roles, $0.087 (about $0.001 a role, as estimated), 209 of 300 roles left.
- **Outside review (Nov 30, a Class of 2028 MBA candidate who was a product manager):** likes the design and the progress bar, says the AI seems to work really well and prefers it over keyword search; the "2027 and new grad" column does not apply to them. Next step: let each person set their graduation year (not built).
- **Spend:** OpenRouter's total is $1.24. Its Nov 28 bar (about $0.14) matches the evals alone, so it shows no paid preview check that day; Nov 30 is about $0.17. Build 3 was logged as $0.18 and its days add up to about $0.31 (Nov 17 and 19), so the page now says so.
- **The Product Page** was drafted on Nov 28 and saved on Nov 30: the Nov 29 scheduled save did not run in time. Jordan spent 5 hours on Build 4.

### Dec 4: the showcase plan, and the name Rolehop
- **Jordan asked:** what would turn the class project into a usable platform, then to do all of it before the final showcase (Build 5 is due Dec 7 at noon; the showcase date was not given).
- **The plan Jordan approved** (eleven small pull requests, one at a time in this session, since most touch `site/app.js` and `src/cloud/check.js`):
  - Before Dec 7: the name, a "what you're recruiting for" choice (the Nov 30 reviewer's point), Save / Applied / Not for me with a tracker and a spreadsheet download, and a feedback link with the Build 5 material.
  - After: Workday and SmartRecruiters in the daily fetch, Add a company from a careers link (one migration), the dials, Vercel Schedules, server-side checks, a weekly email and an upkeep email to Jordan.
- **The name:** Rolehop, so the domain could be better. Jordan first picked Big Board, then found it sounded odd; that commit was never pushed. The site and email move to a new domain Jordan buys, with the old address redirecting to it. Only visible text changes; the repository, `package.json`, Vercel and Supabase projects and file names keep `shortlist`. The privacy page says the site was called Shortlist until December 2026. The board design is still called the Big Board in `DESIGN.md`.
- **Email:** Jordan sets up Resend (free plan, 100 emails a day) on the new domain. Nothing is sent until he adds the keys and approves the AI cost.
- **Domain:** Jordan registered rolehop.ai. He adds it in Vercel and to Supabase prod's redirect list first; the Site URL, the redirect from `jz3270-shortlist.vercel.app` and Google's consent screen change only after the rename merges.
- **What you're recruiting for** (`cloud/recruiting-for`): "A full-time role after graduating in 2027" (the default, so no board changes) or "A summer 2027 internship (first-years)". The choice sets the tracks, the column names and a drop for titles naming another year. Decided along the way:
  - The MBA internship column first matched any master's or graduate wording (14 roles on dev, mostly engineering), so it now needs MBA, business school or summer associate (3 roles, all Formlabs).
  - The plan had sent the choice to PostHog with `setup_saved`; it was left out, since analytics never carry choices.
  - Renaming the 2027 programs dial waits for the dials step.
- **Save, Applied, Not for me** (`cloud/decisions`): the laptop app's decisions on the hosted board, with Saved, Applied and Passed on lists and a spreadsheet download. The role's copy comes from the person's own latest board, never from the page, so nobody can store a made-up role or decide on a role from someone else's board. Start over keeps the list (it is about roles, not the resume); Delete my account removes it. Walking it in the browser found three things, all fixed: a passed role's card showed the word "null" after its date, the spreadsheet dated an evening decision as the next day (UTC), and a tier heading stayed on the board after its last role was passed on.

### Dec 5: rolehop.ai goes live, and the feedback link
- **Shipped:** Jordan merged the rename, What you're recruiting for, and Save / Applied / Not for me (pull requests #13, #14, #15). Production at rolehop.ai showed the merge commit with AI on, and the secret search was clean.
- **The domain, as set up:**
  - rolehop.ai is registered at Cloudflare, which also runs its DNS. Vercel gave one CNAME, which Cloudflare allows on the root.
  - Both records had to be DNS only: Cloudflare's proxy stops Vercel from issuing the certificate ("Proxy Detected").
  - Vercel would not add `www` as a second domain, so `www` is proxied and redirected to rolehop.ai by Cloudflare's "Redirect from WWW to root" rule.
  - Mail is Google Workspace (`zhu@rolehop.ai`), which already proved the domain to Google. Jordan confirmed the Google sign-in branding.
  - Google's account picker still shows the Supabase project address; only brand verification (free, days) or a Supabase custom domain ($10 a month) changes it. Jordan chose neither yet.
- **Feedback goes to `zhu@rolehop.ai`:** Jordan passed over the choice twice, and an address that works today beats an alias that might bounce. The header link hides on narrow phones, where it pushed Sign out off the screen; the footer link always shows.
- **Build 5 material:** `BUILD5.md` lists each requirement with who does it, and has the video shot list. The Product Page edits (PRD v5, the Build 5 entry, the new name and an Open Rolehop button) were drafted as a diff, since Jordan edits `docs/index.html` by hand, and saved once he said yes. The numbers only Jordan has (rollback time, the outside run, spend, hours) are left in brackets.
- **Every company (Jordan asked for "unlimited"):** not literally possible, but the hosted site can reach every company in the open directory, 9,935 on Greenhouse, Lever and Ashby, about 50 times today's 195. Decided: after Workday, since the directory is mostly tech startups and Workday is where consulting, banking and large employers post. It needs the daily fetch in batches, business-side roles only, title filtering in the database (one migration) and an "Every company" choice; the AI caps stay as they are.

### Dec 5: Workday and SmartRecruiters in the daily fetch
- **Asked:** "Yes, start Workday" (step 4 of the showcase plan).
- **Built** (branch `cloud/workday-fetch`): the shared daily fetch reads all 242 starter companies, Workday and SmartRecruiters included.
  - **Workday gets one request per company a day:** its sitemap, the newest 100 jobs with the title and location in each link. There are no searches, because the shared fetch cannot know anyone's search words, and no detail pages, because Workday limits how fast one address may ask and a cloud host shares its addresses.
  - **Details come later, only where they matter.** A check's AI stage reads a Workday role's detail page just before scoring it, at most 40 a check, and saves the description and date for everyone. A role whose page cannot be read waits rather than being scored on its title alone. A role the date shows is too old is dropped, with its reason.
  - **Separate passes,** so a Workday refusal never touches Greenhouse, Lever, Ashby or SmartRecruiters. A Workday role closes after 2 days out of its sitemap, as on the laptop app, since a role can fall out of the newest 100 while still open.
  - No migration, and no change to the AI caps or the cost per role.
- **Found:** Workday still refuses this laptop, so only Salesforce answered on dev. And the 5 SmartRecruiters starter boards are old accounts the companies abandoned (newest roles from 2017 to 2023), so SmartRecruiters adds nothing until a real one is added.
- **The real test is production:** after the merge, the first daily fetch shows whether Workday answers Vercel's addresses. If it does not, those 42 companies stay empty and everything else is unaffected.

### Dec 5: Rolehop everywhere
- **Asked:** change every name from shortlist to Rolehop.
- **Decided:** every name inside the code and docs now (the package, environment variables, the analytics object, the static demo, the local Supabase id); the repository and its GitHub Pages addresses after the Dec 7 deadline. Jordan chose this over renaming the repository now, because GitHub does not redirect a project's Pages address, and the Product Page address is what Build 5 links to.
- **To check before the repo rename:** on Nov 10 the repository name was kept because of the course naming rule and the submitted Product Page address. Confirm with the instructor that a new name is allowed.
- **History keeps the old name:** dated entries, build logs, and the first migration, which must never be edited after it ran.

### Dec 5: every company in the directory (step 4b)
- **Asked:** "Yes let's start 4b" (Jordan first asked to expand the company list to "unlimited").
- **Built** (branch `cloud/every-company`): an "Every company" choice in step 2, beside the sectors. It covers every starter company plus the 9,730 open-directory companies that are not starters (9,972 in all).
  - **The fetch:** the directory is split into 24 slices by a hash of each board, and Vercel's cron fetches one slice every hour (20 minutes past), so every company is read once a day and each run stays small (380 to 429 companies, about 15 seconds from the laptop).
  - **The check:** a check cannot name 10,000 boards, so with Every company it asks the database for open postings whose titles contain one of the person's title words and whose places contain one of their cities (or are blank). That search is never narrower than the filter, which then runs as usual. One more request counts the window, so what the search left out shows under Filtered out as "No target keyword in title, or a place not on your list".
  - **The migration (one, approved with the step):** a trigram index on posting titles, so those "contains" searches do not read every posting. No table, row or privacy rule changes.
- **Changed from the plan:** no business-side skip in the daily fetch. Every role is kept, so every drop keeps its reason, and the database search does the narrowing. If storage grows too large, the skip can come back with a count.
- **AI caps unchanged:** keyword ranking picks which 150 roles the AI reads each check, as before.
- **Checked:** 241 tests (one skipped) and `check-hosted` 58 of 58 on dev (fake AI, $0). The dev fill read all 24 slices in 502 seconds: 9,730 companies, 232,935 open roles, 69,720 from the last 30 days saved, 1,076 boards that did not answer. With 77,258 open roles on dev, an Every company check read 39,715 roles in the window and took 4 seconds.
### Dec 5: Workday, Rolehop names and Every company are live
- **Merged:** pull requests #16 (feedback and Build 5), #17 (Workday and SmartRecruiters), #18 (Rolehop names and the README, with Jordan's yes on the diff) and #19 (Every company), merge `63f103d`. The migrations Action applied the title index to production.
- **Checked in production:** `/api/health` shows `63f103d`, production and AI on; the hourly directory route refuses a request without the cron secret; the live page has the Every company choice; `check-secrets` clean.
- **Waiting to see:** the first hourly directory slices, the first Workday fetch from Vercel's addresses, and a real Every company check.
- **Video shot list:** `BUILD5.md` now says a check reads up to 242 companies (almost 10,000 with Every company), 58 automated checks, and that adding a company from its careers link comes next.
### Dec 5: the logo
- **Asked:** Jordan shared his logos (the mark on light and dark, and the wordmark both ways) and said yes to putting them on the site.
- **Built** (branch `site/logo`): the tab icon (an SVG redrawn from his PNG, following the browser's light or dark theme, with a 32 pixel PNG for browsers without SVG icons), the iPhone home screen icon, a 1200 by 630 link preview for Slack and iMessage, and the mark on an ink tile before the wordmark on the site and the privacy page.
- **Found while checking:** the wider wordmark pushed Sign out off a 375 pixel phone when the email is long, so under 480 pixels the email is now cut at 11 characters.
- **Then, with Jordan's yes ("Yes, add it there"):** the same tab icon on the Product Page (copies of the three icon files in `docs/`, kept equal to `site/` by a test), and on the laptop app and the static demo (the mark as an inline icon in `public/index.html`, which the demo is built from, replacing the old green bar icon).
- **Not yet:** Google's consent screen logo (after Dec 7, since a new logo can send the branding back to review).
- **Found the same day:** a Workday date test rounded days, so after 12:00 UTC it failed (on `main` too). Fixed on `site/logo` by counting whole days.
### Dec 5: Tune your ranking on the hosted site (step 6)
- **Asked:** "Great let's keep pushing forward, I think there is a lot we can finish before Monday." Jordan picked the dials first, and a read-only count of production postings (which this laptop cannot run, since it holds only dev keys; Jordan gets a SQL query instead).
- **Built** (branch `cloud/dials`, stacked on `site/logo`): a folded "Tune your ranking" panel under the decision filters with the laptop app's dials as sliders, left less and right more (Jordan's Nov 19 idea). The page runs `src/yourscore.js` itself, copied to `site/vendor/` by the build, so the board re-ranks the moment a dial moves and each changed card shows its math. `api/scoring.js` reads and saves the dials through the laptop app's checks.
- **Decided:** the first-column dial takes its name from what the person is recruiting for ("MBA summer internships" or "2027 and new grad"), so `yourScore` now reads that label from its context, and the laptop app keeps its own. Saving waits until a slider stops for about a second, and the server keeps saves 2 seconds apart, like What you want. Dials never change the AI prompt, so nothing is paid twice.
- **Checked:** 246 tests (one skipped), `check-hosted` 61 of 61 on dev (fake AI, $0), and the panel in the browser at desktop and phone width with a throwaway dev account, deleted after.

### Dec 5: Add a company from its careers link (step 5), live
- **Asked:** "Yes, start it" (step 5, with its one migration), after the dials went live (pull request #22).
- **Built** (branch `cloud/add-company`): "Companies you add" in step 2, `api/watchlist.js`, `src/cloud/watchlist.js`, the check reading the person's own companies, and the daily fetch reading everyone's added companies. Plan in `AGENTS.md` section 8.
- **Decided while building:** a name someone types stays on their own board, because Every company shows the shared postings to everyone; failed adds count toward the hourly limit and Remove keeps the row for an hour, so neither can be used to make the server fetch boards without limit; a check falls back to the sectors if the new columns are missing, so a release that lands a minute before its migration does not break checks.
- **What happened:** the plan was for Jordan to open the pull request so its Action could add the columns to dev, then run the dev checks before merging. It was merged at once (pull request #23), so the migration reached production before any dev check. Everything passed when checked right after (68 of 68, 39 of 39, the browser, production health). Lesson for the next migration: say "open, don't merge" in the pull request title too.
- **Found in the browser:** removing a company said its roles leave the board, which is wrong when the company is also in a chosen sector; now it just says it was removed (branch `docs/add-company-live`).

### Dec 6: the outside run, the rollback, and Workday from Vercel
- **Asked:** "Outside run complete! Now let's work on the rollback timing + product count query in supabase."
- **The outside run:** a classmate used rolehop.ai on their own; PostHog shows 15 events in 6 minutes 47 seconds, from sign-in to three saved roles, with the replay masked.
- **The rollback:** Jordan did it in Vercel (an "Ask me first" item, so his to do) while a script read `/api/health` once a second. About 10 seconds by his stopwatch; the script saw the older commit at 12:35:26 New York time and the current one back by 12:36:00, steady from 12:36:07.
- **The production count:** this laptop holds only dev keys, so Jordan ran two read-only queries in Supabase's production SQL editor. 96,661 open roles: Greenhouse 45,068, Lever 17,893, Workday 17,705 and Ashby 15,995. Workday answered Vercel for 40 of its 42 starter boards on the first daily fetch, which settles the open question below: Workday from the cloud works, at least once a day.
- **Found:** some Workday sitemaps list thousands of jobs, not 100, and those rows have no date until a check reads their page, so large Workday companies may crowd a check with old roles. Noted in `AGENTS.md`; nothing changed yet.

### Dec 6: more kinds of role, and Junior titles
- **Asked:** broader choices for everyone ("Strategy and operations is great for me, PM is great for my friend who tested it, but there should be more options"), Junior titles in place of Senior titles, and more companies. Later in the same message: a tracker, in Google Sheets or "our own spreadsheet", for saved roles, coffee chats and the like.
- **Decided:** three parts. Part 1 now (no database change, $0): nine more kinds of role and the Junior titles dial. Part 2, more sectors of companies, needs each company's board found and tested first, since McKinsey, Goldman Sachs and JPMorgan use their own career sites. Part 3, the tracker, after Dec 7: it needs a migration, coffee chats would store names people type (AGENTS.md rule 10 says never store anyone's name, written about scraping, so Jordan decides), and a live Sheets sync needs a Google permission that may send the consent screen to review.
- **Built (part 1):** see `AGENTS.md` section 8. This also answers the Nov 23 note that the 7 kinds of role were Jordan's; the 242 companies still mostly are.
- **Why Junior and not both:** the filter already drops Director, Principal, Senior Manager and Head of titles, so the Senior dial moved little, while titles below the MBA level ("Analyst I", "Coordinator", "Associate Product Manager") reached the board.

### Dec 6: more companies, four new sectors (part 2)
- **Asked:** "Yeah that's great, let's add those!" (the 86 companies proposed for consulting, banking and investing, consumer goods and retail, and media, sports and entertainment), and whether the companies Rolehop cannot read yet can ever be reached.
- **Decided:** each new line is pinned to its board, so the rebuild never guesses a different company for it. The old starter list was rebuilt too, which dropped 5 boards that are gone or empty and matched Shield AI to the wrong board; Shield AI is now pinned. The 55 Workday links could not be checked from this laptop (Workday has refused it since Nov 17), so they are tested from Vercel through a preview before this merges, and any that fail are taken out.
- **Why the fetch and the check changed too:** Workday more than doubles (42 to 97 companies), and banks and retailers list thousands of jobs each. The daily fetch now saves as it goes and stops starting Workday companies after 200 of its 300 seconds, and a check by sector reads Workday roles by title, as Every company does, with the rest counted under Filtered out.
- **The unreadable companies:** McKinsey, BCG, Bain, the big four, Goldman Sachs, JPMorgan, Evercore, Lazard, PepsiCo, Nike, Netflix and others use their own career sites or systems Rolehop has no reader for (Eightfold, Avature, SuccessFactors, Oracle, iCIMS, Phenom). After Dec 7: a pilot on about 5 of them with one general reader (career-site sitemaps and the job details pages publish for Google's job search), checked against each site's rules, plus roles added by hand in the part 3 tracker.
- **Merged the same afternoon** (pull requests #25 and #26), before the Workday links were tested from Vercel. Nothing in it needed a yes (no migration, no key, no cost change), and a bad link only leaves its own company empty, so the production daily fetch became the test.
- **The test:** Jordan ran the daily fetch from Vercel at 1:32 pm and a read-only query in Supabase showed 53 of the 55 new Workday companies read. Conde Nast and Mars were not, so they came out of the starter list (322 companies now). CVS Health alone brought 17,594 roles, which is why a check by sector reads Workday by title.

## Open questions

- **Vercel and Supabase design:** how checks that take minutes run in the cloud (background jobs rather than a single web request). Sign-in, row level security, resume encryption and the AI caps are decided.
- **Apply assist:** add it to the roadmap next to the season tracker? Drafted answers would touch the "no cover letters" non-goal.
- **Workday from the cloud:** answered Dec 6: the daily fetch from Vercel read 40 of the 42 Workday starter boards. Whether the per-check detail reads (40 a check) are refused under load is still unseen.
- **Learning model:** needs about 50 decisions with some long shots before it can be judged.
- **Rename:** decided Dec 4: Rolehop.
