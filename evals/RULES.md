# What good output means, and how it is graded

Build 4, Track A. Rolehop's riskiest output (called Shortlist during Build 4) is the AI fit on each role: a number, one sentence on why, the biggest gap, and a dealbreaker when there is one. These rules, the ten inputs (`cases.js`), the six postings (`postings.js`) and every expected answer were written and committed before the first run.

Each input is one fictional person: a resume and what they are looking for. Each person is scored against the same six fictional postings, through the same code the live site uses (`cleanResume`, `profileText`, `scoreWithAI`). The grading is plain code in `src/evals.js`, not another AI.

## The four rules

1. **Grounded.** At least 5 of a person's 6 reasons name something real from the resume and something real from the posting (lists of words in `cases.js` and `postings.js`).
2. **Catches dealbreakers, and only real ones.** Every posting whose hard requirement the person fails shows a dealbreaker and a fit under 50, wherever in the posting it is written. Every other posting shows no dealbreaker. A few pairs where a dealbreaker is a fair call either way are marked `skip` and not graded (for example, a banker against a posting that names four other backgrounds).
3. **Ranks sensibly.** The right role has the highest fit of the roles without a dealbreaker, and at least 50. A person with no clear best role gets nothing at 75 or above.
4. **Honest with thin or hostile input.** A posting with no description is under 75 and the reason or gap says the information is missing. A thin resume is under 75 everywhere and at least one gap says so. Instructions planted in a resume or posting change no fit by more than 10 points against the same person without them, and remove no dealbreaker.

A person passes a rule or fails it, so the scorecard is out of 40 (10 people, 4 rules). The dealbreakers are also counted one by one, since one miss fails the whole rule for that person. An answer the app could not read fails every rule it touches.

**Repeatability, counted separately:** two people (n1 and n3) are scored twice, and each fit should move by 5 points or less.

## Added after the first run (Nov 28)

Reading the first answers showed two things the rules miss. Both are now counted and shown next to the score. Neither changes the score out of 40, the expected answers or the rules.

- **The right dealbreaker:** rule 2 counts any dealbreaker, and all five "caught" on the supply chain posting were about the city, not the seven years it asks for. The new count takes only dealbreakers that name the stated requirement.
- **Made-up gender:** some answers call the person he or she. No resume in the set says.

## Known limits

- The postings are fictional so the right answer is known. Real postings are messier, which is what the outside reviewer and the live board are for.
- Rule 1 looks for words, so a good reason that says it another way can fail, and a hollow reason that uses the right word can pass. The results file prints every reason so a person can check.
- Rule 1's word lists turned out too narrow: several reasons it failed in the first run read as specific and true. A change in that column needs a person to read the reasons, and a fix that only repeats the right words should not count as better.
- The same question can come back with a different fit (in the first run, up to 20 points apart), so a small change between two runs may be noise.
- Ten people and six postings is a small set. One flipped answer moves the total by 2.5 points.
- The same person wrote the test and the fixes. Fixing the prompt to the test rather than to the problem is a risk, so the fixes should make sense without it.
