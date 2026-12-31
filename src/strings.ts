// Every user-facing string lives here. `en` is the canonical map (the key set); src/strings.ru.ts has the same keys in Russian, and a
// test fails if the two differ in either direction. `strings` reads whichever the interface language is (src/lib/language.ts) at the moment
// a value is read, so a screen shows the language that is current when it renders.
//
// Two kinds of text, kept apart on purpose:
//  - UI chrome (buttons, headings, labels, status text, summaries, confirmations): follows the interface language. Debug stays English.
//  - Word content, which follows the translation flags (see data/translations.ts), not the interface language: `wordContent` and `card`
//    below have an `en` and a `ru` half in BOTH maps and are picked by the flag, plus data from the dictionary or overlay
//    (translations, overlay notes, the Cloze cue). The register labels (informal, vulgar, …) are chrome: they live in `rio`.
//
// Plurals: a string that depends on a count calls `plural(n, forms)`, which picks the form the current language uses for that number
// (English has two, Russian three: 1 слово / 2 слова / 5 слов).
import { getLanguage, type UiLanguage } from './lib/language'
import { plural } from './lib/plural'
import { card, debug, wordContent } from './strings.shared'
import { ru } from './strings.ru'

export { plural }

export const en = {
  appTitle: 'Riopalabras',

  common: {
    back: 'Back',
    retry: 'Retry',
    backToHome: 'Back to home',
    loading: 'Loading your words…',
    reload: 'Reload',
    signInPrompt: 'Open inside Telegram to sign in.',
    loadFailed: (message: string) => `Couldn't load your data: ${message}`,
  },

  // One-time hints (data/hints.ts): the snackbar after adding a word to the learning queue, the two bubbles, the tour on Home.
  hints: {
    queuedNote: 'Added to the learning queue',
    openLearn: 'Open Learn',
    queuedTile: (n: number) => `queued: ${n}`,
    gotIt: 'Got it',
    wordQueue: 'Want to learn this word? Add it — it will show up in Learn before the others',
    reviewRating: 'Rate how well you remembered the word — that decides when it comes back.',
    reviewSpacing: "A word sticks best when you repeat it just as you start to forget it. That's why hard words come back more often, and familiar ones less and less.",
    homeWotd: 'A new local word every day, just to get acquainted. To learn words, go to Learn',
    // the bubble on Home's «Your topics» row, once
    topicsRow: 'Here you can set which topics come up more often in new words and phrases.',
    tour: {
      label: 'A quick tour of the app',
      step: (n: number, of: number) => `${n} of ${of}`,
      next: 'Next',
      done: 'Done',
      skip: 'Skip',
      learn: { title: 'Learn', text: 'New words. Swipe through the cards — each word is saved to your vocabulary.' },
      review: { title: 'Review', text: 'Words come back here when it is time to recall them. Start your day with a review.' },
      practice: { title: 'Practice', text: 'Exercises on words you have already learned.' },
      words: { title: 'Words', text: 'All the words, with search. You can add a word of your own here too.' },
      wotd: { title: 'Word of the day', text: 'A new local word every day, just to get acquainted.' },
      bot: { title: 'A word by voice', text: "Don't know how to say something in Spanish? Tell the bot in Russian, by voice or in text: it will show the translation and add the word to your learning." },
    },
  },

  home: {
    toReviewToday: 'To review today',
    newToLearn: 'New to learn',
    learn: 'Learn',
    learnWithCount: (n: number) => `Learn new words (${n})`,
    learnCapReached: 'More tomorrow',
    learnGoalOff: 'Daily goal is 0',
    learnPoolEmpty: 'No new words available',
    // the card that tells people about the bot (the quick word): the line, the button that opens the bot's chat, and the name of the close button
    botCard: { text: 'Tell the bot a word in Russian — it goes straight into your learning', open: 'Open the bot', close: 'Close' },
    reviewWithCount: (n: number) => `Review due words (${n})`,
    reviewNothingDue: 'Nothing to review',
    degradedTables: { user_favorites: 'learning queue', user_hidden_words: 'hidden words' } as Record<string, string>,
    degraded: (tables: string[]) => `Couldn't load your ${tables.join(' and ')} yet. Retrying in the background.`,
    degradedHiddenWarning: 'Words you hid may still show up until it loads.',
    retryNow: 'Retry now',
    streak: (n: number) => `${n}-day streak`,
    // The one line under the streak: what to do today (src/data/advice.ts). N in reviewFirst is the real number due, which may be more than one session.
    advice: {
      // `perSession` is the size of one Review session: when more words than that are due, the line names this session's portion and the whole ("20 of 112 words today"),
      // not the pile; with that many or fewer it says how many are waiting. (After a session it is said again of what is left: the portion is always taken from what is due now.)
      reviewFirst: (n: number, perSession: number) => (n > perSession ? `Review first — ${perSession} of ${n} words today` : `Review first — ${n} ${plural(n, { one: 'word is', other: 'words are' })} waiting`),
      learnNew: (n: number) => `Nothing to review — ${n} new ${plural(n, { one: 'word', other: 'words' })} ready`,
      allDoneToday: 'Done for today',
      // The end of the day, once new words were learned: what was done and what comes next (src/data/dayEnd.ts). The numbers are real: today's new words, the reviews that fall
      // tomorrow, and the new words a day offers. A part with nothing in it is left out.
      doneToday: (learned: number, reviews: number, fresh: number) => {
        const word = (n: number) => plural(n, { one: 'word', other: 'words' })
        const parts = []
        if (reviews > 0) parts.push(`${reviews} ${plural(reviews, { one: 'review', other: 'reviews' })}`)
        if (fresh > 0) parts.push(reviews > 0 ? `${fresh} new` : `${fresh} new ${word(fresh)}`)
        return `Today: ${learned} new ${word(learned)}.${parts.length > 0 ? ` Tomorrow: ${parts.join(' and ')}.` : ''}`
      },
      practiceToday: 'Today\'s words are ready to practise.',
      poolEmpty: 'No new words left — add your own, or practise',
      allClear: 'All caught up',
    },
    // How far today is from counting for the streak (the daily goal in cards, up to 10): shown until the day counts, then nothing.
    streakToday: (done: number, needed: number) => `${done} / ${needed} today`,
    // the letters under the week of dots, Monday first
    weekdays: ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as readonly string[],
    streakDots: (active: number, counted: number) => `Active on ${active} of the last 7 days${counted > 0 ? `, goal reached on ${counted}` : ''}`,
    wotdTitle: 'Word of the day',
    // what a screen reader says for the whole row (it is one button): the label, the word, its translation
    wotdAria: (word: string, translation: string) => `Word of the day: ${word}${translation ? `, ${translation}` : ''}`,
    // the dock under the tiles: new words learned today against the daily goal (the status row above counts cards of every kind, so this says "new words")
    progress: (done: number, goal: number) => `New words today: ${done} of ${goal}`,
    progressReached: (done: number, goal: number) => `Daily goal reached: ${done} of ${goal}`,
    // the panel that opens over the dock from the Practice tile, holding Matching and Cloze
    practicePanel: 'Practice exercises',
    // action tiles: the label, one line under it that says what the tile is for (the three modes are named in Latin letters in English; in Russian they are translated, and the name alone did not
    // say it), and, in its place, why a tile is disabled. Matching and Cloze: in English the Spanish word under them, in Russian a short Russian line (never Spanish: the Russian interface has no English or Spanish labels).
    tiles: {
      learn: { label: 'Learn', sub: 'new words' },
      review: { label: 'Review', sub: 'recall what you learned' },
      // in place of that line, once more words are due than a session holds: the tile's count is the session's portion, and this says out of how many
      reviewOf: (n: number) => `of ${n}`,
      practice: { label: 'Practice', sub: 'exercises' },
      matching: { label: 'Matching', sub: 'parejas' },
      cloze: { label: 'Cloze', sub: 'completar' },
    },
    wordsButton: 'Words',
    settingsButton: 'Settings',
    // the same button while there is something unread in "What's new" (the dot is decoration; this says it)
    settingsButtonNew: 'Settings, something new',
    unsavedProgress: "Some progress hasn't been saved yet. Retrying…",
    signInRejected: "Your progress can't be saved: the sign-in was refused. Retry, or close and reopen the app to sign in again.",
  },

  // Topic sets (behind the topic_sets flag): words and phrases by situation, opened from a row on Home.
  topics: {
    // Home: the row that shows how the topics stand, and the card that tells people who already learn about the mixer
    row: {
      label: 'Your topics',
      // what the row says about progress: out of the topics marked Important when there are any (a total that means something), otherwise only what has been learned from the topics
      learned: (n: number) => `Learned from topics: ${n}`,
      learnedPriority: (n: number, total: number) => `Important topics: ${n} of ${total} learned`,
      usual: 'All topics evenly',
      important: (names: string) => `Important: ${names}`,
      custom: 'Set up for you',
      aria: (learned: string, line: string) => `Your topics. ${learned}. ${line}`,
    },
    card: { text: 'Choose which topics matter to you', open: 'Choose', close: 'Close' },
    // Settings → Learning: the row that opens the mixer
    settingsRow: 'Topics',
    settingsUsual: 'All topics evenly. Choose which matter to you.',
    settingsCustom: 'Set up for you. Change which topics come first.',
    // the mixer: where each topic stands, and the share of phrases
    mixer: {
      title: 'Your topics',
      lead: 'What do you need first? Slide right and the topic comes up more often, left and it comes up less often.',
      topicsHead: 'Topics',
      scaleHint: 'right: more often',
      // what the settings mean in practice, under the lead: worked out from the daily goal and the sliders as they are now (src/data/topicMix.ts mixEffect)
      effect: {
        noGoal: 'Your daily goal is 0 new words, so topics are not used.',
        tooSmall: (goal: number) => `At ${goal} a day topics are not used: words come in order of frequency.`,
        allOff: 'All topics are off: new words come in order of frequency, without topics.',
        // step 0: no phrases; step 1: a phrase now and then; step 2: half of the topics' places (a range)
        wordsOnly: (goal: number, total: number) => `At your goal of ${goal} a day: about ${total} ${total === 1 ? 'word' : 'words'} from topics, the rest are the most common words.`,
        withPhrases: (goal: number, total: number, phrases: string) => `At your goal of ${goal} a day: about ${total} from topics (${phrases}), the rest are the most common words.`,
        phrasesSometimes: 'sometimes a phrase',
        phrases: (low: number, high: number) => {
          const noun = (n: number) => (n === 1 ? 'phrase' : 'phrases')
          return low === 0 ? `of them up to ${high} ${noun(high)}` : low === high ? `of them ${low} ${noun(low)}` : `of them ${low}–${high} phrases`
        },
        important: (important: string, usual: string) => `A topic set to “${important}” comes up twice as often as one set to “${usual}”; one or two important topics work best.`,
        custom: 'Topics follow your settings: further right, more often; further left, less often.',
        even: 'All topics come up evenly.',
        queued: 'Words in your learning queue come first, so topics get fewer places.',
      },
      // an inline note (no limit is enforced) once a third topic is set to Important
      crowded: 'The more important topics, the less often each one comes up. One or two work best.',
      counts: (words: number, phrases: number) => `${words} ${words === 1 ? 'word' : 'words'} · ${phrases} ${phrases === 1 ? 'phrase' : 'phrases'}`,
      save: 'Save',
      // the toast on the screen the person returns to; `tile` is the name of the Learn tile on Home
      saved: (tile: string) => `Saved. The change applies the next time you open ${tile} — even today.`,
      unsaved: { title: 'Save changes?', body: 'You changed your topics. If you do not save, everything stays as it was.', discard: "Don't save", save: 'Save' },
      phraseTitle: 'Words and phrases',
      phraseLabel: 'Share of phrases',
      phraseSteps: ['No phrases', 'A few', 'Half'],
      phraseHints: [
        'Only words. You can still add phrases yourself on a topic page.',
        'About one new item in four from the topics is a phrase.',
        'About one new item in two from the topics is a phrase.',
      ],
      levels: ['Not needed', 'Less often', 'Usual', 'More often', 'Important'],
      sliderLabel: (name: string) => `${name}: how often`,
      openTopic: (name: string) => `Open topic: ${name}`,
      reset: 'Reset: everything as usual',
      note: 'Topics give about half of the new words each day; the rest are the most common words. When a topic has no new words left, they go in the usual order again. What you learned from topics stays in review.',
    },
    // the step of the intro
    onboarding: {
      title: 'Mark what matters to you',
      text: 'Tap what you need first: those words will come up more often.',
      phraseQuestion: 'What matters more: words or conversational phrases?',
      loading: 'Loading the topics…',
      failed: "Couldn't load the topics. You can choose them later on Home.",
    },
    loading: 'Loading topics…',
    loadFailed: "Couldn't load the topics. Check your connection and try again.",
    openTopic: (name: string) => `Open topic: ${name}`,
    // the chips at the top of a topic: a count, then what it counts
    chips: {
      learned: (n: number) => `${n} learned`,
      learning: (n: number) => `${n} learning`,
      queued: (n: number) => `${n} queued`,
      new: (n: number) => `${n} new`,
    },
    segmentsLabel: 'Words or phrases',
    segments: { words: 'Words', phrases: 'Phrases' },
    addAll: (n: number) => `Add all new (${n})`,
    allAdded: 'Everything here is added',
    wordsNote: (goal: number) => (goal > 0 ? `They join the learning queue and are taught at your pace: ${goal} new words a day, together with the rest.` : 'They join the learning queue. Your daily goal is off, so Learn gives no new words until you turn it on.'),
    phrasesNote: 'Phrases are saved as your own words: you can edit and delete them.',
    add: '+ Add',
    addAria: (head: string) => `Add ${head} to the learning queue`,
    state: { learned: 'Learned', learning: 'Learning', queued: 'Queued' },
    kind: { phrase: 'phrase', expression: 'expression', idiom: 'idiom' } as Record<string, string>,
    addedNote: (n: number) => `Added to the learning queue: ${n}`,
    confirm: {
      wordsTitle: (n: number) => `Add ${n} ${plural(n, { one: 'word', other: 'words' })}?`,
      phrasesTitle: (n: number) => `Add ${n} ${plural(n, { one: 'phrase', other: 'phrases' })}?`,
      // `time` is "about 3 days" / "about 2 weeks", or null when the daily goal is off
      wordsBody: (goal: number, perDay: number, time: string | null) =>
        time === null
          ? 'They join the learning queue, the most useful for this situation first. Your daily goal is off, so nothing will be taught until you turn it on in Settings.'
          : `They join the learning queue, the most useful for this situation first. You learn ${goal} new words a day, up to ${perDay} of them from the ones you added, so it will take ${time}. You can change your goal in Settings.`,
      phrasesBody: 'They are saved as your own words and join the learning queue, the most useful first. You can edit or delete them at any time.',
      about: (n: number, unit: 'days' | 'weeks') => (unit === 'days' ? `about ${n} ${plural(n, { one: 'day', other: 'days' })}` : `about ${n} ${plural(n, { one: 'week', other: 'weeks' })}`),
      cancel: 'Cancel',
      ok: 'Add',
    },
  },

  // The Words screen: browse, search and manage the dictionary. English chrome.
  words: {
    title: 'Words',
    detailTitle: 'Word',
    searchPlaceholder: 'Spanish, English or Russian',
    searchLabel: 'Search words',
    segments: { all: 'All', started: 'Started', hidden: 'Hidden' },
    segmentsLabel: 'Which words',
    // the two buttons under the segments, each opening a bottom sheet
    filtersButton: 'Filters',
    sortButton: (current: string) => `Sort: ${current}`,
    filtersActive: (n: number) => `${n} ${plural(n, { one: 'filter', other: 'filters' })} on`,
    sheet: {
      close: 'Close',
      filtersTitle: 'Filters',
      clearAll: 'Clear all',
      sortTitle: 'Sort by',
      progress: 'Progress',
      showOnly: 'Show only',
      partOfSpeech: 'Part of speech',
      anyProgress: 'Any',
    },
    // what the stages are called to the user (the Progress filter; the code keeps new / learning / wellLearned / reference, see wordStatus). "Due now" is not a stage: it is its own switch.
    stages: { new: 'New', learning: 'Learning', wellLearned: 'Well learned', reference: 'Reference only' },
    // One action, one name everywhere (the row's star, the detail button, the word of the day, the filter): the learning queue. The star puts a word ahead in Learn and
    // clears itself when Learn has taught the word, so "In the learning queue" is only ever true of a word that is waiting. It is not a bookmark, and it is not an order:
    // Learn still teaches every other word in the end (the hint beside the button says "ahead of the others"). The filter chip is the short form.
    favourites: 'Queued',
    pos: { verb: 'Verbs', noun: 'Nouns', adj: 'Adjectives', adv: 'Adverbs' },
    sorts: { frequency: 'Frequency', az: 'A to Z', due: 'Due soonest', recent: 'Recently studied', random: 'Random' },
    bestMatch: 'Best match',
    // short part-of-speech tags on a row
    posTag: { n: 'noun', v: 'verb', adj: 'adj', adv: 'adv', 'adj, adv': 'adj, adv', 'adj, n': 'adj, noun', phrase: 'phrase', expression: 'expression', idiom: 'idiom', pron: 'pron', num: 'num', prep: 'prep', determiner: 'det', conj: 'conj', interj: 'interj', letter: 'letter', contraction: 'contr', art: 'art' } as Record<string, string>,
    due: 'Due now',
    // the detail screen's State line: the word's kind (a due word keeps its stage; "due now" is a note under Next review)
    kindName: { hidden: 'Hidden', reference: 'Reference only', new: 'New', learning: 'Learning', wellLearned: 'Well learned' } as Record<string, string>,
    // The star on a list row has no visible text (the translation needs the room); this is its accessible name, the same whether it is pressed or not.
    // Above the list, while no word is starred yet: the same idea with the star it is about (the list's rows have no room for words).
    learnSoonerListHint: 'Tap the star on a word to add it to the learning queue: it goes into Learn ahead of the others.',
    learnSoonerRow: (word: string) => `Add ${word} to the learning queue`,
    // The detail screen's button (and the word of the day's): what it does, and, once it is on, what is so. Only a word that is waiting carries the star (starred.ts), so the
    // second is never a claim about a word Learn has taught or will not teach. Tapping the second one takes the word out again.
    learnSooner: 'Add to learning queue',
    learnSoonerOn: 'In the learning queue ✓',
    // The line next to that button, and the description the list's stars point at: what it does (the name alone does not say Learn has an order). Said no more exactly than it holds whatever the queue does: starred words lead a batch, up to a share of it, oldest first (starred.ts).
    learnSoonerHint: 'The word goes into Learn ahead of the others.',
    // the user's own words: add (the "+" in the header), edit and delete from the detail
    custom: 'Custom',
    addWord: 'Add a word',
    // the visible face of the "+" in the header: a part of its name above ("Add" is in "Add a word"), so a screen reader hears the whole phrase
    addWordShort: 'Add',
    customMark: 'Added by you',
    editWord: 'Edit',
    deleteWord: 'Delete',
    added: 'Added, and put in the learning queue.',
    saved: 'Saved.',
    deleteTitle: (word: string) => `Delete “${word}”?`,
    deleteBody: 'The word is removed from your list. If you add the same word again later, the progress you made with it comes back.',
    deleteConfirm: 'Delete',
    deleteCancel: 'Cancel',
    form: {
      addTitle: 'Add a word',
      editTitle: 'Edit word',
      spanish: 'Spanish word or phrase',
      spanishHint: 'A word, or a phrase of up to six words. Up to 50 characters.',
      pos: 'Part of speech',
      posNames: { v: 'Verb', n: 'Noun', adj: 'Adjective', adv: 'Adverb', custom: 'Other', phrase: 'Phrase', expression: 'Expression', idiom: 'Idiom' } as Record<string, string>,
      // a phrase has no part of speech: it has a kind, asked for after the lookup (which guesses it) instead of before it
      phraseKind: 'Kind of phrase',
      phraseKindHint: 'Phrase: words used together. Expression: a set formula or question. Idiom: the meaning is not in the words.',
      continue: 'Continue',
      change: 'Change',
      problems: {
        empty: 'Type the Spanish word.',
        'too-many-words': 'A phrase can have up to six words.',
        characters: 'A phrase can only have letters and the marks ¿ ? ¡ ! , . ; : -',
        'too-long': 'That is longer than 50 characters.',
        pos: 'Pick a part of speech.',
        translations: 'Both translations are needed: a word with only one cannot be taught or reviewed.',
      } as Record<string, string>,
      // the word is already there: say where it matched
      duplicate: (typed: string, existing: string, via: 'es_word' | 'es_rioplatense' | 'overlay' | 'alias') =>
        via === 'es_word' ? `“${existing}” is already in your words.` : via === 'alias' ? `“${typed}” is already in your words, as another name for “${existing}”.` : `“${typed}” is already in your words, as the Rioplatense form of “${existing}”.`,
      openExisting: (word: string) => `Open “${word}”`,
      looking: 'Looking up a translation…',
      retry: 'Try the lookup again',
      fillMyself: 'Fill it in myself',
      ru: 'Russian translation',
      en: 'English translation',
      translationsHint: 'Both translations are needed: a word with only one cannot be taught or reviewed.',
      example: 'Example sentence (optional)',
      exampleEn: 'Example in English (optional)',
      exampleRu: 'Example in Russian (optional)',
      rioplatenseForm: 'Rioplatense form',
      rioplatenseFormHint: 'For a standard word: the everyday Rioplatense word used instead, such as “agarrar” for “coger”. Leave it empty if there is none. Clear it if the lookup got it wrong.',
      rioplatenseCheck: 'This word is Rioplatense',
      rioplatenseHint: 'The region, register and standard word below only show on the card when this is on.',
      region: 'Region',
      regionHint: 'Where a Rioplatense word is used. Pick “Both countries or unknown” if it is used in both, or you are not sure.',
      regionBoth: 'Both countries or unknown',
      regionNames: { ar: 'Argentina only', uy: 'Uruguay only' } as Record<string, string>,
      register: 'Register',
      registerNames: { neutral: 'Neutral', informal: 'Informal', vulgar: 'Vulgar', offensive: 'Offensive', pejorative: 'Pejorative' } as Record<string, string>,
      unknown: 'Unknown',
      standard: 'Standard Spanish equivalent',
      standardHint: 'For a Rioplatense word: the standard word, such as “calabacín” for “zapallito”. Optional.',
      filled: 'Filled in automatically. Change anything before you save.',
      // The lookup says the word as typed is not a Spanish word: with a likely spelling it asks, without one it only says so. Never blocks saving.
      spelling: {
        didYouMean: (suggestion: string) => `Did you mean ${suggestion}?`,
        notRecognised: (word: string) => `“${word}” was not recognised as a Spanish word.`,
        notRecognisedSave: (word: string) => `“${word}” was not recognised as a Spanish word. You can still save it.`,
        use: (suggestion: string) => `Use ${suggestion}`,
        keep: (word: string) => `Keep ${word}`,
      },
      save: 'Save',
      cancel: 'Cancel',
      discardTitle: 'Discard this word?',
      discardBody: 'What you filled in will be lost.',
      discard: 'Discard',
      keepEditing: 'Keep editing',
    },
    // why a translation could not be filled in; the form is always left open to type it by hand
    enrich: {
      offline: "You're offline, so the translation can't be filled in. Type it yourself.",
      unauthorized: "Your sign-in wasn't accepted, so the translation can't be filled in. Type it yourself, or close and reopen the app.",
      dailyQuota: (usage: number, limit: number) => `You've used ${usage} of ${limit} automatic ${plural(limit, { one: 'translation', other: 'translations' })} today. Type it yourself, or try again tomorrow.`,
      rateLimit: 'Too many requests. Try again in a minute, or type it yourself.',
      busy: 'The translation service is busy right now. Try again in a little while, or type it yourself.',
      // the service's own daily limit: said with the hours left until it starts again (00:00 UTC, so the same moment for everyone)
      capacity: (hours: number) =>
        hours < 1
          ? 'Automatic translation is used up for today. It comes back in less than an hour. Type it yourself, or try again then.'
          : `Automatic translation is used up for today. It comes back in about ${hours} ${plural(hours, { one: 'hour', other: 'hours' })}. Type it yourself, or try again then.`,
      unavailable: 'Automatic translation is unavailable for now. Type the translation yourself.',
      timeout: "The translation service didn't answer in time. Type the translation yourself.",
      network: "Couldn't reach the translation service. Type the translation yourself.",
      noResult: 'The service had no translation for this word. Type it yourself.',
      other: (_status: number | null) => 'The translation service is not working right now. Type the translation yourself.',
    },
    bringBack: 'Bring back',
    bringBackWord: (word: string) => `Bring back ${word}`,
    emptyStarted: 'Nothing started yet. Start with Learn on the home screen.',
    emptyAll: 'No words.',
    emptyHidden: 'No hidden words yet. Words you hide in Learn, or tick in the placement test, appear here.',
    emptyFiltered: 'No words match. Try another search, or clear the filters.',
    clearSearchAndFilters: 'Clear search and filters',
    // under "No words match", for a search of one word or a phrase (up to six words) in Latin letters with no filter on: opens the add form with it typed in
    addAsOwn: (word: string) => `Add “${word}” as your own Spanish word`,
    // the same under a search of two to six words
    addAsOwnPhrase: (phrase: string) => `Add “${phrase}” as your own Spanish phrase`,
    count: (shown: number) => `${shown} ${plural(shown, { one: 'word', other: 'words' })}`,
    open: (word: string) => `Open ${word}`,
    detail: {
      progress: 'Progress',
      scheduling: 'Scheduling details',
      state: 'State',
      repetitions: 'Repetitions',
      interval: 'Interval',
      nextReview: 'Next review',
      notScheduled: 'Not scheduled',
      dueNow: 'due now',
      ease: 'Ease factor',
      easeHint: 'the higher, the less often the word comes back',
      noteHidden: 'Hidden, so it stays out of Learn, Review and practice. Its progress is kept: if you bring it back, it carries on where it left off.',
      noteReference: (why: string) => `Reference only: ${why}, so it is never in Learn or Review.`,
      reasonPos: 'this kind of word is not drilled',
      reasonNoTranslation: 'it has no translation yet',
    },
  },

  // The gap before a word comes back, as the rating buttons and the word detail abbreviate it ("3d", "2mo").
  interval: {
    days: (n: number) => `${n}d`,
    months: (n: number) => `${n}mo`,
    years: (n: number) => `${n}y`,
    // under a rating button: when the word comes back (see formatWhen)
    when: {
      minutes: (n: number) => `${n} min`,
      tomorrow: 'tomorrow',
      days: (n: number) => `${n} days`,
      weeks: (n: number) => `${n} wk`,
      months: (n: number) => `${n} mo`,
    },
  },

  theme: {
    names: { system: 'System', light: 'Light', dark: 'Dark' } as Record<string, string>,
  },

  // The Settings screen. English chrome.
  settings: {
    title: 'Settings',
    learning: 'Learning',
    dailyGoal: 'Daily goal',
    dailyGoalHint: 'New words per day',
    // the arithmetic behind the number, not advice: every learned word comes back, so the goal sets the review load (checked against the scheduler in reviewLoad.test.ts)
    dailyGoalWhy: 'Every word you learn comes back for review: at five new words a day that is roughly 20 to 30 reviews a day within a couple of months. A bigger goal is a real choice too: at ten a day the reviews come to about twice as many.',
    decrease: 'Decrease the daily goal',
    increase: 'Increase the daily goal',
    // from 16 up the day is split into Learn batches of 10 (as in the Flutter app)
    sessionsNote: "A goal of 16 or more is split into batches of 10 words, so you'll come back to Learn between them.",
    translation: 'Translations',
    translationHint: 'Show Russian, English or both. One stays on.',
    // a switch for the Russian interface only (it is not on the screen in English): the Cyrillic transcription after a headword
    transcription: 'Cyrillic transcription',
    transcriptionHint: 'The pronunciation is approximate, a guide for beginners. In Rioplatense, ll and y sound like “sh”.',
    transcriptionMore: 'More on pronunciation',
    guessFirst: 'Guess the translation first',
    guessFirstHint: 'In Learn, the translation stays hidden until you open the card.',
    russian: 'Russian',
    english: 'English',
    language: 'Language',
    uiLanguage: 'App language',
    // each in its own language, in both maps: a person has to be able to find their own
    uiLanguageNames: { en: 'English', ru: 'Русский' } as Record<string, string>,
    appearance: 'Appearance',
    theme: 'Theme',
    notifications: 'Notifications',
    reminder: 'Reminders',
    reminderHint: 'They come only if you have not studied yet today and something is waiting.',
    // the times of the reminders (shown while they are on): one to three, on the person's own clock
    reminderTimes: 'When to remind',
    reminderTimesHint: 'On your clock. Up to three times a day.',
    reminderTimeLabel: 'Reminder time',
    reminderTimeRemove: 'Remove this time',
    reminderTimeAdd: '+ Add a time',
    reminderTimesMax: 'At most three reminders a day.',
    reminderDeclined: "Telegram did not allow messages. You can allow them from the bot's chat.",
    reminderFailed: 'Could not save this. Check your connection and try again.',
    // shown under a switch that is on: why nothing arrives (the user cannot change either; turning it off and on again clears them)
    reminderPaused: 'Paused: nothing was studied after several reminders. Reminders resume when you study again.',
    // two steps, in order: pressing Start alone does not clear the flag the job set, switching it off and on again does
    reminderUnreachable: "Open the bot's chat and press Start, then switch this off and on again. Pressing Start alone is not enough.",
    about: 'About',
    aboutApp: 'About Riopalabras',
    bot: 'Open the bot',
    aboutText: 'Learn the Spanish of Uruguay and Argentina one word at a time. Your progress is saved to your account.',
    placementTest: 'Take the placement test',
    placementNone: 'Mark the words you already know, so Learn starts at the right point.',
    placementDone: 'Learn starts from a harder point than the most common words.',
    howItWorks: 'How it works',
    whatsNew: "What's new",
    // the row's name while it has a dot
    whatsNewUnread: "What's new, unread",
    runIntro: 'Run the intro again',
    showHints: 'Show hints again',
    debug: 'Debug',
    debugLock: 'Lock Debug',
  },

  // About (opened from Settings > About): what the app is, who made it, where its words come from, what happens to the data, how to support it.
  // {tokens} are pieces drawn by the screen (links, an address); the addresses themselves are in src/lib/links.ts.
  about: {
    title: 'About',
    what: { heading: 'What this is', text: "A language for living in Uruguay and Argentina. I didn't have the vocabulary myself — so I made this app." },
    author: { heading: 'Author', name: 'Valeriy Kriukov', telegram: 'Telegram' },
    sources: {
      heading: 'Sources',
      // Only what was checked: the frequencies are hermitdave/FrequencyWords' (CC BY-SA 4.0, its README), the list is doozan/spanish_data's (CC BY 4.0, its LICENSE),
      // and that README credits FreeLing for part-of-speech tagging. The figure is the dictionary's size to the nearest fifty: a test fails when the dictionary moves away from it.
      text: 'The base word list is about 4,750 Spanish words, ranked by how often they appear in film and TV subtitles. The frequencies come from {hermitdave} (CC BY-SA 4.0); the list was taken from {doozan} (CC BY 4.0), which credits FreeLing for part-of-speech tagging. The translations, example sentences and regional notes were made for this app with AI (Google Gemini). The regional notes were partly checked against the DAMER dictionary of the Association of Spanish Language Academies and a questionnaire answered by native speakers in Uruguay.',
      licence: 'The base word list is distributed under {licence}.',
    },
    data: {
      heading: 'Your data',
      text: 'Your progress, your own words and your settings are stored under your Telegram account. The privacy policy lists exactly what is kept and who else receives it; to have your data deleted, write to us.',
      privacy: 'Privacy policy',
      deleteHint: 'To have your data deleted',
    },
    support: { heading: 'Support', text: "It's free; if it helped, you can {coffee}.", coffee: 'buy me a coffee' },
    version: 'Version',
  },

  // The privacy page (privacy.html, at /privacy): short, plain, in a person's voice. Every claim is checked against the code in a test
  // (src/screens/Privacy.test.ts); the account address is drawn from src/lib/links.ts, the last-updated date is src/lib/privacy.ts.
  // Deletion: the owner ran a catalogue query on the live database (2026-10-19): all ten tables that have user_id cascade on delete of the auth user
  // (enrichment_usage, feedback, reminders, review_log, user_daily_metrics, user_favorites, user_hidden_words, user_progress, user_settings, user_words),
  // so the page says deleting the account removes everything stored under it. Telegram's own history and the hosts' logs are outside the database and are said to be.
  // src/screens/Privacy.test.ts fails when the code starts to use a table that is not in that verified list.
  privacy: {
    title: 'Privacy',
    pageTitle: 'Privacy · Riopalabras',
    intro: 'Riopalabras is a free app for learning the Spanish of Uruguay and Argentina, inside Telegram. Here is what it keeps and who else sees it.',
    updated: (date: string) => `Last updated: ${date}`,
    language: 'Language',
    sections: [
      {
        id: 'stored',
        heading: 'What it keeps',
        paragraphs: [
          'Your account comes from your Telegram ID, with your first name and username (if any) and a made-up email-style address like {email}; it is not a real mailbox and nothing is sent to it.',
          "Under it: your progress on each word, your settings, the words you add yourself, and the words you add to the learning queue or hide. Every answer you give is logged (the word, the time, your rating, how long you took), with a summary for each day. In Cloze, what kind of answer it was is logged too: exact, an accent slip, the dictionary form, or another form of the word. Also: today's count of automatic translations and of words you send to the bot, your device's time zone and the times you choose for them, if you switch on the reminders, and what you write to us, with the word, app version, language, screen and Telegram platform. For a word you send to the bot, the Spanish answers it offered are kept for two days; what you said is not kept, nor is the voice message. A short record of each message you send the bot as a word is kept for 14 days under your account: when, voice or text, and how it ended (taken, failed, over the daily limit); no words, no text, no recording. A message from someone with no account is recorded without any ID. If your reminders are paused, the bot messages you once about what is new; a short record of that (sent or not, and when) is kept under your account, with no text. The bot may also ask you once for feedback; a record of it, the button you tap and your answer are kept under your account.",
          "Not kept: your phone number, contacts, location or passwords. No cookies; unsent changes and your sign-in stay in Telegram's browser storage.",
        ],
      },
      {
        id: 'shared',
        heading: 'Who else sees it',
        paragraphs: [
          "Telegram runs the app (the app loads its script from telegram.org) and tells it who you are. Its bot sends the reminder and passes your messages to the author; the bot's own message carries no name or ID, but the message is stored in the database under your account, so that we can reply to it. Supabase holds the database and sign-in. Vercel serves the app's pages and word list. Railway runs our server, whose log has your Telegram ID at sign-in and your account ID at each lookup, not the word. Exception: if a Gemini reply cannot be parsed, it is logged in full, and it usually contains the word.",
          "A word or phrase you add goes to Google's Gemini for translations and an example, with no account details; Google's terms apply. A voice message or text you send to the bot to add a word goes to Gemini too, to hear or read it, with no account details; our server does not keep the recording or what was said; the log has neither. Every host sees your IP address when the app opens, and the app does not store it.",
        ],
      },
      {
        id: 'ads',
        heading: "What's not here",
        paragraphs: ["No advertising, no third-party analytics, nothing sold. We only count how many new people reach each step of the intro and the first lesson: numbers alone, without your ID. The answer history only runs the app's statistics and scheduling."],
      },
      {
        id: 'delete',
        heading: 'Deleting your data',
        paragraphs: [
          "To have your account and data deleted, write to us (Settings → About → Write to us) or message {handle} on Telegram. The author deletes your account, and that removes everything stored under it: the database is set up so that all of it goes together. Telegram's own history and the hosts' logs follow their rules.",
        ],
      },
    ] as readonly {
      id: string
      heading: string
      paragraphs: readonly string[]
    }[],
  },

  // A note to the developer: from Settings (anything at all), or from a word (a problem with it). It says what travels with the text.
  feedback: {
    open: 'Write to us',
    openHint: 'A bug, an idea, or anything else you would like to say',
    titleGeneral: 'Write to us',
    titleWord: 'Report a problem',
    reportWord: 'Report a problem with this word',
    aboutWord: 'The word',
    fieldGeneral: 'Your message',
    fieldWord: 'What is wrong with this word?',
    placeholderGeneral: 'A bug, an idea, anything at all',
    placeholderWord: 'For example: the translation is wrong, or the example does not fit',
    count: (used: number, max: number) => `${used} / ${max}`,
    // the one line that says exactly what goes with the text (the word only for a report about a word)
    sentWith: (c: { word: string | null; version: string; language: string; screen: string; platform: string }) =>
      `Sent with your message: ${c.word ? `the word “${c.word}”, ` : ''}your account, app version ${c.version}, interface language ${c.language}, screen ${c.screen}, Telegram platform ${c.platform}.`,
    languages: { en: 'English', ru: 'Russian' },
    screens: { settings: 'Settings', word: 'Word', learn: 'Learn' },
    send: 'Send',
    sending: 'Sending…',
    cancel: 'Cancel',
    empty: 'Write something first.',
    failed: 'Could not send it. Your message is still here: try again in a moment.',
    sent: 'Sent. Thank you.',
    discardTitle: 'Discard your message?',
    discardBody: 'What you wrote has not been sent.',
    discard: 'Discard',
    keepWriting: 'Keep writing',
  },

  // The intro, shown once on a new account and again from Settings. English chrome; Spanish words are marked `es` (set in the display face).
  onboarding: {
    stepOf: (n: number, m: number) => `Step ${n} of ${m}`,
    progress: 'Intro progress',
    back: 'Back',
    continue: 'Continue',
    done: 'Done',
    language: { title: 'App language', text: 'Choose the language the app uses.' },
    // step 2, which says what the app is: what it is (the sentence), then what it is for (why). The why is the owner's text; it makes a promise, not a measurement.
    about: {
      sentence: 'The Spanish actually spoken in Uruguay and Argentina, not textbook Spanish.',
      why: 'Until you have enough vocabulary, speech in a foreign language sounds like one unbroken stream. The app builds it up quickly, and listening and speaking both get easier.',
    },
    inside: {
      title: 'What is inside',
      items: [
        { id: 'learn', name: 'Learn', text: 'new words, each shown in a real sentence rather than a bare list.', tone: 'learn' },
        { id: 'review', name: 'Review', text: 'self-check cards: you say whether you remembered, and the app decides when the word comes back.', tone: 'learn' },
        { id: 'practice', name: 'Matching and Cloze', text: 'two other ways to go over what you know: pair words with their translations, or fill the missing word into a sentence.', tone: 'practice' },
        { id: 'words', name: 'Words', text: 'the whole dictionary, with search, filters, your learning queue, and words you add yourself.', tone: 'learn' },
      ] as const,
    },
    translation: {
      title: 'Translations',
      text: 'Show Russian, English or both next to every word.',
      names: { ru: 'Russian', en: 'English', both: 'Both' } as Record<string, string>,
      note: 'It can be changed in Settings.',
    },
    // The placement test (step 5 of the intro, and "Take the placement test" in Settings): five sets of five words, nothing scored.
    placement: {
      title: 'Placement test',
      question: 'Which of these do you know?',
      hint: 'Only mark the words whose meaning you are sure of.',
      // what ticking does (the same "marked as known" as Learn's button and the Words screen; they wait under Known there)
      hidesNote: 'Words you tick are marked as known and kept out of Learn, Review and practice; you can bring them back from the Hidden tab.',
      set: (n: number, m: number) => `Set ${n} of ${m}`,
      progress: 'Placement test progress',
      back: 'Back',
      next: 'Continue',
      finish: 'Finish',
      skip: 'Skip',
      skipNote: 'It can be taken later from Settings.',
      unavailable: 'There are not enough new words left for a placement test.',
      // what the test did, said when it is finished (never the start rank itself: a number nobody can read)
      // said once, above the first set: what the test is for (it does not decide anything else about what is taught)
      purpose: 'This test is only here so the app can work out where to start you.',
      // the scale drawn under the set counter and in the result: a search for a starting point, not a score
      scale: { frequent: 'Common words', rare: 'Rare words', start: 'Learn starts here', resultLabel: 'Where Learn will start, among the words from most to least common' },
      resultTitle: 'Test finished',
      resultMarked: (n: number) => `${n} ${plural(n, { one: 'word was', other: 'words were' })} marked as known and will stay out of Learn and Review.`,
      resultNoneMarked: 'No words were marked as known.',
      // nothing ticked while a starting point is already stored: the test changed nothing (see savePlacement); said instead of the two lines above and below it
      resultUnchanged: "You didn't mark any words, so nothing changed: Learn will carry on from the same place.",
      resultHarder: 'Learn will start from a harder point.',
      resultBeginning: 'Learn will start with the most common words.',
      resultApprox: 'The starting point is approximate and corrects itself: Learn keeps mixing in some easier words, so a wrong guess works itself out within a few days.',
      resultDone: 'Done',
    },
    goal: { title: 'Daily goal', text: 'New words per day' },
    pronunciation: {
      title: 'Pronunciation',
      // each fact is a run of pieces; the Spanish ones are set in the display face
      facts: [
        [{ es: 'll' }, { text: ' and ' }, { es: 'y' }, { text: ' sound like the “sh” in “shoe”: ' }, { es: 'calle' }, { text: ', ' }, { es: 'yo' }, { text: '.' }],
        [{ text: 'People say “' }, { es: 'vos tenés' }, { text: '” where a textbook says “' }, { es: 'tú tienes' }, { text: '”.' }],
      ] as readonly (readonly { es?: string; text?: string }[])[],
      link: 'How Learn, Review and practice work',
    },
  },

  // The "How it works" screen (About in Settings, and the end of the intro). Plain paragraphs, in the words of the app's own buttons.
  // The "What's new" screen; its entries are in data/whatsNew.ts, in both languages.
  whatsNew: {
    title: "What's new",
    newPill: 'New',
    empty: 'Nothing new yet.',
  },
  howItWorks: {
    title: 'How it works',
    sections: [
      {
        id: 'learn',
        heading: 'Learn',
        text: 'Learn brings new words, a few at a time, up to your daily goal. To learn a word sooner, add it to the learning queue in Words, with the star on its row in the list or the Add to learning queue button on the word\'s own page. Learn takes queued words before the others: they make up most of the new words each day, for as long as there are enough of them.\n\nA card first shows the word and an example sentence. Guess the meaning, then tap the card to see the translation; the word counts from that moment. You can turn this off in Settings, and the translation then shows at once. The card also marks a word that is Rioplatense, or that means something different here. When a batch is finished, the words go on to review. They come back for the first time tomorrow. Any word can be hidden, whether you already know it or would rather not see it: it then stays out of Learn, Review and the practice exercises.\n\nIn the Russian interface a word is followed, in square brackets, by an approximate transcription in Cyrillic, with the stressed vowel marked. You can turn it off in Settings.',
      },
      {
        id: 'pronunciation',
        heading: 'Pronunciation',
        text: 'The transcription is approximate: it writes Spanish sounds in Russian letters and is a guide, not an exact record. The stressed vowel is highlighted.\n\nIn Uruguay and Argentina, ll and y sound roughly like “sh”: llevar is “шебар”, yo is “шо”. B and v are one sound, something between “б” and “в”, closer to “б”.\n\nSaid slowly, x is “кс”; in fast speech it is often just “с”. The Spanish l is lighter than the hard Russian “л”. A final d is barely heard, as in salud.',
      },
      {
        id: 'review',
        heading: 'Review',
        text: 'Review shows the words that are due. Turn a card over, then say how well you knew it: Again, Hard, Good or Easy. That answer decides when the word comes back. A word you marked Again comes back once, at the end of the session, as a reminder: press “Got it” and it returns tomorrow, or hide it. From the fourth Again on, Review asks whether to keep the word or remove it. A session takes the most overdue words, about twenty at a time. While more are due, Continue starts another.',
      },
      {
        id: 'matching',
        heading: 'Matching',
        text: 'Matching pairs Spanish words with their translations. It uses words you have started learning.',
      },
      {
        id: 'cloze',
        heading: 'Cloze',
        text: 'Cloze shows a sentence with a blank: type in the missing word, in any form. Hint shows the word\'s first letter and how many letters it has. Reveal shows the word itself, and the question counts as “Gave up”. The words here also come from the ones you have started learning.',
      },
      {
        id: 'spaced',
        heading: 'When a word comes back',
        text: 'Words come back on a schedule. Each time you get it right the gap grows: a few days, then about a week, then weeks, then months, up to a longest gap of nine months.\n\nA word is easiest to hold on to when you see it just as it starts to fade, so every success pushes the next review further out, until it reaches that limit.\n\nAgain means the word needs another look today: it returns later in this session, or the next time you open the app. The gaps start again from one day.\n\nThe small label on each rating button tells you when that answer brings the word back.',
      },
      {
        id: 'reminders',
        heading: 'Reminders',
        text: 'Reminders come at the times you choose, 20:00 until you change it, up to three a day, and only if you have not studied yet that day and words are due; you switch them on in Settings → Notifications.',
      },
    ],
  },

  start: {
    title: 'Shall we start?',
    text: (n: number) => (n === 1 ? 'Your first word — a couple of minutes' : `Your first ${n} words — a couple of minutes`),
    button: 'Start',
  },
  learn: {
    title: 'Learn',
    wordNofM: (n: number, m: number) => `Word ${n} of ${m}`,
    swipeHint: 'Just swipe: a word counts when you reach it',
    guessHint: 'A word counts once you open its translation',
    guessWord: 'What do you think the word means?',
    guessPhrase: 'What do you think the phrase means?',
    guessTap: 'Tap to check',
    stageOne: 'Stage 1: getting to know the words. Later they come back in reviews and exercises.',
    // shown under the card once a person has hidden three of a batch's first five words, or five of it: the words are too easy for them (it opens the placement test).
    // The second is for a person who has taken the test already (a start point is stored): it offers it again.
    placementNudge: "You've hidden a lot of words. Take the placement test to start with new ones",
    placementNudgeRetake: 'Still too easy? Retake the placement test',
    // "Already know it": a secondary action, set apart from the main ones
    // The hide button: the one action for a word the person does not want in Learn, Review and practice, whatever the reason (they know it, it is unpleasant, it is
    // irrelevant). The effect was always hiding; it used to be called "I already know this word", which claimed a reason that may not be true. The label now says both
    // of the reasons people use it for, so it claims neither alone. The bar after it says where the word went, by the names of the screen and the tab (words.title,
    // words.segments.hidden: a test keeps the three in step).
    hideWord: 'Hide: already known or not needed',
    wordHidden: (word: string) => `“${word}” hidden. Find it in Words → Hidden`,
    undo: 'Undo',
    previous: 'Previous',
    next: 'Next',
    finishBatch: 'Finish batch',
    learnNextBatch: 'Learn next batch',
    // the offer to practise the batch just learned with Matching: a card above the buttons of the end screen (the note says what it does not do)
    practiceLine: 'These words come back for review tomorrow.',
    practiceButton: 'Practise these words now',
    practiceNote: "Matching on the words from this batch. It doesn't affect the schedule.",
    // the offer to turn on the reminder, under the buttons of the end screen after a finished session (data/reminderOffer.ts: until it is answered, at most three times). The time is the
    // one in Settings' hint. Answering replaces the card with one line; a refusal or a failure says what Settings says (settings.reminderDeclined / reminderFailed). Both lines name where the switch is.
    firstDoneTitle: (n: number) => (n === 1 ? 'You learned your first word' : `You learned your first ${n} words`),
    firstReminderTitle: 'Remind you to review these words tomorrow?',
    firstReminderNote: 'Only on days when something is due. Telegram may ask whether the bot may message you.',
    firstReminderYes: (time: string) => `Yes, at ${time}`,
    firstReminderPick: 'Choose a time',
    firstPickTitle: 'What time tomorrow?',
    firstPickHint: 'In your local time.',
    firstPickOther: 'Other',
    firstPickOtherLabel: 'Other time',
    firstPickConfirm: (time: string) => `Remind me at ${time}`,
    firstReminderDone: (time: string) => `Done: a reminder tomorrow around ${time}. You can change the time in Settings → Notifications.`,
    reminderOffer: "Tomorrow's reviews will be waiting. Want a reminder around 20:00? It only comes on days when something is due.",
    reminderOfferYes: 'Remind me',
    reminderOfferNo: 'No thanks',
    reminderOfferDone: 'Done: a reminder around 20:00 on days when words are due. You can change this in Settings → Notifications.',
    reminderOfferNone: 'OK. You can turn it on any time in Settings → Notifications.',
    reviewDueWords: (n: number) => `Review due words (${n})`,
    newWordsToday: (n: number, limit: number) => `${n} of ${limit} new words today`,
    capReachedTitle: "Today's new words are done",
    capReachedSubtitle: 'Nice work. Come back tomorrow for more.',
    // why the day's new words stop (shown under the line above, when the daily goal is reached)
    firstBatchWhy: 'Tomorrow these words come back in Review — that is how they stick',
    capReachedWhy: "New words are limited each day so that tomorrow's review stays manageable: every word you learn comes back for review, and too many at once pile up.",
    poolEmptyTitle: 'No new words available right now.',
    poolEmptySubtitle: "Learn introduces new words you haven't studied yet.",
  },

  review: {
    title: 'Review',
    progress: (n: number, m: number) => `${n} / ${m}`,
    cardNofM: (n: number, m: number) => `Card ${n} of ${m}`,
    tapToReveal: 'Tap to reveal',
    howWell: 'How well did you know it?',
    // under the four buttons: what each answer does to the schedule, in the buttons' own words and order (no figure: the exact gap is the small label on each button)
    ratingGuide: 'When the word comes back',
    again: 'Again',
    hard: 'Hard',
    good: 'Good',
    easy: 'Easy',
    // a word that is back in the same session after Again: it is looked at, not rated; `leech` takes the line's place on a word forgotten that many times
    returned: {
      note: 'You already marked this word as one you didn’t know. It comes back tomorrow.',
      ok: 'Got it',
      hide: 'Hide this word',
      leech: (n: number) => `This word keeps slipping: ${n} times now. Keep it or remove it?`,
      keep: 'Keep',
      remove: 'Remove',
    },
    emptyTitle: 'No cards to review',
    emptyMessage: 'Complete a Learn batch first!',
    goLearn: 'Learn',
    allCaughtUp: 'All caught up!',
    allCaughtUpSubtitle: 'No cards are due for review right now.',
    refresh: 'Refresh',
    // After a session of 20, when more words are still due.
    sessionDone: 'Session complete',
    sessionLeft: (n: number) => `${n} ${plural(n, { one: 'word is', other: 'words are' })} still due.`,
    continue: 'Continue',
  },

  // Matching and Cloze chrome.
  practice: {
    matchingButton: 'Practice Matching',
    clozeButton: 'Practice Cloze',
    needWords: 'At least 5 words',
    matchingTitle: 'Matching',
    matchingHint: 'Tap a word, then its translation.',
    clozeHint: 'Type the missing word, in any form.',
    matchingInsufficient: 'Learn and review some words first, then come back to practice matching.',
    groupComplete: 'Session complete',
    nextGroup: 'New session',
    // practising the words of a Learn batch: the rounds after the first, and the end of the last one
    nextWords: 'Next words',
    practiceDone: 'Done',
    clozeTitle: 'Cloze',
    clozeInsufficient: 'Learn and review some words with example sentences first, then come back to practice Cloze.',
    answerLabel: 'Your answer',
    hint: 'Hint',
    reveal: 'Reveal',
    check: 'Check',
    continue: 'Continue',
    correct: 'Correct!',
    accentNudge: (form: string) => `Mind the accent: ${form}`,
    wrong: (form: string) => `Not quite — the word was: ${form}`,
    gaveUp: (form: string) => `The word was: ${form}`,
    // under the answer, when it was given up or wrong: which dictionary word the form is of (and nothing about person or tense, which our data does not hold)
    lemmaNote: (form: string, lemma: string) => `${form} — from ${lemma}`,
    sessionComplete: 'Session complete',
    score: (n: number, m: number) => `${n} of ${m} correct`,
    newSession: 'New session',
    outcome: { correct: 'Correct', wrong: 'Wrong', gaveUp: 'Gave up' },
    backHome: 'Back to home',
    progressLabel: 'Question progress',
  },

  card,

  wordContent,

  // Chrome for the Rioplatense overlay (pill, relation labels, hints, tooltips). The overlay's notes and standard-meaning TEXT are word content.
  rio: {
    pill: 'Rioplatense',
    rioplatense: 'Rioplatense',
    also: 'also',
    standard: 'standard',
    // std_usage as a soft hint after the standard word; less_common says nothing
    stdUsageHint: { equally_used: 'also common', less_common: null, not_used: 'rarely used here' } as Record<string, string | null>,
    note: 'Note',
    standardMeaning: 'Standard meaning',
    // said on a card whose word looks ordinary and means something else in Rioplatense Spanish (a meaning shift)
    meaningShift: 'A different meaning in this region',
    // how the headword sounds; neutral shows nothing
    register: { informal: 'informal', vulgar: 'vulgar', offensive: 'offensive', pejorative: 'pejorative' } as Record<string, string | undefined>,
    tag: { uy: 'UY', ar: 'AR' },
    tagTitle: { uy: 'Used in Uruguay', ar: 'Used in Argentina' },
  },

  pos: {
    v: 'Verb',
    n: 'Noun',
    adj: 'Adjective',
    adv: 'Adverb',
    'adj, adv': 'Adjective, adverb',
    'adj, n': 'Adjective, noun',
    custom: 'Other',
    // what kind of phrase a phrase is (a phrase has no part of speech)
    phrase: 'Phrase',
    expression: 'Expression',
    idiom: 'Idiom',
    prop: 'Proper noun',
    pron: 'Pronoun',
    num: 'Number',
    prep: 'Preposition',
    determiner: 'Determiner',
    conj: 'Conjunction',
    interj: 'Interjection',
    letter: 'Letter',
    contraction: 'Contraction',
    art: 'Article',
  } as Record<string, string>,

  debug,

} as const

// ---- reading the strings in the current language ----

/** The shape of `en` with its literal types widened (a Russian string is a string, not the English one), so `ru` must have exactly these keys. */
type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends (...args: infer A) => infer R
        ? (...args: A) => Widen<R>
        : T extends readonly (infer E)[]
          ? readonly Widen<E>[]
          : T extends object
            ? { -readonly [K in keyof T]: Widen<T[K]> }
            : T
export type Strings = Widen<typeof en>

const maps: Record<UiLanguage, Strings> = { en, ru }

/** The value at `path` in the language's map, or the English one if the language lacks it (a test makes sure it never does). */
function pick(path: readonly string[], language: UiLanguage): unknown {
  let node: unknown = maps[language]
  for (const key of path) node = (node as Record<string, unknown> | null | undefined)?.[key]
  return node === undefined && language !== 'en' ? pick(path, 'en') : node
}

/**
 * `strings` is `en`'s shape with every value read at the moment it is used: a function calls the current language's version of itself,
 * anything else is looked up then. So `const t = strings.words` at the top of a file is fine, and a screen shows the language that is
 * current when it renders (the app re-renders everything when the language changes: see useLanguage).
 */
function lazy(node: Record<string, unknown>, path: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(node)) {
    const here = [...path, key]
    const value = node[key]
    if (typeof value === 'function') {
      const call = (...args: unknown[]) => (pick(here, getLanguage()) as (...a: unknown[]) => unknown)(...args)
      Object.defineProperty(out, key, { value: call, enumerable: true })
    } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.defineProperty(out, key, { value: lazy(value as Record<string, unknown>, here), enumerable: true })
    } else {
      Object.defineProperty(out, key, { get: () => pick(here, getLanguage()), enumerable: true })
    }
  }
  return out
}

export const strings = lazy(en, []) as unknown as typeof en
