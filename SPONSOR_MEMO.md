# Sponsor Memo: Invest, Maintain, or Sunset

**Product:** Rolehop ([rolehop.ai](https://rolehop.ai)) · **Builder:** Jordan Zhu, Pod 9 · **Date:** December 8, 2026

## 1. Executive Call: INVEST

I recommend investing in Rolehop for another 30 days, spent on accuracy rather than new features. While usage is still small, it is the only job search project in this year's showcase that finds open roles, and a first board costs about 15 cents.

## 2. Real Usage & Evidence

- **Users & sessions (with PostHog evidence):** Since launch, PostHog counts 77 visitors and 129 sessions averaging 7 minutes 11 seconds, counting the Product Page, the live demo and me, with roughly 47 sign-ins (starts) and 37 finished checks (completions).
- **What worked in their hands:** The masked replay shows a classmate reaching a ranked board and saving three roles in under 7 minutes with no help, and a Wharton first-year praised the AI scoring.
- **Where they got stuck or what broke:** That tester found the "2027 and new grad" column meant little to a Class of 2028 student, so I added internships. Not for me was pressed roughly 30 times, and the AI fit only somewhat predicts my own 41 decisions (AUC 0.60, where 0.50 is a coin flip), so too many wrong roles still show.

## 3. Total Cost of Ownership (TCO) & Unit Economics

| Cost Category | Actual Spend | Notes |
| :--- | :--- | :--- |
| **Coding Agent / Build Tokens** | $0 added | 3.4M output, 14.2M input tokens; my subscription |
| **Runtime Inference / API Calls** | $2.06 | 2,640 calls; $0.09 to $0.15 per first board |
| **Hosting & Infrastructure** | About $55 a month | Vercel $20, Supabase $25, $10 for dev (list price) |
| **Builder Hours** | 28 to 31 hrs | 24 to 26 across five builds, plus demo week |
| **Total Sprint Cost** | **About $57 + 28 to 31 hrs** | AI plus one month of hosting, before domain and email |

The AI cost less than 4% of one month of hosting, and 100 students' first boards would add only $9 to $15.

## 4. What Broke (and How You Recovered)

On November 17, 28 of 38 Workday companies failed, and counting the responses showed 372 of 384 requests refused for coming too fast. After I paced them, the December 6 fetch read 40 of 42. On November 24, every role showed "0 match," and the page's own copy revealed that production had no OpenRouter key, so the health check now reports whether AI is on. The evals caught the key model failure: the AI named 0 of 19 hard requirements because the prompt cut postings at 3,500 characters, and sending whole postings raised the score from 24 to 33 of 40.

## 5. Risks & Next 30 Days

The largest operational risk is the data. A December 8 check found roles from dead boards still marked open, undated Workday roles, and half an emoji that stopped about 400 companies from saving (fixed, waiting to merge). Resumes are encrypted, 39 automated checks test row level security and keys stay on the server, but the main branch has no protection. AI spend is capped per check, per person and at $5 a day, so hosting is the cost to watch.

Over the next 30 days, the first week restores the $5 budget and cleans the postings. The second reads each posting's hard requirements once, so the free filter drops "5+ years" roles before anyone pays to score them. In the third, I will test Haiku with less hidden thinking against the evals, and in the fourth, ask ten off-cycle classmates for ten decisions each. I will move Rolehop to Maintain on January 8 unless 20 people other than me have finished a check and the AI fit reaches an AUC of 0.65 on 100 decisions.
