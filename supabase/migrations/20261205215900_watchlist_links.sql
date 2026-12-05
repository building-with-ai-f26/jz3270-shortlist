-- Add a company from its careers link (step 5 of the showcase plan). A person's own companies are rows in
-- watchlist, which only the server writes (/api/watchlist; signed-in browsers lost write access in
-- 20261122201103). Two new columns, and no change to any privacy rule: people still read only their own rows.
--   url: a Workday company's careers link. Its host (nvidia.wd5.myworkdayjobs.com, say) is not part of the board
--     name, and the daily fetch needs it. Other job systems leave it empty.
--   removed_at: Remove marks the row instead of deleting it, so removing a company and adding it again cannot get
--     past the limit of 10 adds an hour. Delete my account still removes every row.
alter table public.watchlist
  add column url text check (url is null or (char_length(url) <= 500 and url like 'https://%')),
  add column removed_at timestamptz;
