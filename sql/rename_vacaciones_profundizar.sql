-- The dictionary words "vacación" and "profundar" are now keyed "vacaciones" and "profundizar". Saved rows are keyed by the word, so they move with it: a hidden word stays hidden.
--
-- NOT RUN BY THE REPOSITORY. Run it in the Supabase SQL editor right before the deploy of the rename. Running it again does no harm, and is worth doing a day later: an app still
-- open with the old dictionary can write one more row under an old word after the first run.
--
-- A person who added the OLD word as their own (user_words) is left alone: their rows belong to that word. At the time of writing the only rows were two hidden words.

begin;

-- 1. Hidden and starred words: drop the old row where the new one is there already, move the rest.
delete from public.user_hidden_words as a
 where a.es_word in ('vacación', 'profundar')
   and not exists (select 1 from public.user_words as w where w.user_id = a.user_id and lower(btrim(w.es_word)) = a.es_word)
   and exists (select 1 from public.user_hidden_words as b where b.user_id = a.user_id and b.es_word = case a.es_word when 'vacación' then 'vacaciones' else 'profundizar' end);

update public.user_hidden_words set es_word = case es_word when 'vacación' then 'vacaciones' else 'profundizar' end
 where es_word in ('vacación', 'profundar')
   and not exists (select 1 from public.user_words as w where w.user_id = user_hidden_words.user_id and lower(btrim(w.es_word)) = user_hidden_words.es_word);

delete from public.user_favorites as a
 where a.es_word in ('vacación', 'profundar')
   and not exists (select 1 from public.user_words as w where w.user_id = a.user_id and lower(btrim(w.es_word)) = a.es_word)
   and exists (select 1 from public.user_favorites as b where b.user_id = a.user_id and b.es_word = case a.es_word when 'vacación' then 'vacaciones' else 'profundizar' end);

update public.user_favorites set es_word = case es_word when 'vacación' then 'vacaciones' else 'profundizar' end
 where es_word in ('vacación', 'profundar')
   and not exists (select 1 from public.user_words as w where w.user_id = user_favorites.user_id and lower(btrim(w.es_word)) = user_favorites.es_word);

-- 2. Progress: one row per (user_id, es_word). If someone has both, the row with more behind it stays (repetitions, then interval, then the newer; the old word's on a full tie).
delete from public.user_progress as a
 where a.es_word in ('vacación', 'vacaciones', 'profundar', 'profundizar')
   and not exists (select 1 from public.user_words as w where w.user_id = a.user_id
                    and lower(btrim(w.es_word)) = case when a.es_word in ('vacación', 'vacaciones') then 'vacación' else 'profundar' end)
   and exists (
     select 1 from public.user_progress as b
      where b.user_id = a.user_id
        and b.es_word = case a.es_word when 'vacación' then 'vacaciones' when 'vacaciones' then 'vacación' when 'profundar' then 'profundizar' else 'profundar' end
        and (coalesce(b.repetitions, 0), coalesce(b.interval_days, 0), coalesce(b.updated_at, '1970-01-01'), b.es_word in ('vacación', 'profundar'))
          > (coalesce(a.repetitions, 0), coalesce(a.interval_days, 0), coalesce(a.updated_at, '1970-01-01'), a.es_word in ('vacación', 'profundar'))
   );

update public.user_progress set es_word = case es_word when 'vacación' then 'vacaciones' else 'profundizar' end
 where es_word in ('vacación', 'profundar')
   and not exists (select 1 from public.user_words as w where w.user_id = user_progress.user_id and lower(btrim(w.es_word)) = user_progress.es_word);

-- 3. The answer history: no uniqueness on the word, so every row simply moves.
update public.review_log set es_word = case es_word when 'vacación' then 'vacaciones' else 'profundizar' end
 where es_word in ('vacación', 'profundar')
   and not exists (select 1 from public.user_words as w where w.user_id = review_log.user_id and lower(btrim(w.es_word)) = review_log.es_word);

commit;

-- What is there now. Expected on the first run: user_hidden_words profundizar 1 and vacaciones 1, and nothing under "vacación" or "profundar".
select t, es_word, count(*)
from (
  select 'user_progress' as t, es_word from public.user_progress
  union all select 'review_log', es_word from public.review_log
  union all select 'user_hidden_words', es_word from public.user_hidden_words
  union all select 'user_favorites', es_word from public.user_favorites
) as r
where es_word in ('vacación', 'vacaciones', 'profundar', 'profundizar')
group by t, es_word
order by es_word, t;
