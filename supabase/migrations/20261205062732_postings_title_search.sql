-- Every company in the directory (step 4b of the showcase plan). A check that covers every company cannot name
-- about 10,000 job boards in one request, so it asks instead for open postings whose titles contain one of the
-- person's title words ("title contains Strategy"). A trigram index lets the database answer those "contains"
-- searches without reading every posting. It adds no table, changes no row, and changes no privacy rule.
create extension if not exists pg_trgm with schema extensions;
create index if not exists postings_title_trgm_idx on public.postings using gin (title extensions.gin_trgm_ops);
