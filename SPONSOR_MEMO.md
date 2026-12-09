# Sponsor Memo: Invest, Maintain, or Sunset

**Product:** Rolehop ([rolehop.ai](https://rolehop.ai))  
**Builder:** Jordan Zhu, Pod 9  
**Date:** December [__], 2026

---

## 1. Executive Call: `INVEST`

I recommend investing in Rolehop for another 30 days, with the time going to accuracy rather than new features. While usage is still small, Rolehop is the only job search project in this year's showcase that finds open roles instead of starting from one a student already has. A first board of 150 AI-scored roles also costs about 15 cents, so the open question is accuracy, not cost.

---

## 2. Real Usage & Evidence

- **Users & sessions (with PostHog evidence):** Since launch, PostHog counts [__] unique visitors, [__] sign-ins (workflow starts) and [__] finished checks (completions), [__] of them on demo day. A classmate's unassisted run on December 6 lasted 6 minutes 47 seconds across 15 events, from sign-in and a resume upload through two checks and three saved roles.
- **What worked in their hands:** The masked replay shows that classmate reaching a ranked board with no help, which suggests the core loop is clear. A Wharton first-year who tested the live site on November 30 said the AI scoring worked well.
- **Where they got stuck or what broke:** The same tester noted that a "2027 and new grad" column means little to a Class of 2028 student, so I added a summer internship choice. On my own 41 decisions, the AI fit only somewhat predicts what I save (AUC 0.60, where 0.50 is a coin flip).

---

## 3. Total Cost of Ownership (TCO) & Unit Economics

| Cost Category | Actual Spend | Notes |
| :--- | :--- | :--- |
| **Coding Agent / Build Tokens** | `$0` added | Claude Code on my existing subscription: about 3.4M output and 14.2M input tokens since Nov 10, plus 980M re-read from cache |
| **Runtime Inference / API Calls** | `$1.49` through Dec 6, plus `$[__]` on demo day | Avg `$0.09 to $0.15` per first board, about $0.001 a role |
| **Hosting & Infrastructure** | `$[__]` | Vercel Pro, Supabase Pro, the domain and its email; PostHog is free |
| **Builder Hours** | `[__] hrs` | 24 to 26 through Build 5, plus demo week |
| **Total Sprint Cost** | **`$[__]` + `[__] hrs`** | |

Hosting is most of the bill, since 100 students' first boards would cost only $9 to $15 in scoring.

---

## 4. What Broke (and How You Recovered)

Most failures were in the plumbing around the AI rather than the AI itself. On November 17, 28 of 38 Workday companies failed, and counting the responses showed that 372 of 384 requests were refused as "too many requests." Pacing the requests and reading each company's sitemap first fixed it, and on December 6 the cloud fetch read 40 of 42. On November 24, every role on my board showed "0 match," and the page's own copy revealed that production had no OpenRouter key, so the health check now shows whether AI is on after every release. The evals caught the key model failure: the AI named 0 of 19 hard requirements, because the prompt cut each posting at 3,500 characters. Sending the whole posting and checking requirements first raised the score from 24 to 33 of 40. Lastly, the agent once pushed a database change straight to production, which caused no harm but became a rule it now follows.

---

## 5. Risks & Next 30 Days

The largest operational risk is the data. A December 8 health check found roles from boards that stopped answering still marked open, Workday roles with no date, and half of an emoji that stopped about 400 companies from saving (fixed, waiting to merge). Resumes are encrypted, row level security is checked by 39 automated tests and keys stay on the server, although `main` still has no branch protection. AI is capped at 150 roles a check, 300 a person a day and $5 a day for the site, so hosting is the cost to watch.

Over the next 30 days, the first week restores the $5 budget and cleans the postings. The second reads each posting's hard requirements once for everyone, so the free filter can drop a role that asks for "5+ years" before anyone pays to score it. In the third, I will test Haiku with less hidden thinking against the evals, and in the fourth, ask ten off-cycle classmates for ten decisions each. I will move Rolehop to Maintain on January 8 unless [20] people have finished a check and the AI fit reaches an AUC of 0.65 on at least 100 decisions.
