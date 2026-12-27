import type { SettingsPatch, UserSettings } from './types'
import { localDateKey } from './dates'
import type { FeatureFlag } from './featureFlags'
import type { UiLanguage } from '../lib/language'

// "What's new": the entries a person can read under Settings, with a small dot on the gear until they have. It is not a changelog. An entry is written only for a change a
// person would want to be told about: a new mode, a change in how the schedule or the streak works, a new thing they can do. The invisible plumbing, the fixes and the
// copy edits are not entries, however much work they were.
//
// THE QUESTION, asked of every change before it is committed: does this change what a person sees or how a rule works? If yes, an entry is drafted here in both
// languages (the Russian is proofread by the owner before it ships). If no, the commit message says "no entry". Nothing is generated from the commits.
//
// An entry is dated history and never states a current rule: "From 29 October, new accounts start at 5" stays true when the default changes again; "the default is 5" would
// not. The rules as they stand live in "How it works". Newest first. Entries stop being shown after NEWS_EXPIRY_DAYS (see currentNews), so a quiet stretch shows nothing
// rather than a stale list; the file needs no pruning for that, only a cap on its size (whatsNew.test.ts).

/** One language's side of an entry. */
export interface NewsText {
  readonly title: string
  readonly text: string
}

export interface NewsEntry {
  /** A short name that never changes once the entry has shipped. */
  readonly id: string
  /** When the change reached people: 'YYYY-MM-DDTHH:mm', the local time of the person who wrote it. Entries compare as text, so this shape is not optional. */
  readonly at: string
  readonly en: NewsText
  readonly ru: NewsText
  /** Only for a person who has this flag on (see newsFor): an entry for a feature that goes to everyone on the day its flag does, written ahead of that day. Without it the entry is for everyone. */
  readonly flag?: FeatureFlag
  /** Only for a person whose interface is in this language (see newsFor): a change that reaches that interface alone. Without it the entry is for both. Both texts are written either way. */
  readonly language?: UiLanguage
}

/** The key in the settings blob that remembers the newest entry a person has opened, so the dot follows the person to a new device. It holds an entry's `at`, nothing about when they looked. */
export const NEWS_SEEN_KEY = 'whats_new_seen'

/** An entry is shown for this many days after its date. */
export const NEWS_EXPIRY_DAYS = 90

/** The most entries the file may hold: with the expiry it is a few months' worth, and a longer file means the pruning was forgotten. */
export const NEWS_FILE_CAP = 30

export const WHATS_NEW: readonly NewsEntry[] = [
  {
    id: 'dictionary-words-free',
    at: '2026-12-27T13:35',
    language: 'ru',
    en: {
      title: 'Dictionary words without a limit',
      text: 'With the app in Russian, you can now add dictionary words through the bot without limits: just write the word in Spanish. The limit of 3 a day remains only for translating from Russian and for voice messages.',
    },
    ru: {
      title: 'Слова из словаря\u00a0— без лимита',
      text: 'Слова из словаря теперь можно добавлять через бота без ограничений: просто напишите слово по-испански. Лимит 3 в день остался только для перевода с русского и голосовых.',
    },
  },
  {
    id: 'topic-sets',
    at: '2026-12-20T15:09',
    flag: 'topic_sets',
    en: {
      title: 'Topics',
      text: 'Choose which topics matter to you and how many phrases you want: words and phrases from those topics will come up more often. You can set it up on the home screen or in Settings → Topics.',
    },
    ru: {
      title: 'Темы',
      text: 'Выберите, какие темы вам важны и сколько нужно фраз\u00a0— слова и фразы из этих тем будут попадаться чаще. Настроить можно на главном экране или в Настройках → Темы.',
    },
  },
  {
    id: 'two-buttons-after-again',
    at: '2026-12-15T01:10',
    en: {
      title: 'One button after “Again”',
      text: 'In Review: if you press “Again”, the word comes back once, at the end of the session. Press “Got it” and it comes tomorrow. And if a word just won’t stick, the app offers to remove it.',
    },
    ru: {
      title: 'Одна кнопка после «Снова»',
      text: 'В «Повторить»: если нажать «Снова», слово один раз вернется в конце занятия. Нажмите «Понятно»\u00a0— и оно придет завтра. А если слово никак не запоминается, приложение предложит его убрать.',
    },
  },
  {
    id: 'guess-first',
    at: '2026-12-14T22:27',
    en: {
      title: 'Guess first, then check',
      text: 'A Learn card now opens with the Spanish word and sentence only. Tap it to see the translation: the word counts from that moment. You can turn this off in Settings.',
    },
    ru: {
      title: 'Сначала догадка, потом перевод',
      text: 'Карточка в «Учить» теперь сначала показывает только испанское слово и пример. Нажмите на нее, чтобы увидеть перевод: с этого момента слово засчитывается. Это можно отключить в Настройках.',
    },
  },
  {
    id: 'russian-button-names',
    at: '2026-12-11T17:02',
    en: {
      title: 'Russian names for the buttons',
      text: 'In the Russian interface the Home buttons and the word list now have Russian names (Learn, Review, Practice, Matching, Cloze and Words are translated). The English interface is unchanged.',
    },
    ru: {
      title: 'Названия кнопок по-русски',
      text: 'Кнопки главного экрана теперь называются по-русски: «Учить», «Повторить», «Практика», «Пары», «Пропуски» и «Словарь».',
    },
  },
  {
    id: 'rating-when',
    at: '2026-12-10T22:50',
    en: {
      title: 'When the word comes back',
      text: 'The rating buttons now show when the word will come back: in 10 minutes, tomorrow, in 3 days. And Easy now puts the word off longer than Good.',
    },
    ru: {
      title: 'Когда слово вернется',
      text: 'Теперь на кнопках оценки видно, когда слово вернется: через 10 минут, завтра, через 3 дня. А «Легко» откладывает слово дальше, чем «Хорошо».',
    },
  },
  {
    id: 'reminder-times',
    at: '2026-12-04T00:07',
    en: {
      title: 'Choose when to be reminded',
      text: 'You can now choose when to be reminded: up to three times a day, in half-hour steps (Settings → Notifications).',
    },
    ru: {
      title: 'Выберите время напоминаний',
      text: 'Теперь можно выбрать, когда напоминать: до трех раз в день, с шагом в полчаса (Настройки → Уведомления).',
    },
  },
  {
    id: 'feedback-replies',
    at: '2026-12-02T22:05',
    en: {
      title: 'Replies to your messages',
      text: 'We can now reply to you right in the bot. Write to us through the app: the answer arrives in your chat with the bot, and you can continue the conversation there.',
    },
    ru: {
      title: 'Ответы на ваши сообщения',
      text: 'Теперь мы можем ответить вам прямо в боте. Напишите нам через приложение\u00a0— ответ придет в чат с ботом, и там же можно продолжить разговор.',
    },
  },
  {
    id: 'quick-word',
    at: '2026-12-02T21:20',
    en: {
      title: 'A word by voice',
      text: 'Don\'t know how to say something in Spanish? Tell the bot in Russian, by voice or in text: it will show the translation and add the word to your learning right away. It understands whole phrases too!',
    },
    ru: {
      title: 'Слово голосом',
      text: 'Не знаете, как сказать по-испански? Скажите боту по-русски, голосом или текстом: он покажет перевод и сразу добавит слово в изучение. А ещё он понимает целые фразы!',
    },
  },
  {
    id: 'words-recent',
    at: '2026-11-30T19:37',
    en: {
      title: 'Words list order',
      text: 'The Words list now opens with the words you studied most recently, and the ones you have not studied yet come after them. You can choose another order with the Sort button.',
    },
    ru: {
      title: 'Порядок в списке слов',
      text: 'Список слов теперь открывается с тех, что вы изучали последними, а еще не изученные идут после них. Другой порядок можно выбрать кнопкой сортировки.',
    },
  },
  {
    id: 'phrases',
    at: '2026-11-30T18:35',
    en: {
      title: 'Your own phrases',
      text: 'You can now add a phrase of up to six words to your own words, such as “sacar turno” or “¿Cuánto sale?”. The translation, an example and the kind of phrase (phrase, expression or idiom) are filled in for you, and you can change the kind.',
    },
    ru: {
      title: 'Свои фразы',
      text: 'К своим словам теперь можно добавлять и фразы, до шести слов: например «sacar turno» или «¿Cuánto sale?». Перевод, пример и вид фразы (фраза, выражение или идиома) подставляются автоматически, вид можно изменить.',
    },
  },
  {
    id: 'transcription',
    at: '2026-11-23T18:37',
    en: {
      title: 'Cyrillic transcription',
      text: 'In the Russian interface, a word on a card now has its approximate pronunciation in Cyrillic after it, in square brackets, with the stressed vowel marked. It is a guide for beginners, and it can be turned off in Settings.',
    },
    ru: {
      title: 'Транскрипция кириллицей',
      text: 'В русском интерфейсе после слова на карточке теперь стоит его примерное произношение кириллицей, в квадратных скобках, с ударением. Это ориентир для начинающих; отключить его можно в настройках.',
    },
  },
  {
    id: 'hints',
    at: '2026-11-15T22:10',
    en: {
      title: 'Short hints in the app',
      text: 'New people get a short tour of Home. A few one-time hints explain what the Word of the day is for and what happens after you add a word to the learning queue, and the Learn tile now shows how many words are waiting in it. “Show hints again” in Settings plays them once more.',
    },
    ru: {
      title: 'Подсказки в приложении',
      text: 'Тем, кто только начинает, теперь показывают короткое знакомство с главным экраном. Несколько одноразовых подсказок объясняют, зачем нужно слово дня и что происходит после добавления слова в очередь изучения, а на плитке «Учить» видно, сколько слов в ней ждут. «Показать подсказки снова»\u00a0— в настройках.',
    },
  },
  {
    id: 'dictionary-cleanup',
    at: '2026-11-15T20:05',
    en: {
      title: 'Dictionary clean-up',
      text: 'We removed entries that are not worth learning as separate words (for example “house” and “miro”) and fixed the part of speech of several words. “veras” is now “de veras”, “gana” is “ganas”, and “repente” is “de repente”.',
    },
    ru: {
      title: 'Чистка словаря',
      text: 'Убрали записи, которые не стоит учить как отдельные слова (например, «house» и «miro»), и поправили части речи у нескольких слов. «veras» теперь «de veras», «gana»\u00a0— «ganas», а «repente»\u00a0— «de repente».',
    },
  },
  {
    id: 'noun-articles',
    at: '2026-11-15T19:40',
    en: {
      title: 'Nouns now show their article',
      text: 'Cards for Spanish nouns now show el or la before the word — “la casa”, “el agua”, “el/la estudiante” — so you learn the gender along with the word. In Cloze you can type the article too: “casa” and “la casa” both count. A few words whose gender depends on the meaning, like “capital” and “orden”, show no article.',
    },
    ru: {
      title: 'У существительных появился артикль',
      text: 'На карточках существительных перед словом теперь стоит el или la\u00a0— «la casa», «el agua», «el/la estudiante»: род запоминается вместе со словом. В «Пропусках» артикль можно печатать: засчитываются и «casa», и «la casa». У нескольких слов, род которых зависит от значения, например «capital» и «orden», артикля нет.',
    },
  },
  {
    id: 'reviews-for-today',
    at: '2026-11-14T22:01',
    en: {
      title: 'Today’s reviews, not the whole backlog',
      text: 'When more than 20 words are due, Home and the evening reminder show how many to review today — “20 of 112” — not the whole list. Reminders that stopped after seven unanswered ones now resume by themselves when you study again.',
    },
    ru: {
      title: 'Повторение: сколько на сегодня',
      text: 'Если на повторение накопилось больше 20 слов, главный экран и вечернее напоминание показывают, сколько повторить сегодня\u00a0— «20 из 112», а не весь список. Напоминания, которые остановились после семи без ответа, теперь возобновляются сами, когда вы снова занимаетесь.',
    },
  },
  {
    id: 'clearer-buttons-and-placement-hint',
    at: '2026-11-08T22:39',
    en: {
      title: 'Clearer buttons and hints',
      text: 'Buttons are clearer: “Hide: already known or not needed” in Learn and “Add to learning queue” instead of the star. Home has captions under the tiles, and Review explains the ratings. Undo after hiding lasts longer. If you hide many words at the start of a batch, Learn suggests the placement test.',
    },
    ru: {
      title: 'Понятнее кнопки и подсказки',
      text: 'Кнопки стали понятнее: «Скрыть: уже знаю или не нужно» в «Учить» и «Добавить в очередь изучения» вместо звездочки. На главной появились подписи под плитками, а в «Повторить»\u00a0— пояснение к оценкам. «Отменить» после скрытия держится дольше. Если в начале подборки вы скрываете много слов, «Учить» предложит пройти входной тест.',
    },
  },
  {
    id: 'own-words-and-dictionary',
    at: '2026-11-07T17:22',
    en: {
      title: 'Your own words work better; the dictionary is closer to Rioplatense',
      text: 'Adding a word no longer opens the card of another word, and after you edit a word, its highlight in the example and Cloze work right away. Based on your feedback we fixed part of the dictionary: “manejar” instead of “conducir”, “chico” instead of “pequeño”, removed English words (“boy”, “baby”, “wow”) and replaced awkward examples.',
    },
    ru: {
      title: 'Свои слова работают надежнее, а словарь ближе к Риоплате',
      text: 'При добавлении своего слова больше не открывается карточка другого слова, а после правки слова подсветка в примере и «Пропуски» работают сразу. По вашим отзывам поправили часть словаря: «manejar» вместо «conducir», «chico» вместо «pequeño», убрали английские слова («boy», «baby», «wow»), заменили неудачные примеры.',
    },
  },
  {
    id: 'add-from-search',
    at: '2026-11-01T21:50',
    en: {
      title: 'Add a word right from the search',
      text: 'When you search the Words list for a single Spanish word and it is not there, the list now offers to add it: tap “Add … as your own Spanish word” and the add form opens with the word already typed in.',
    },
    ru: {
      title: 'Слово можно добавить прямо из поиска',
      text: 'Если вы искали в списке «Словарь» испанское слово и его там нет, список предложит добавить его: нажмите «Добавить … как свое испанское слово», и форма откроется с уже введенным словом.',
    },
  },
  {
    id: 'local-headwords-ten',
    at: '2026-11-01T00:30',
    en: {
      title: 'Ten more cards lead with the word people say here',
      text: 'Ten cards that opened with the word used in Spain now open with the one used here: “lentes” instead of gafas, “placard” instead of armario, “jean” instead of vaquero, “gurí” instead of crío. The sentence on each card shows the local word too.',
    },
    ru: {
      title: 'Еще десять карточек начинаются со слова, которое говорят здесь',
      text: 'Десять карточек начинались со слова, принятого в Испании. Теперь они начинаются со слова, которое говорят здесь: «lentes» вместо «gafas», «placard» вместо «armario», «jean» вместо «vaquero», «gurí» вместо «crío». Предложение на каждой карточке тоже показывает местное слово.',
    },
  },
  {
    id: 'home-practice',
    at: '2026-10-30T22:58',
    en: {
      title: 'Matching and Cloze are under Practice',
      text: 'On Home, Matching and Cloze now open from one Practice button: tap it and they appear in a panel under the buttons. Below the buttons there is also a line with the new words you have learned today and your daily goal.',
    },
    ru: {
      title: '«Пары» и «Пропуски» теперь в «Практике»',
      text: 'На главном экране «Пары» и «Пропуски» теперь открываются с одной кнопки «Практика»: нажмите на нее, и они появятся в панели под кнопками. Под кнопками также есть строка: сколько новых слов вы выучили сегодня и какая у вас дневная цель.',
    },
  },
  {
    id: 'cloze-verb-forms',
    at: '2026-10-30T18:09',
    en: {
      title: 'Cloze accepts other forms of a verb',
      text: 'If the sentence needs “tenés”, typing “tienes” or “tuve” now counts as right, and the sentence shows “tenés” in place. This works for most verbs; a few irregular ones are not covered yet, and for those the dictionary form still counts.',
    },
    ru: {
      title: '«Пропуски» принимают другие формы глагола',
      text: 'Если в предложении нужно «tenés», ответ «tienes» или «tuve» засчитывается, а в предложении появляется «tenés». Это работает для большинства глаголов; для нескольких неправильных пока нет, и там по-прежнему засчитывается словарная форма.',
    },
  },
  {
    id: 'cloze-any-form',
    at: '2026-10-30T17:23',
    en: {
      title: 'Cloze accepts the dictionary form of the word',
      text: 'If the sentence needs “vas”, typing “ir” counts as right, and “vas” then appears in the sentence. The line under the question now says so: “Type the missing word, in any form.”',
    },
    ru: {
      title: '«Пропуски» принимают слово в словарной форме',
      text: 'Если в предложении нужно «vas», ответ «ir» засчитывается, а в предложении появляется «vas». Строка под вопросом теперь так и говорит: «Впишите пропущенное слово\u00a0— в любой форме».',
    },
  },
  {
    id: 'cloze-lemma',
    at: '2026-10-29T23:03',
    en: {
      title: 'Cloze says which word a form comes from',
      text: 'After Reveal or a wrong answer, Cloze now names the word the form belongs to, for example “vas — from ir”. It does not say the person or the tense yet.',
    },
    ru: {
      title: '«Пропуски» подсказывают, от какого слова форма',
      text: 'Если вы нажали «Ответ» или ошиблись, «Пропуски» теперь пишут, от какого слова образована форма, например «vas\u00a0— от ir». Лицо и время он пока не называет.',
    },
  },
  {
    id: 'goal-five',
    at: '2026-10-29T21:13',
    en: {
      title: 'New accounts start with a goal of 5 words',
      text: 'From 29 October, a new account starts with a daily goal of 5 new words instead of 10. If you already use the app, your goal stays as you set it.',
    },
    ru: {
      title: 'В новых аккаунтах цель\u00a0— 5 слов в день',
      text: 'С 29 октября новый аккаунт начинает с дневной цели в 5 новых слов вместо 10. Если вы уже пользуетесь приложением, ваша цель остается такой, какой вы ее выбрали.',
    },
  },
  {
    id: 'streak-follows-goal',
    at: '2026-10-29T21:12',
    en: {
      title: 'A day counts toward the streak by your goal',
      text: 'Before, a day needed ten cards to count toward the streak. Now it is enough to meet your daily goal, if that is less than ten.',
    },
    ru: {
      title: 'День идет в серию по вашей цели',
      text: 'Раньше для серии нужно было сделать десять карточек. Теперь достаточно выполнить свою дневную цель, если она меньше десяти.',
    },
  },
  {
    id: 'learn-keeps-words',
    at: '2026-10-27T22:29',
    en: {
      title: 'Learn keeps each word as you reach it',
      text: 'Until now a batch was saved only after its last card, so leaving at the seventh of ten saved nothing. A word now counts as soon as you reach its card. When you come back, Learn gives you only the words that are left.',
    },
    ru: {
      title: '«Учить» сохраняет слово, как только вы до него дошли',
      text: 'Раньше подборка сохранялась только после последней карточки: если вы ушли на седьмой из десяти, не сохранялось ничего. Теперь слово засчитывается, как только вы дошли до его карточки. Когда вы вернетесь, «Учить» предложит только оставшиеся слова.',
    },
  },
  {
    id: 'hard-moves-forward',
    at: '2026-10-25T15:20',
    en: {
      title: 'Hard now moves a word forward',
      text: 'On a word you review every day or two, Hard could leave the next review on the same interval for ever. Now each Hard adds at least a day. Words already scheduled stay as they are and change at their next review.',
    },
    ru: {
      title: 'Теперь «Трудно» сдвигает слово вперед',
      text: 'Если слово повторяется каждый день или через день, «Трудно» могло оставлять интервал прежним навсегда. Теперь каждое «Трудно» добавляет хотя бы один день. Слова, которые уже стоят в расписании, остаются как есть\u00a0— они изменятся на следующем повторении.',
    },
  },
]

/**
 * The entries this person may see. One that names a flag: only with that flag on (an unknown or not yet loaded flag is off, src/lib/featureFlags.ts). One that names a language:
 * only with the interface in it.
 */
export const newsFor = (entries: readonly NewsEntry[], isOn: (flag: FeatureFlag) => boolean, language: UiLanguage): readonly NewsEntry[] =>
  entries.filter((entry) => (!entry.flag || isOn(entry.flag)) && (!entry.language || entry.language === language))

/** The entries still shown on `now`: those no older than NEWS_EXPIRY_DAYS (by date, not by the hour). */
export function currentNews(now: Date, entries: readonly NewsEntry[] = WHATS_NEW): readonly NewsEntry[] {
  const oldest = localDateKey(new Date(now.getTime() - NEWS_EXPIRY_DAYS * 86_400_000))
  return entries.filter((entry) => entry.at.slice(0, 10) >= oldest)
}

/** The `at` of the newest of the entries, or null with none. */
export const newestNewsAt = (entries: readonly NewsEntry[]): string | null => entries.reduce<string | null>((newest, entry) => (newest === null || entry.at > newest ? entry.at : newest), null)

/** Whether there is an entry this person has not opened: the dot. Nothing is unread when no entry is current. */
export function hasUnreadNews(settings: Pick<UserSettings, 'whatsNewSeen'>, now: Date, entries: readonly NewsEntry[] = WHATS_NEW): boolean {
  const newest = newestNewsAt(currentNews(now, entries))
  return newest !== null && (settings.whatsNewSeen === null || newest > settings.whatsNewSeen)
}

/** What opening "What's new" writes: the newest current entry's `at`. Null when there is nothing to mark, or it is already marked (opening it again writes nothing). */
export function seenNewsPatch(settings: Pick<UserSettings, 'whatsNewSeen'>, now: Date, entries: readonly NewsEntry[] = WHATS_NEW): SettingsPatch | null {
  return hasUnreadNews(settings, now, entries) ? { [NEWS_SEEN_KEY]: newestNewsAt(currentNews(now, entries)) } : null
}
