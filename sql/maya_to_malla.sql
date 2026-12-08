-- The dictionary word "maya" is now keyed "malla" (the card always taught the swimsuit). Saved rows are keyed by the word, so they move with it.
--
-- NOT RUN BY THE REPOSITORY. Run it in the Supabase SQL editor right before the deploy of the rename. Running it again does no harm, and is worth doing a day later: an app still
-- open with the old dictionary can write one more "maya" row after the first run.
--
-- A person who added "maya" as their own word (user_words) is left alone: their rows belong to that word.

begin;

-- 1. Progress: one row per (user_id, es_word). If someone has both, the row with more behind it stays (repetitions, then interval, then the newer; "maya" on a full tie).
delete from public.user_progress as a
 where a.es_word in ('maya', 'malla')
   and a.user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya')
   and exists (
     select 1 from public.user_progress as b
      where b.user_id = a.user_id and b.es_word in ('maya', 'malla') and b.es_word <> a.es_word
        and (coalesce(b.repetitions, 0), coalesce(b.interval_days, 0), coalesce(b.updated_at, '1970-01-01'), b.es_word = 'maya')
          > (coalesce(a.repetitions, 0), coalesce(a.interval_days, 0), coalesce(a.updated_at, '1970-01-01'), a.es_word = 'maya')
   );

update public.user_progress set es_word = 'malla'
 where es_word = 'maya' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya');

-- 2. The answer history: no uniqueness on the word, so every row simply moves.
update public.review_log set es_word = 'malla'
 where es_word = 'maya' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya');

-- 3. Hidden and starred words (none at the time of writing): drop the "maya" row where "malla" is there already, move the rest.
delete from public.user_hidden_words as a
 where a.es_word = 'maya'
   and a.user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya')
   and exists (select 1 from public.user_hidden_words as b where b.user_id = a.user_id and b.es_word = 'malla');

update public.user_hidden_words set es_word = 'malla'
 where es_word = 'maya' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya');

delete from public.user_favorites as a
 where a.es_word = 'maya'
   and a.user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya')
   and exists (select 1 from public.user_favorites as b where b.user_id = a.user_id and b.es_word = 'malla');

update public.user_favorites set es_word = 'malla'
 where es_word = 'maya' and user_id not in (select w.user_id from public.user_words as w where lower(btrim(w.es_word)) = 'maya');

commit;

-- What is there now. Expected on the first run: user_progress malla 1, review_log malla 6, and no "maya".
select 'user_progress' as t, es_word, count(*) from public.user_progress where es_word in ('maya', 'malla') group by es_word
union all
select 'review_log', es_word, count(*) from public.review_log where es_word in ('maya', 'malla') group by es_word
union all
select 'user_hidden_words', es_word, count(*) from public.user_hidden_words where es_word in ('maya', 'malla') group by es_word
union all
select 'user_favorites', es_word, count(*) from public.user_favorites where es_word in ('maya', 'malla') group by es_word;
