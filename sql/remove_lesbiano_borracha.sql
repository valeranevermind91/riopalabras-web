-- Two dictionary words are removed: "lesbiano" (its card taught a sentence that is not real Spanish) and "borracha" (a form of "borracho", which stays). Saved rows are keyed by the
-- word: what was saved under "lesbiano" is removed, what was saved under "borracha" moves to "borracho".
--
-- NOT RUN BY THE REPOSITORY. When checked on 13 December there was nothing saved under either word, so there is nothing to run. An app still open with the old dictionary can
-- write a row afterwards; if one turns up, run this in the Supabase SQL editor. The app and the reminders skip a saved row whose word the dictionary does not have, and running
-- it again does no harm.
--
-- A person who added one of these as their own word (user_words) keeps their rows for that word: the rows belong to it.

begin;

-- 1. lesbiano: progress, stars and hidden marks go. The answer history (review_log) stays: it records answers that were given.
delete from public.user_progress
 where es_word = 'lesbiano' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'lesbiano');

delete from public.user_favorites
 where es_word = 'lesbiano' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'lesbiano');

delete from public.user_hidden_words
 where es_word = 'lesbiano' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'lesbiano');

-- 2. borracha -> borracho. Progress is one row per (user_id, es_word): if someone has both, the row with more behind it stays (repetitions, then interval, then the newer;
-- "borracho" on a full tie).
delete from public.user_progress as a
 where a.es_word in ('borracha', 'borracho')
   and a.user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'borracha')
   and exists (
     select 1 from public.user_progress as b
      where b.user_id = a.user_id and b.es_word in ('borracha', 'borracho') and b.es_word <> a.es_word
        and (coalesce(b.repetitions, 0), coalesce(b.interval_days, 0), coalesce(b.updated_at, '1970-01-01'), b.es_word = 'borracho')
          > (coalesce(a.repetitions, 0), coalesce(a.interval_days, 0), coalesce(a.updated_at, '1970-01-01'), a.es_word = 'borracho')
   );

update public.user_progress set es_word = 'borracho'
 where es_word = 'borracha' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'borracha');

-- 3. The answer history of borracha goes with its progress (no uniqueness on the word).
update public.review_log set es_word = 'borracho'
 where es_word = 'borracha' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'borracha');

-- 4. A star moves too (dropped where "borracho" has one). A hidden mark does not: hiding the duplicate is no reason to hide the word that stays.
delete from public.user_favorites as a
 where a.es_word = 'borracha'
   and a.user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'borracha')
   and exists (select 1 from public.user_favorites as b where b.user_id = a.user_id and b.es_word = 'borracho');

update public.user_favorites set es_word = 'borracho'
 where es_word = 'borracha' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'borracha');

delete from public.user_hidden_words
 where es_word = 'borracha' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'borracha');

commit;

-- What is there now. Expected: no "lesbiano" and no "borracha", unless someone added one as their own.
select 'user_progress' as place, es_word, count(*) from public.user_progress where es_word in ('lesbiano', 'borracha') group by es_word
union all
select 'user_favorites', es_word, count(*) from public.user_favorites where es_word in ('lesbiano', 'borracha') group by es_word
union all
select 'user_hidden_words', es_word, count(*) from public.user_hidden_words where es_word in ('lesbiano', 'borracha') group by es_word;
