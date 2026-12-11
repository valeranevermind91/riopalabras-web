# Topic sets: where `public/topics.json` comes from

`node tools/topics/build-public.mjs` rebuilds `public/topics.json` from a clean checkout. It reads two reviewed sources kept in `source/` and the dictionary:

- `source/words.json`: for each of the 11 topics, its word list (dictionary keys, in the order shown). 406 words.
- `source/phrases.json`: the 171 phrases the owner reviewed, one object per phrase (`topic`, `es`, `pos`, `ru`, `en`, `example`, `example_ru`, `example_en`, `form`, `region`, `register`).
- `source/phrases-log.json`: what was decided for each of the 223 candidates (kept, dropped with the reason, changed, moved).

Changing a topic means editing these two files, running the build, and updating the numbers pinned in `src/data/topics.test.ts` (a change there is a decision, not a fix).

## The pipeline that made the sources

Each step wrote to `out/` (gitignored scratch) and used the Gemini flash-lite model where it says so (estimate the cost first; each script stops past $0.50). Re-running a step needs the earlier steps' `out/` files; the reviewed results are the `source/` files above.

1. `tag.mjs`: tag every dictionary word with up to three topics (model).
2. `judge.mjs`: a strict second look at every word/topic pair (model).
3. `phrases.mjs`, `verify.mjs`: candidate phrases per topic, then mechanical checks (model + checks).
4. `review-xlsx.py`, `append-xlsx.py`, `replace-xlsx.py`: the review workbook the owner marked.
5. `rank.mjs`, `one-topic.mjs`, `finalize.mjs`: score and cap the word lists (`finalize.mjs` also drops the slang words the owner flagged); `hand-sport*.mjs`, `hand-final.mjs`: hand decisions for the sport topic and for the six words added last.
6. `phrases-final.mjs <dump.json>` (dump from `phrases-dump.py` over the marked workbook): applies the owner's decisions and the "more than the sum of its words" rule, and checks every phrase the way the app does.
7. `add-words.mjs`: drafts the six core Uruguayan words (laburo, termo, aguinaldo, rambla, calefón, picada); the entries were then written by hand into `public/words_enriched.json`.

`mockups/` holds the HTML mockups of the screens (`serve.mjs` and `shoot.mjs` render them to `out/png/`).
