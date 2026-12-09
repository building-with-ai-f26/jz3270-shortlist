# Sponsor Memo: Invest, Maintain, or Sunset

**Product:** Rolehop ([rolehop.ai](https://rolehop.ai))  
**Builder:** Jordan Zhu, Pod 9  
**Date:** December 8, 2026

---

## 1. Executive Call: `INVEST`

I recommend investing in Rolehop for another 30 days, with the time going to accuracy rather than new features. While usage is still small, Rolehop is the only job search project in this year's showcase that finds open roles instead of starting from one a student already has. A first board of 150 AI-scored roles also costs about 15 cents, so the open question is accuracy, not cost.

---

## 2. Real Usage & Evidence

- **Users & sessions (with PostHog evidence):** Since launch, PostHog counts 77 unique visitors and 129 sessions averaging 7 minutes 11 seconds, including the Product Page, the live demo and my own visits. They started the workflow with a sign-in roughly 47 times and finished a check roughly 37 times. A classmate's unassisted run on December 6 lasted 6 minutes 47 seconds across 15 events, from a resume upload through two checks and three saved roles.
- **What worked in their hands:** The masked replay shows that classmate reaching a ranked board with no help, which suggests the core loop is clear. A Wharton first-year who tested the live site on November 30 said the AI scoring worked well.
- **Where they got stuck or what broke:** The same tester noted that a "2027 and new grad" column means little to a Class of 2028 student, so I added a summer internship choice. Not for me was pressed roughly 30 times, the only decision in the top six events, which suggests the board still shows many roles people do not want. On my own 41 decisions, the AI fit only somewhat predicts what I save (AUC 0.60, where 0.50 is a coin flip).

---

## 3. Total Cost of Ownership (TCO) & Unit Economics

| Cost Category | Actual Spend | Notes |
| :--- | :--- | :--- |
| **Coding Agent / Build Tokens** | `$0` added | Claude Code on my existing subscription: about 3.4M output and 14.2M input tokens since Nov 10 |
| **Runtime Inference / API Calls** | `$2.06` | 2,640 OpenRouter calls, about $0.0008 each; avg `$0.09 to $0.15` per first board |
| **Hosting & Infrastructure** | `about $55` a month | Vercel Pro $20, Supabase Pro $25 and $10 for the dev database, at list price; both already paid for other projects |
| **Builder Hours** | `28 to 31 hrs` | 24 to 26 across Builds 1 to 5, plus 4 to 5 for the live demo and demo day |
| **Total Sprint Cost** | **`about $57` + `28 to 31 hrs`** | All AI spend plus one month of hosting, before the domain and email |

The AI cost $2.06 across the whole sprint. That is less than 4% of a single month of hosting, and 100 students' first boards would add only $9 to $15.

---

## 4. What Broke (and How You Recovered)

Most failures were in the plumbing around the AI rather than the AI itself. On November 17, 28 of 38 Workday companies failed, and counting the responses showed that 372 of 384 requests were refused as "too many requests." Pacing the requests and reading each company's sitemap first fixed it, and on December 6 the cloud fetch read 40 of 42. On November 24, every role on my board showed "0 match," and the page's own copy revealed that production had no OpenRouter key, so the health check now reports whether AI is on. The evals caught the key model failure: the AI named 0 of 19 hard requirements, because the prompt cut each posting at 3,500 characters. Sending the whole posting and checking requirements first raised the score from 24 to 33 of 40. Lastly, the agent once pushed a database change straight to production, which caused no harm but is now a written rule.

---

## 5. Risks & Next 30 Days

The largest operational risk is the data. A December 8 health check found roles from boards that stopped answering still marked open, Workday roles with no date, and half of an emoji that stopped about 400 companies from saving (fixed, waiting to merge). Resumes are encrypted, row level security is checked by 39 automated tests and keys stay on the server, although `main` still has no branch protection. AI is capped at 150 roles a check, 300 a person a day and $5 a day for the site, so hosting is the cost to watch.

Over the next 30 days, the first week restores the $5 budget and cleans the postings. The second reads each posting's hard requirements once for everyone, so the free filter can drop a role that asks for "5+ years" before anyone pays to score it. In the third, I will test Haiku with less hidden thinking against the evals, and in the fourth, ask ten off-cycle classmates for ten decisions each. I will move Rolehop to Maintain on January 8 unless 20 people other than me have finished a check and the AI fit reaches an AUC of 0.65 on at least 100 decisions.
