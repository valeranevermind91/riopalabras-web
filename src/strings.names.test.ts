import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOWER_SHARE } from './data/learnPick'
import { MAX_INTERVAL_DAYS, RELEARN_MINUTES, formatWhen, learnedState, previewInterval } from './sm2/sm2'
import { learnProgressUpdates } from './data/learn'
import { buildHint } from './data/practice'
import { REVIEW_SESSION_SIZE, buildReviewSession } from './data/review'
import { STARRED_SHARE, starredSlots } from './data/starred'
import { makeWord } from './testing/makeWord'
import { en } from './strings'
import { ru } from './strings.ru'

/**
 * One name per thing, in each language, pinned. The user-facing words for a concept are chosen once (below) and a string that drifts back to
 * the old name, or a Russian string that slips into "ты" or a gendered "я", fails here.
 *   hidden      a word the person took out of Learn, Review and practice: "Hide this word" → "hidden" → the Hidden tab.
 *               THIS REVERSES AN EARLIER DECISION, which called it "known" ("I already know this word" → "marked as known" → the Known tab, and never "hide"). The effect was always
 *               hiding. "I already know this word" claimed a reason that may not be true, and a person who wants a word gone because it is unpleasant or irrelevant had no honest
 *               button. "Known" now appears only where the person really does say they know the words (the placement test). The privacy text said "mark as known" too and was changed
 *               with the rest (it now says "hide"; the policy date moved with it).
 *   well learned the progress state that used to be called "Known well" (a progress state, nothing to do with the Hidden tab)
 *   session     one run of Review, Matching or Cloze: "Session complete" / "New session" (never "group", never "done for now")
 *   batch       one go at Learn: "Finish batch" (Russian: подборка, never порция)
 *   learning queue the star on a word: "Add to learning queue" / "In the learning queue ✓" / the filter "Queued" (Russian: «Добавить в очередь изучения» / «В очереди на изучение ✓» /
 *               «В очереди»), on the row, the detail, the word of the day, the filter and every notice; never saved, favourite or bookmarked.
 *               THIS REVERSES AN EARLIER DECISION ("Learn sooner" / «Учить раньше», which also forbade "queue"): people did not read "Learn sooner" as "add this word to what I study".
 *               The star still only puts a word ahead in Learn; Learn teaches every word in the end, queued or not, and the hint beside the button says so.
 */

/** Every string in a map, with the function ones called on a few sample arguments (the debug screen is a developer tool and is left out). */
function texts(node: unknown, path = ''): { path: string; text: string }[] {
  if (typeof node === 'string') return [{ path, text: node }]
  if (typeof node === 'function') {
    for (const args of [[3, 3], [3], ['casa', 'casa', 'es_word'], [['a', 'b']], [{ at: '', table: '', attempt: 1, kind: '', status: null, code: null, message: '', outcome: '' }]] as unknown[][]) {
      try {
        const out = (node as (...a: unknown[]) => unknown)(...args)
        if (typeof out === 'string') return [{ path, text: out }]
      } catch {
        // the next sample
      }
    }
    return []
  }
  if (Array.isArray(node)) return node.flatMap((item, i) => texts(item, `${path}[${i}]`))
  if (node !== null && typeof node === 'object') {
    return Object.entries(node)
      .filter(([key]) => key !== 'debug' && key !== 'wordContent' && key !== 'card')
      .flatMap(([key, value]) => texts(value, path ? `${path}.${key}` : key))
  }
  return []
}
/** The strings of one group (functions called on sample arguments), as plain text. */
const textsIn = (node: unknown) => texts(node).map((t) => t.text)
const enTexts = texts(en)
const ruTexts = texts(ru)
const offenders = (list: { path: string; text: string }[], pattern: RegExp) => list.filter((t) => pattern.test(t.text)).map((t) => `${t.path}: ${t.text}`)

describe('the scan itself', () => {
  it('reads hundreds of strings in each language, functions included', () => {
    expect(enTexts.length).toBeGreaterThan(300)
    expect(ruTexts.length).toBeGreaterThan(300)
    expect(enTexts.some((t) => t.path === 'practice.sessionComplete')).toBe(true)
    expect(enTexts.some((t) => t.path === 'learn.wordHidden')).toBe(true)
  })

  it('would catch a stray word: the check is real', () => {
    expect(offenders([...enTexts, { path: 'x', text: 'Mark it as known' }], /mark it as known/i)).toEqual(['x: Mark it as known'])
  })
})

describe('the placement suggestion in Learn', () => {
  // Shown under the card once a person has hidden three of a batch's first five words, or five anywhere in it. It asks about the hides and says what the test is for
  // (to start with unfamiliar words); once the test has been taken it asks whether it is still too easy and offers it again.
  it('English: first time and retake', () => {
    expect(en.learn.placementNudge).toBe("You've hidden a lot of words. Take the placement test to start with new ones")
    expect(en.learn.placementNudgeRetake).toBe('Still too easy? Retake the placement test')
  })

  it('Russian: first time and retake', () => {
    expect(ru.learn.placementNudge).toBe('Скрыли много слов? Пройдите входной тест и начните с незнакомых')
    expect(ru.learn.placementNudgeRetake).toBe('По-прежнему слишком просто? Пройдите входной тест заново')
  })

  it('both name the test as the screens do (Placement test / Входной тест), and the retake says it is again', () => {
    expect(en.learn.placementNudge).toMatch(/placement test/i)
    expect(en.learn.placementNudgeRetake).toMatch(/placement test/i)
    expect(en.learn.placementNudgeRetake).toMatch(/retake/i)
    expect(ru.learn.placementNudge).toMatch(/входной тест/i)
    expect(ru.learn.placementNudgeRetake).toMatch(/входной тест заново/i)
    expect(en.onboarding.placement.title.toLowerCase()).toBe('placement test')
    expect(ru.onboarding.placement.title.toLowerCase()).toBe('входной тест')
  })
})

describe('the Learn swipe hint', () => {
  // It sits between the two arrows (52px each) at 320px, so it has about 150px: two lines of ~24 characters. The first wording the owner gave
  // ("Just swipe: a word counts once you reach its card" / «Просто листайте: слово засчитывается, когда вы дошли до его карточки») wraps to three and four lines there
  // (src/lib/learnNudge.browser.test.ts measures the real thing), so these are the shorter versions proposed instead.
  it('says there is nothing to press: swiping is enough, and the word counts when it is reached', () => {
    expect(en.learn.swipeHint).toBe('Just swipe: a word counts when you reach it')
    expect(ru.learn.swipeHint).toBe('Слово засчитывается, когда вы до него дошли')
    expect(en.learn.swipeHint).not.toMatch(/arrows/i)
  })

  it('is short enough for two lines between the arrows', () => {
    expect(en.learn.swipeHint.length).toBeLessThanOrEqual(46)
    expect(ru.learn.swipeHint.length).toBeLessThanOrEqual(46)
  })
})

// This block USED to be "known, not hidden" and forbade the words hide, hidden and скрыт- in every string. That is the decision the comment at the top of the file says was
// reversed: one action, "Hide this word", and a Hidden tab, because the effect was always hiding and "I already know this word" claimed a reason that may not be true.
describe('hidden, not known', () => {
  it('English: the action says what it does and why people use it, Learn\'s bar says where the word went (by the real names of the screen and the tab), and the tab and the state say "Hidden"', () => {
    expect(en.learn.hideWord).toBe('Hide: already known or not needed')
    expect(en.learn.wordHidden('x')).toBe(`“x” hidden. Find it in ${en.words.title} → ${en.words.segments.hidden}`)
    expect(en.learn.wordHidden('x')).toBe('“x” hidden. Find it in Words → Hidden')
    expect(en.words.segments.hidden).toBe('Hidden')
    expect(en.words.kindName.hidden).toBe('Hidden')
  })

  it('Russian: «Скрыть: уже знаю или не нужно», «…» скрыто с адресом, and the tab and the state say «Скрытые» / «Скрытое»', () => {
    expect(ru.learn.hideWord).toBe('Скрыть: уже знаю или не нужно')
    expect(ru.learn.wordHidden('x')).toBe(`«x» скрыто. Найти можно: ${ru.words.title} → ${ru.words.segments.hidden}`)
    expect(ru.learn.wordHidden('x')).toBe('«x» скрыто. Найти можно: Словарь → Скрытые')
    expect(ru.words.segments.hidden).toBe('Скрытые')
    expect(ru.words.kindName.hidden).toBe('Скрытое')
  })

  it('the button names both reasons (it hides a word that is known and one that is just not wanted), so it claims neither alone', () => {
    expect(en.learn.hideWord).toMatch(/already known/i)
    expect(en.learn.hideWord).toMatch(/not needed/i)
    expect(ru.learn.hideWord).toMatch(/уже знаю/)
    expect(ru.learn.hideWord).toMatch(/не нужно/)
  })

  it('no string outside the placement test uses the old action\'s words ("I already know this word", "marked as known", "known words"): the action, the bar, the tab, the notes and the empty list do not', () => {
    // in the placement test (its screens and the Settings row for it) the person really is saying which words they know.
    // How it works may say that a hidden word is one the person already knows: that is a reason, not the name of the action.
    const outside = (list: { path: string; text: string }[]) => list.filter((t) => !/^(onboarding\.placement|settings\.placement)/.test(t.path))
    expect(outside(enTexts).length).toBeGreaterThan(300)
    expect(offenders(outside(enTexts), /I already know this word|marked as known|mark as known|\bknown words\b/i)).toEqual([])
    expect(offenders(outside(ruTexts), /я уже знаю это слово|как известн|(?<![а-я])известн/i)).toEqual([])
    // and the scan is real: it would find the old action
    expect(offenders(outside([...enTexts, { path: 'x', text: 'I already know this word' }]), /I already know this word/i)).toEqual(['x: I already know this word'])
  })

  it('the tab is the one the placement note and the toast send people to, and the empty list says where a word gets there from (the button\'s long label is not repeated in it)', () => {
    expect(en.onboarding.placement.hidesNote).toContain(`the ${en.words.segments.hidden} tab`)
    expect(ru.onboarding.placement.hidesNote).toContain(`«${ru.words.segments.hidden}»`)
    expect(en.words.emptyHidden).toBe('No hidden words yet. Words you hide in Learn, or tick in the placement test, appear here.')
    expect(ru.words.emptyHidden).toBe('Скрытых слов пока нет. Сюда попадают слова, которые вы скрыли в «Учить» или отметили во входном тесте.')
  })

  it('"Known well" is "Well learned" (Усвоенные): a progress state of its own, not the Hidden tab', () => {
    expect(en.words.stages.wellLearned).toBe('Well learned')
    expect(en.words.kindName.wellLearned).toBe('Well learned')
    expect(ru.words.stages.wellLearned).toBe('Усвоенные')
    expect(ru.words.kindName.wellLearned).toBe('Усвоено')
    expect(offenders(enTexts, /known well/i)).toEqual([])
    expect(offenders(ruTexts, /знаю хорошо/i)).toEqual([])
  })
})

describe('the line under the rating buttons', () => {
  it('says when the word comes back, in words, with no figure that could go stale (each button carries its own)', () => {
    expect(en.review.ratingGuide).toBe('When the word comes back')
    expect(ru.review.ratingGuide).toBe('Когда слово вернется')
    for (const map of [en, ru]) expect(map.review.ratingGuide).not.toMatch(/\d/)
  })
})

describe('one name for the end of a run of Matching, Cloze and Review', () => {
  it('"Session complete" in all three, and "New session" to go again, in both languages', () => {
    for (const [map, complete, again] of [[en, 'Session complete', 'New session'], [ru, 'Занятие завершено', 'Новое занятие']] as const) {
      expect(map.practice.sessionComplete).toBe(complete)
      expect(map.practice.groupComplete).toBe(complete)
      expect(map.review.sessionDone).toBe(complete)
      expect(map.practice.newSession).toBe(again)
      expect(map.practice.nextGroup).toBe(again)
    }
  })

  it('no string calls it a group (Matching) or "done for now" (Review)', () => {
    expect(offenders(enTexts, /\bgroup\b|done for now/i)).toEqual([])
    expect(offenders(ruTexts, /групп|пока всё/i)).toEqual([])
  })

  it('Learn is a batch (Russian: подборка), never a portion, and never "sessions of 10"', () => {
    expect(offenders(ruTexts, /порци/i)).toEqual([])
    expect(offenders(enTexts, /sessions of/i)).toEqual([])
    expect(ru.learn.finishBatch).toBe('Завершить подборку')
    expect(en.learn.finishBatch).toBe('Finish batch')
  })

  it('"Back to home" is one string everywhere in English, as «На главный экран» is in Russian', () => {
    for (const map of [en, ru]) expect(map.practice.backHome).toBe(map.common.backToHome)
    expect(en.common.backToHome).toBe('Back to home')
    expect(offenders(enTexts, /back home/i)).toEqual([])
  })
})

describe('spelling and address', () => {
  it('the star is the learning queue in every place it appears: the filter, the detail button (off and on), the row, the notice after adding a word, the load notice', () => {
    expect([en.words.favourites, en.words.learnSooner, en.words.learnSoonerOn]).toEqual(['Queued', 'Add to learning queue', 'In the learning queue ✓'])
    expect([ru.words.favourites, ru.words.learnSooner, ru.words.learnSoonerOn]).toEqual(['В очереди', 'Добавить в очередь изучения', 'В очереди на изучение ✓'])
    expect(en.words.learnSoonerRow('x')).toBe('Add x to the learning queue') // the row's icon has this as its name, pressed or not
    expect(ru.words.learnSoonerRow('x')).toBe('Добавить «x» в очередь изучения')
    expect(en.words.added).toBe('Added, and put in the learning queue.')
    expect(ru.words.added).toBe('Слово добавлено и поставлено в очередь изучения.')
    expect(en.home.degradedTables.user_favorites).toBe('learning queue')
    expect(ru.home.degradedTables.user_favorites).toBe('очередь изучения')
    // and the sentence that carries the load notice reads as one
    expect(en.home.degraded([en.home.degradedTables.user_favorites, en.home.degradedTables.user_hidden_words])).toBe("Couldn't load your learning queue and hidden words yet. Retrying in the background.")
    expect(ru.home.degraded([ru.home.degradedTables.user_favorites, ru.home.degradedTables.user_hidden_words])).toBe('Пока не удалось загрузить: очередь изучения и скрытые слова. Пробуем снова в фоне.')
  })

  it('one idea, one word: the star is a "learning queue" (Russian: очередь изучения) and never a bookmark, a favourite or a save; "queue" appears only in that name', () => {
    expect(offenders(enTexts, /favou?rite|bookmark|saved word|save word|\bsaved\b$/i)).toEqual([])
    expect(offenders(ruTexts, /избранн|закладк|сохран[её]нные|сохран[её]нных слов|сохранить слово/i)).toEqual([])
    // every "queue" is the learning queue (or "queued", the filter chip and the how-it-works sentence), and every «очеред-» is the queue of study or the chip «В очереди» (the offline-writes notices say "saved", "sent", "unsaved", never "queue")
    expect(offenders(enTexts, /queue(?<!learning queue)(?!d\b)/i)).toEqual([])
    // («в первую очередь» in the mixer's lead is the idiom "first of all", the owner's own wording, not the queue.) (the two short forms the owner chose for the snackbar and the Learn tile, «Добавлено в очередь» and «в очереди: N», say it in the place where the learning queue is the only queue there is)
    expect(offenders(ruTexts.filter((t) => !['hints.queuedNote', 'hints.queuedTile', 'topics.mixer.lead'].includes(t.path)), /очеред(?!ь изучения|и изучения|и на изучение|и$)/i)).toEqual([])
    expect([ru.hints.queuedNote, ru.hints.queuedTile(2)]).toEqual(['Добавлено в очередь', 'в очереди: 2'])
    for (const map of [en, ru]) for (const gone of ['queued', 'queueForLearn', 'queueRow', 'unqueueRow', 'removeFromQueue', 'queuedAt', 'queueFull', 'beyondToday', 'addedNotQueued', 'favourite', 'unfavourite', 'addFavourite', 'removeFavourite', 'queueShort']) expect(gone in map.words, gone).toBe(false)
  })

  it('the queue is not an order or a promise: neither the buttons nor the row say "scheduled" or "will", and the hint beside the button says Learn still teaches the other words', () => {
    for (const text of [en.words.learnSooner, en.words.learnSoonerOn, en.words.learnSoonerRow('x'), en.words.favourites]) expect(text).not.toMatch(/scheduled|will|soon/i)
    for (const text of [ru.words.learnSooner, ru.words.learnSoonerOn, ru.words.learnSoonerRow('x'), ru.words.favourites]) expect(text).not.toMatch(/запланирован|будет|скоро/i)
    expect(en.words.learnSoonerHint).toBe('The word goes into Learn ahead of the others.')
    expect(ru.words.learnSoonerHint).toBe('Слово попадет в «Учить» раньше остальных.')
  })

  it('the short labels on a card carry no full stop, and the meaning-shift line is one of them: pill, standard meaning, usage hints, note label', () => {
    for (const map of [en, ru]) {
      const labels = [map.rio.pill, map.rio.standardMeaning, map.rio.meaningShift, map.rio.note, map.rio.standard, map.rio.also, ...Object.values(map.rio.stdUsageHint).filter((x): x is string => typeof x === 'string')]
      for (const label of labels) expect(label, label).not.toMatch(/[.!?]$/)
    }
  })

  it('the meaning-shift line says it in the words you asked for: "A different meaning in this region" / «В этом регионе другое значение»', () => {
    expect(en.rio.meaningShift).toBe('A different meaning in this region')
    expect(ru.rio.meaningShift).toBe('В этом регионе другое значение')
  })

  it('Russian: formal "вы" throughout: no ты-forms (ты, тебе, тебя, твой, видишь, хочешь…)', () => {
    expect(offenders(ruTexts, /(^|[^а-яё])(ты|тебе|тебя|тобой|твой|твоя|тво[её]|твои|твоих)(?![а-яё])/i)).toEqual([])
    expect(offenders(ruTexts, /(^|[^а-яё])[а-яё]{3,}(ешь|ёшь|ишь)(?![а-яё])/i)).toEqual([])
  })

  // The rule is for the app's own voice, which is always "we" and never a gendered "I". ONE sentence is the exception: the About screen's first block is the author
  // speaking in his own name, and that name is on the same screen (about.author.name). The exception is that exact sentence at that exact path: the rest of that
  // string, and every other string in the interface, is still held to the rule, and the tests below fail if the sentence moves, changes, or is joined by another.
  const AUTHOR_VOICE = { path: 'about.what.text', sentence: 'Мне самому не хватало лексики\u00a0— поэтому я сделал это приложение.' }
  const GENDERED_I = /(^|[^а-яё])я\s+[а-яё]+(л|ла|ло|ли)(?![а-яё])/i
  const SAM = /(^|[^а-яё])сама?(?![а-яё])/i // "сами" is the formal plural and fine: «Введите перевод сами»
  /** The Russian strings with the author's one sentence taken out of the one place it is allowed. */
  const withoutAuthorVoice = (list: { path: string; text: string }[]) => list.map((t) => (t.path === AUTHOR_VOICE.path ? { ...t, text: t.text.replace(AUTHOR_VOICE.sentence, '') } : t))

  it('Russian: no gendered first person ("я … сделал/сделала", "сам/сама", but «сами» is the formal plural and fine), except the author\'s one sentence in About', () => {
    expect(offenders(withoutAuthorVoice(ruTexts), GENDERED_I)).toEqual([])
    expect(offenders(withoutAuthorVoice(ruTexts), SAM)).toEqual([])
    expect(ru.words.form.fillMyself).toBe('Ввести вручную')
  })

  it('the author\'s sentence is the ONLY thing the exception lets through: without it the rule names that one string and no other', () => {
    expect(offenders(ruTexts, GENDERED_I)).toEqual([`${AUTHOR_VOICE.path}: ${ru.about.what.text}`])
    expect(ruTexts.find((t) => t.path === AUTHOR_VOICE.path)!.text).toContain(AUTHOR_VOICE.sentence) // a stale exception (the sentence reworded or gone) fails here, and is removed
    expect(ruTexts.filter((t) => t.text.includes(AUTHOR_VOICE.sentence)).map((t) => t.path)).toEqual([AUTHOR_VOICE.path]) // and it is not used anywhere else
  })

  it('the exception does not travel: the same words at another path, or another gendered sentence beside it in the same string, are caught', () => {
    const elsewhere = [{ path: 'settings.aboutText', text: AUTHOR_VOICE.sentence }]
    expect(offenders(withoutAuthorVoice(elsewhere), GENDERED_I)).toHaveLength(1)
    const beside = [{ path: AUTHOR_VOICE.path, text: `${AUTHOR_VOICE.sentence} Я сделал ещё одно приложение.` }]
    expect(offenders(withoutAuthorVoice(beside), GENDERED_I)).toHaveLength(1)
    const reworded = [{ path: AUTHOR_VOICE.path, text: 'Мне самому не хватало лексики\u00a0— поэтому я сделала это приложение.' }]
    expect(offenders(withoutAuthorVoice(reworded), GENDERED_I)).toHaveLength(1)
  })

  it('the speaker is named on the screen: the author block carries his name, in both languages', () => {
    expect([en.about.author.name, ru.about.author.name]).toEqual(['Valeriy Kriukov', 'Валерий Крюков'])
    expect(readFileSync('src/screens/About.tsx', 'utf8')).toContain('{t.author.name}')
  })
})

describe('the Russian interface does not say «риоплатск-»', () => {
  // The adjective is awkward in Russian, so the text goes round it («местное»). It is gone from every paragraph of the intro and of "How it works" for good.
  // EIGHT strings elsewhere still use it (the pill and the relation label on a card; the word form's check, hints and form line; the duplicate message; the hint under the transcription switch, «По-риоплатски ll и y звучат как «ш»», in the owner's words); they are named here, so a ninth cannot appear, and the day
  // one is reworded this test fails until it is taken off the list. Dictionary content (a word's own translation) is data, not interface.
  const REMAINING = ['duplicate', 'pill', 'regionHint', 'rioplatense', 'rioplatenseCheck', 'rioplatenseForm', 'standardHint', 'transcriptionHint']

  it('not in the intro or in "How it works"', () => {
    for (const text of textsIn(ru.howItWorks).concat(textsIn(ru.onboarding))) expect(text, text).not.toMatch(/риоплатск/i)
  })

  it('and in the rest of the Russian strings only in the eight named ones', () => {
    const lines = readFileSync('src/strings.ru.ts', 'utf8').split('\n')
    const keys = new Set<string>()
    lines.forEach((line, i) => {
      if (line.trim().startsWith('//') || !/риоплатск/i.test(line)) return
      for (let j = i; j >= 0; j--) {
        const key = lines[j].match(/^\s{2,}(\w+):/)
        if (key) {
          keys.add(key[1])
          return
        }
      }
    })
    expect([...keys].sort()).toEqual(REMAINING)
  })
})

describe('the interval on the Again button', () => {
  it('says ten minutes, from the number the scheduler uses (the card does come back then, and in this sitting too)', () => {
    expect(RELEARN_MINUTES).toBe(10)
    expect([en.interval.when.minutes(RELEARN_MINUTES), ru.interval.when.minutes(RELEARN_MINUTES)]).toEqual(['10 min', '10 мин'])
    expect([formatWhen(0), formatWhen(1)]).toEqual(['10 min', 'tomorrow'])
  })

  it('collides with no other label a rating button shows: the names are different words and each kind of interval is its own', () => {
    for (const map of [en, ru]) {
      const names = [map.review.again, map.review.hard, map.review.good, map.review.easy]
      const w = map.interval.when
      const intervals = [w.minutes(10), w.tomorrow, w.days(3), w.weeks(3), w.months(2)]
      expect(new Set([...names, ...intervals]).size).toBe(9)
    }
    expect(offenders(enTexts, /\bSoon\b/)).toEqual([]) // the word «Скоро» / "Soon" is gone from the interface
    expect(offenders(ruTexts, /Скоро/)).toEqual([])
  })
})

describe('what the text says about the scheduler is what the scheduler does', () => {
  const spaced = (map: { howItWorks: { sections: readonly { id: string; text: string }[] } }) => map.howItWorks.sections.find((s) => s.id === 'spaced')!.text

  it('"How it works": the longest gap is nine months (the number the code has), and it does not say Again starts over', () => {
    expect(MAX_INTERVAL_DAYS).toBe(270) // nine months of 30 days
    expect(spaced(en)).toContain('nine months')
    expect(spaced(en)).not.toMatch(/each one longer than the last|starts the word over/i)
    expect(spaced(ru)).toContain('девяти месяцев')
    expect(spaced(ru)).not.toMatch(/каждый длиннее предыдущего|начинает слово заново/i)
  })

  it('"How it works" says plainly what Again does, without naming a clock: the word needs another look today, and returns later in this session or the next time the app opens; the button says "Soon" and the text promises nothing it cannot keep', () => {
    expect(RELEARN_MINUTES).toBe(10) // the stored wait is a detail: the text does not repeat it
    for (const text of [spaced(en), spaced(ru)]) expect(text).not.toMatch(/\d+\s*(min|мин)|minute|минут|\bten\b|десят/i)
    expect(spaced(en)).toContain('Again means the word needs another look today: it returns later in this session, or the next time you open the app. The gaps start again from one day.')
    expect(spaced(ru)).toContain('Ответ «Снова» означает, что слово нужно повторить сегодня же: оно вернется позже в этом занятии или при следующем заходе. Промежутки начнутся заново с одного дня.')
    for (const text of [spaced(en), spaced(ru)]) expect(text).not.toMatch(/wipe|стира/i) // no answer to a worry nobody has
    expect(spaced(en)).not.toMatch(/front of the queue/i) // a session takes the most overdue words, and a word that has just come due is the least overdue: no promise of its place
  })

  const section = (map: { howItWorks: { sections: readonly { id: string; text: string }[] } }, id: string) => map.howItWorks.sections.find((s) => s.id === id)!.text

  it('"How it works", Learn: a finished batch puts every one of its words on review for tomorrow, and the text says that, not "your schedule"', () => {
    // what finishing a batch writes for each word: the same state, due at the start of the next day in the device's own time (learnedState)
    const finished = new Date(2026, 9, 18, 23, 59)
    const batch = { words: ['uno', 'dos', 'tres'].map((w) => makeWord(w)) } as never
    const updates = learnProgressUpdates(batch, finished)
    expect(updates).toHaveLength(3)
    for (const update of updates) expect(update.nextReview).toEqual(new Date(2026, 9, 19, 0, 0)) // tomorrow, from the first minute of it
    expect(learnedState(finished)).toMatchObject({ interval: 0, repetitions: 1 })
    expect(section(en, 'learn')).toContain('When a batch is finished, the words go on to review. They come back for the first time tomorrow.')
    expect(section(ru, 'learn')).toContain('Когда подборка закончена, слова встают на повторение. Первый раз они придут завтра.')
    for (const text of [section(en, 'learn'), section(ru, 'learn')]) expect(text).not.toMatch(/schedule|расписани/i)
  })

  it('"How it works", Spaced: the first-day fact is Learn\'s alone, and the line about the rating buttons is true of all four, "Soon" included', () => {
    for (const text of [spaced(en), spaced(ru)]) expect(text).not.toMatch(/next day|tomorrow|следующий день|завтра/i)
    expect(spaced(en)).toMatch(/^Words come back on a schedule\. Each time you get it right/)
    expect(spaced(ru)).toMatch(/^Слова возвращаются по расписанию\. Каждый раз, когда/)
    expect(spaced(en)).toContain('The small label on each rating button tells you when that answer brings the word back.')
    expect(spaced(ru)).toContain('Подпись на кнопке показывает, когда слово вернется после такого ответа.')
    for (const text of [spaced(en), spaced(ru)]) expect(text).not.toMatch(/small number|gap that answer gives|маленькое число|промежуток, который да[её]т/i)
    // what the buttons show: Again says ten minutes, the other three when the word comes back
    const card = { easeFactor: 2.5, interval: 3, repetitions: 2, nextReview: null } as never
    const labels = [1, 2, 3, 4].map((q) => formatWhen(previewInterval(card, q)))
    expect(labels).toEqual(['10 min', '4 days', '8 days', '10 days'])
  })

  it('"How it works", Learn: starring takes a word before the others and fills most of a day\'s new words, said in words (no figure to go stale); the button is called what it is called, and the text says WHERE the star is (in Words, not in Learn)', () => {
    const learn = [section(en, 'learn'), section(ru, 'learn')]
    expect(section(en, 'learn')).toContain(`To learn a word sooner, add it to the learning queue in Words, with the star on its row in the list or the ${en.words.learnSooner} button on the word's own page. Learn takes queued words before the others: they make up most of the new words each day, for as long as there are enough of them.`)
    expect(section(ru, 'learn')).toContain(`Чтобы выучить слово раньше, добавьте его в очередь изучения в разделе «Словарь»\u00a0— звездочкой в списке или кнопкой «${ru.words.learnSooner}» на странице слова. «Учить» предлагает слова из очереди изучения первыми: из них набирается большая часть новых слов дня, пока они есть.`)
    // the star is where the text says: on each row of the Words list, and as a button on the word's own page; Learn's own card has none
    expect(en.words.title).toBe('Words')
    expect(ru.words.title).toBe('Словарь') // the Russian text names the section by the name it has on screen
    expect(readFileSync('src/components/WordRow.tsx', 'utf8')).toContain('learnSoonerRow')
    expect(readFileSync('src/screens/WordDetail.tsx', 'utf8')).toContain('t.learnSooner')
    expect(readFileSync('src/screens/Learn.tsx', 'utf8')).not.toMatch(/learnSooner|toggleFavourite|applyFavorite\(/)
    for (const text of learn) expect(text).not.toMatch(/\d|%|percent|процент/)
    // and it is true of the code, for the sizes a day has: the stars take more than half of a batch (a batch of two is the one exception, exactly half)
    expect(STARRED_SHARE).toBeGreaterThan(0.5)
    for (let size = 1; size <= 30; size++) if (size !== 2) expect(starredSlots(size), `a batch of ${size}`).toBeGreaterThan(size / 2)
    expect(starredSlots(2)).toBe(1)
  })

  it('"How it works", Learn: a card also marks a word that is Rioplatense and a word that means something different here, in both languages, on every card that says it', () => {
    expect(section(en, 'learn')).toContain('Each card has the word, an example sentence and the translation, and it marks a word that is Rioplatense, or that means something different here.')
    expect(section(ru, 'learn')).toContain('На карточке слово, пример предложения и перевод; если слово местное или здесь значит другое, карточка это показывает.')
    expect(en.rio.pill).toBe('Rioplatense')
    expect(ru.rio.pill).toBe('риоплатское')
    expect([en.rio.meaningShift, ru.rio.meaningShift]).toEqual(['A different meaning in this region', 'В этом регионе другое значение'])
    // the cards that show them: Learn's, the word's, and Review's answer
    const pills = (file: string) => (readFileSync(file, 'utf8').match(/isRioplatenseWord\(word\) && <span className="wc-rio">\{strings\.rio\.pill\}<\/span>/g) ?? []).length
    expect(pills('src/components/WordCard.tsx')).toBe(1)
    expect(pills('src/components/ReviewCard.tsx')).toBe(2) // the question side and the answer side
    for (const file of ['src/components/WordCard.tsx', 'src/components/ReviewCard.tsx']) expect(readFileSync(file, 'utf8'), file).toContain('<RelationLines')
    expect(readFileSync('src/components/RelationBlock.tsx', 'utf8')).toContain('{shifted && <p className="wc-shift">{t.meaningShift}</p>}')
  })

  it('"How it works", Review: a session takes the most overdue words, about twenty at a time, and Continue starts another', () => {
    expect(REVIEW_SESSION_SIZE).toBe(20)
    // two sentences, not one joined by a semicolon
    expect(section(en, 'review')).toContain('A session takes the most overdue words, about twenty at a time. While more are due, Continue starts another.')
    expect(section(ru, 'review')).toContain('За один раз берутся самые просроченные слова, около двадцати. Пока есть что повторять, «Продолжить» начинает следующее занятие.')
    for (const text of [section(en, 'review'), section(ru, 'review')]) expect(text).not.toContain(';')
    expect(en.review.continue).toBe('Continue') // the buttons the sentence names
    expect(ru.review.continue).toBe('Продолжить')
    // the most overdue: of 30 due words (w30 has waited longest, w1 least), the session is the 20 that waited longest
    const now = new Date(2026, 9, 18, 12)
    const due = Array.from({ length: 30 }, (_, i) => makeWord(`w${i + 1}`, { repetitions: 2, nextReview: new Date(now.getTime() - (i + 1) * 3_600_000) }))
    const session = buildReviewSession(due, now)
    expect(session).toHaveLength(20)
    expect(session.map((w) => w.esWord).sort()).toEqual(due.slice(10).map((w) => w.esWord).sort())
  })

  it('"How it works", the schedule section is called for what it says (when a word comes back, not why), and is paragraphs, none of them long', () => {
    const heading = (map: { howItWorks: { sections: readonly { id: string; heading: string }[] } }) => map.howItWorks.sections.find((s) => s.id === 'spaced')!.heading
    expect(heading(en)).toBe('When a word comes back')
    expect(heading(ru)).toBe('Когда слово возвращается')
    for (const text of [heading(en), heading(ru)]) expect(text).not.toMatch(/\bwhy\b|почему/i)
    for (const map of [en, ru]) {
      const paragraphs = spaced(map).split('\n\n')
      expect(paragraphs).toHaveLength(4)
      for (const paragraph of paragraphs) expect(paragraph.split(/(?<=[.!?])\s+/).length, paragraph).toBeLessThanOrEqual(3)
    }
  })

  it('"How it works", Spaced and Learn: no two sentences in a row each carry a colon, in either language', () => {
    for (const [name, text] of [['en spaced', spaced(en)], ['ru spaced', spaced(ru)], ['en learn', section(en, 'learn')], ['ru learn', section(ru, 'learn')]]) {
      const sentences = text.split(/(?<=[.!?])\s+/)
      for (let i = 1; i < sentences.length; i++) expect(sentences[i - 1].includes(':') && sentences[i].includes(':'), `${name}: "${sentences[i - 1]}" / "${sentences[i]}"`).toBe(false)
    }
  })

  it('"How it works", Cloze: what it shows and what you do, then what Hint does, then what Reveal does, then where the words come from', () => {
    expect(section(en, 'cloze')).toBe('Cloze shows a sentence with a blank: type in the missing word, in any form. Hint shows the word\'s first letter and how many letters it has. Reveal shows the word itself, and the question counts as “Gave up”. The words here also come from the ones you have started learning.')
    expect(section(ru, 'cloze')).toBe('Упражнение «Пропуски» показывает предложение с пропуском: нужно вписать пропущенное слово в любой форме. «Подсказка» показывает первую букву слова и сколько в нем букв. «Ответ» показывает само слово, и вопрос засчитывается как «Не вспомнили». Слова здесь тоже берутся из тех, которые вы уже начали учить.')
    for (const map of [en, ru]) expect(section(map, 'cloze').split(/(?<=[.!?])\s/)).toHaveLength(4)
    // and it is what the screen does: a typed answer, a Hint button that shows the first letter and the length, and a Reveal button that gives the question up
    expect(en.practice.clozeHint).toBe('Type the missing word, in any form.')
    expect([en.practice.hint, en.practice.reveal]).toEqual(['Hint', 'Reveal'])
    expect([ru.practice.hint, ru.practice.reveal]).toEqual(['Подсказка', 'Ответ'])
    expect(buildHint('gato')).toBe('g***')
    expect(en.practice.outcome.gaveUp).toBe('Gave up') // the label the text names
    expect(ru.practice.outcome.gaveUp).toBe('Не вспомнили')
  })
})

describe('what a disabled tile and an empty state tell the person to do', () => {
  it('the practice tiles give their reason as a status, like the tiles beside them ("Nothing to review", "More tomorrow"), not as an order', () => {
    expect(en.practice.needWords).toBe('At least 5 words')
    expect(ru.practice.needWords).toBe('Не менее 5 слов')
  })

  it('"All caught up" is one phrase on Home and at the end of Review, in both languages (the old "All clear" / «Всё чисто» said nothing)', () => {
    expect(en.home.advice.allClear).toBe(en.review.allCaughtUp.replace(/!$/, ''))
    expect(ru.home.advice.allClear).toBe(ru.review.allCaughtUp)
  })

  it('the Hidden tab\'s empty text does not say "hidden" twice: its second sentence names the two places a word comes from, Learn and the placement test (the hide button\'s own label is a phrase, not repeated here)', () => {
    for (const [text, learn, test, word] of [
      [en.words.emptyHidden, 'in Learn', 'placement test', /\bhidden\b/gi],
      [ru.words.emptyHidden, 'в «Учить»', 'входном тесте', /скрытых/gi],
    ] as const) {
      expect(text).toContain(learn)
      expect(text).toContain(test)
      expect(text.match(word)).toHaveLength(1) // the first sentence says it; the second uses the verb
    }
  })

  it('the search placeholder in Russian is «Поиск слова»: a field for a word, not a count of languages', () => {
    expect(ru.words.searchPlaceholder).toBe('Поиск слова')
  })

  it('the Learn tile says more comes tomorrow, and says so differently for a goal of 0', () => {
    expect(en.home.learnCapReached).toBe('More tomorrow')
    expect(ru.home.learnCapReached).toBe('Новые слова завтра')
    expect(en.home.learnGoalOff).not.toBe(en.home.learnCapReached)
    expect(ru.home.learnGoalOff).not.toBe(ru.home.learnCapReached)
  })

  it('an empty list names the way out: Learn, or clearing the search and filters', () => {
    expect(en.words.emptyStarted).toContain('Learn')
    expect(ru.words.emptyStarted).toContain('«Учить»')
    expect(en.words.emptyFiltered).toContain('clear the filters')
    expect(ru.words.emptyFiltered).toContain('сбросьте фильтры')
    expect(en.words.clearSearchAndFilters).toBe('Clear search and filters')
    expect(ru.words.clearSearchAndFilters).toBe('Сбросить поиск и фильтры')
  })

  it('a translation failure shows no status code and no "try again" the form has no button for', () => {
    for (const map of [en, ru]) {
      for (const text of [map.words.enrich.timeout, map.words.enrich.network, map.words.enrich.other(500)]) expect(text).not.toMatch(/\d/)
    }
    expect(offenders(enTexts.filter((t) => /enrich\.(timeout|network|other)/.test(t.path)), /try again/i)).toEqual([])
  })

  it('the region choice that means both countries says so, and the hint names it', () => {
    expect(en.words.form.regionBoth).toBe('Both countries or unknown')
    expect(ru.words.form.regionBoth).toBe('Обе страны или неизвестно')
    expect(en.words.form.regionHint).toContain(en.words.form.regionBoth)
    expect(ru.words.form.regionHint).toContain(ru.words.form.regionBoth)
  })

  it('the Cloze screen has an instruction line in both languages, one sentence', () => {
    for (const hint of [en.practice.clozeHint, ru.practice.clozeHint]) {
      expect(hint.length).toBeGreaterThan(10)
      expect(hint.match(/[.!?](\s|$)/g)).toHaveLength(1)
    }
  })

  it('the search placeholder is short enough for 320px (the width itself is checked in the browser)', () => {
    expect(en.words.searchPlaceholder.length).toBeLessThanOrEqual(34)
    expect(ru.words.searchPlaceholder.length).toBeLessThanOrEqual(30)
  })
})

describe('what the placement test says about itself', () => {
  it('before the first set: it is only so the app can work out where to start you (one sentence, in both languages, no score and no number)', () => {
    expect(en.onboarding.placement.purpose).toBe('This test is only here so the app can work out where to start you.')
    expect(ru.onboarding.placement.purpose).toBe('Этот тест нужен только для того, чтобы приложение поняло, с каких слов начать обучение.')
    for (const text of [en.onboarding.placement.purpose, ru.onboarding.placement.purpose]) {
      expect(text.match(/[.!?](\s|$)/g)).toHaveLength(1)
      expect(text).not.toMatch(/\d|score|wrong|correct|балл|правильно|неправильно/i)
    }
  })

  it('in the result: the starting point is approximate and corrects itself, because Learn keeps mixing in easier words', () => {
    const en_ = en.onboarding.placement.resultApprox
    const ru_ = ru.onboarding.placement.resultApprox
    for (const phrase of ['approximate', 'corrects itself', 'easier words', 'within a few days']) expect(en_).toContain(phrase)
    for (const phrase of ['приблизительная', 'со временем уточняется', 'более лёгкие слова', 'за несколько дней']) expect(ru_).toContain(phrase)
    expect(en_).not.toMatch(/\d|score/i)
  })

  it('and that is true: Learn draws a share of every batch from below the start (about a third), which the sentence relies on', () => {
    expect(LOWER_SHARE).toBeGreaterThan(0.2)
    expect(LOWER_SHARE).toBeLessThan(0.4)
  })
})

describe('typography: a dash never starts a line', () => {
  it('every dash in a Russian string has a non-breaking space before it, never a plain one (the strings, and the Russian text of What\'s new)', async () => {
    expect(offenders(ruTexts, / [—–]/)).toEqual([])
    const { WHATS_NEW } = await import('./data/whatsNew')
    const news = WHATS_NEW.flatMap((entry) => [entry.ru.title, entry.ru.text].map((text) => ({ path: entry.id, text })))
    expect(news.length).toBeGreaterThan(5)
    expect(offenders(news, / [—–]/)).toEqual([])
    expect(ru.topics.mixer.lead).toContain('вправо — тема')
  })
})
