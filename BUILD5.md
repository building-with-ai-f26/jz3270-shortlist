# Build 5: what is done and what is left

Due Monday, December 7, at noon New York time. Live at https://rolehop.ai (merge `2da7831`, Dec 5).

## The requirements

| Build 5 asks for | Where it stands | Who |
| --- | --- | --- |
| The app deployed and linked from the Product Page | Done. Live at rolehop.ai since Dec 5; the old address redirects there, and the Product Page's main button, "Open Rolehop", links to it. | Done |
| Someone else completes the workflow on their own, with PostHog tracking it | Done Dec 6. A classmate signed in and ran the workflow on their own: one PostHog session of 6 minutes 47 seconds and 15 events (`sign_in_started`, `resume_uploaded`, `setup_saved`, `check_run` twice, `role_saved` three times, `dials_saved` three times, `posting_opened`), with the replay masked. | Done |
| Keys only in environment variables, none in browser code or Git history | Done. On Dec 5, `npm run check-secrets` searched 139 tracked files, 39,929 lines of history and 14 live pages and scripts (rolehop.ai included) and found nothing. | Done |
| An AI spending cap | Done, in code: 150 roles a check, 300 a person a day, $5 a day across the site (`src/cloud/allowance.js`). Each OpenRouter key also has a credit limit (set Nov 22). | Done |
| Find the build and runtime logs | Done Dec 6. Screenshots of the deploy log (commit `f9c1a89`) and production runtime logs are in the Build 5 log on the Product Page. | Done |
| Roll back a release in under 2 minutes | Done Dec 6, in about 10 seconds. See "Rollback" below. | Done |
| A 2-minute video on the Product Page | Done Dec 6, on Google Drive (https://drive.google.com/file/d/1uygeWjuRtEB6a-ioNK5ORIYJ4VqUOltE/view?usp=sharing), linked in the Showcase, the Build 5 log and the README. Recorded on rolehop.ai with the fictional Taylor Brooks resume. | Done |
| The PRD and the Build 5 log | Done Dec 6. PRD v5 and the Build 5 entry in `docs/index.html`, with the cost and time (about $0.25, 5 to 6 hours), the log and PostHog screenshots, and the video link. | Done |

## The outside run

1. Ask a classmate who has not used Rolehop to open https://rolehop.ai on their own laptop or phone, with no help from you.
2. They sign in, upload a resume, use Find roles for me, press Check my list, open a posting and save one role.
3. In PostHog, find their session (Activity, or Session replay; every replay is masked) and the events in order: `sign_in_started`, `resume_uploaded`, `setup_saved`, `check_run`, `posting_opened`, `role_saved`. Screenshot it for the log.

Their first check AI-scores up to 150 roles, about $0.09 to $0.15, inside the caps above.

## Logs

- **Build logs:** Vercel, the project, Deployments, the latest production deployment, Deploy Logs (the build log is under that name now; the deployment's Logs tab is runtime logs from the last 30 minutes only).
- **Runtime logs:** Vercel, the project, Logs. Filter by `/api/check` to see one check's lines. The functions never write resumes or AI prompts to the logs, so a screenshot is safe.

## Rollback (time it)

1. Start a stopwatch. In Vercel, Deployments, open the production deployment before the latest one, and choose Instant Rollback.
2. Open https://rolehop.ai/api/health. When `commit` shows the older commit, stop the stopwatch.
3. Promote the latest deployment again and check that `/api/health` shows it.

**Done Dec 6.** Jordan rolled production back from `2da7831` to `e73ccd3` and timed about 10 seconds from the click to `/api/health` showing the older commit. A script reading `/api/health` once a second saw the switch at 12:35:26 New York time. After the promote, one read about 5 seconds later still showed `e73ccd3` while the change spread, and every read from 12:36:07 showed `2da7831` (20 of 20 in a row).

While a rollback is in place, merges do not go live until a deployment is promoted, so do this when no pull request is waiting. No release since Build 4 changed the database, so rolling back one release is safe for everyone's data.

## The 2-minute video

Record in a clean browser window (about 1280 by 800, no bookmarks bar, notifications off). Use the fictional resume `fixtures/resume-sample.pdf`, never your own. A test Google account keeps your email out of the header. Run one check before recording, so the board already has AI fits, and cut the wait in editing.

| Time | On screen | Say (roughly) |
| --- | --- | --- |
| 0:00 to 0:15 | 12twenty, LinkedIn and three company career pages in tabs | Off-cycle MBA recruiting means checking every company's career page each week, and most roles want a different year, a different degree, or five more years than I have. |
| 0:15 to 0:22 | The Product Page, then Open Rolehop | Rolehop checks the job boards of the companies I care about, cuts the roles that do not fit, and ranks the rest against my resume. |
| 0:22 to 0:40 | Sign in with Google, drop in the resume, choose what you are recruiting for, Find roles for me | Setup is one resume and one choice: a full-time role or a summer internship. The AI reads the resume and picks the kinds of role and cities. |
| 0:40 to 0:50 | Check my list and the progress wheel (sped up) | One check reads up to 322 companies' boards, or over 10,000 with Every company, and has the AI read every role that passes my filters. |
| 0:50 to 1:20 | The board: the counts, a strong fit with its reason and gap, Open posting, a Reach out link, then Save, Applied, and Not for me with a reason | Each role says why it fits and what I am missing, and a requirement I cannot meet always counts against it. |
| 1:20 to 1:30 | Saved, then Download spreadsheet, opened in Google Sheets | Everything I save or apply to becomes a list I can take anywhere. |
| 1:30 to 1:50 | The eval scorecard (24 to 33 of 40), the PostHog funnel from the outside run, `npm test` and `check-hosted` 68 of 68 in the terminal | The AI was tested against ten made-up people with written answers, people other than me use the site, and 68 automated checks run the whole workflow and try to reach other people's data. |
| 1:50 to 2:00 | Companies you add: paste a Workday careers link, then rolehop.ai | And any company on Greenhouse, Lever, Ashby, Workday or SmartRecruiters can be added from its careers link, so classmates can follow the firms they care about. |

Upload it unlisted (YouTube or Loom) and put the link in the Product Page's video line.
