-- Two dictionary words are removed: "lesbiano" (its card taught a sentence that is not real Spanish) and "borracha" (a form of "borracho", which stays). Saved rows are keyed by the
-- word, so they are removed with it.
--
-- NOT RUN BY THE REPOSITORY. Run it in the Supabase SQL editor. The app and the reminders skip a saved row whose word the dictionary does not have, so it can run after the deploy.
-- Running it again does no harm, and is worth doing a day later: an app still open with the old dictionary can write one more row after the first run.
--
-- A person who added one of these as their own word (user_words) keeps their rows for that word: the rows belong to it. The answer history (review_log) stays: it records answers
-- that were given, and the app shows nothing for a word it no longer has.

begin;

delete from public.user_progress as t
 where lower(btrim(t.es_word)) in ('lesbiano', 'borracha')
   and not exists (select 1 from public.user_words as w where w.user_id = t.user_id and lower(btrim(w.es_word)) = lower(btrim(t.es_word)));

delete from public.user_favorites as t
 where lower(btrim(t.es_word)) in ('lesbiano', 'borracha')
   and not exists (select 1 from public.user_words as w where w.user_id = t.user_id and lower(btrim(w.es_word)) = lower(btrim(t.es_word)));

delete from public.user_hidden_words as t
 where lower(btrim(t.es_word)) in ('lesbiano', 'borracha')
   and not exists (select 1 from public.user_words as w where w.user_id = t.user_id and lower(btrim(w.es_word)) = lower(btrim(t.es_word)));

commit;

-- What is there now. Expected: no rows, unless someone added one of the words as their own.
select 'user_progress' as place, lower(btrim(es_word)) as word, count(*) from public.user_progress where lower(btrim(es_word)) in ('lesbiano', 'borracha') group by 2
union all
select 'user_favorites', lower(btrim(es_word)), count(*) from public.user_favorites where lower(btrim(es_word)) in ('lesbiano', 'borracha') group by 2
union all
select 'user_hidden_words', lower(btrim(es_word)), count(*) from public.user_hidden_words where lower(btrim(es_word)) in ('lesbiano', 'borracha') group by 2;
