import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_TIMES } from '../data/reminderTimes'
import { deviceTimezone, reminderFlag, saveReminderTimes, syncTimezone, turnReminderOff, turnReminderOn, type ReminderStore } from '../data/reminders'
import { getWebApp, requestMessageAccess } from './telegram'

/**
 * What the one quiet line under the toggle says, if anything. What just happened comes first (Telegram refused, or the change could not be
 * saved); otherwise why a reminder that is switched on is not arriving (paused, or Telegram cannot deliver).
 */
export type ReminderNotice = 'declined' | 'failed' | 'paused' | 'unreachable' | null

export interface RemindersControl {
  /** 'loading' until the row has been read; 'unavailable' when it could not be (no connection): the toggle is then disabled. */
  status: 'loading' | 'ready' | 'unavailable'
  /** Whether the toggle shows on: the saved state, or while a change is being made, the one the user asked for. */
  shown: boolean
  busy: boolean
  notice: ReminderNotice
  /**
   * Turns the reminder on or off: THE one path, used by the Settings toggle and by the offer at the end of the first Learn session. Turning
   * on asks Telegram first (requestWriteAccess) and writes the row, with the device time zone, only if it agrees. Resolves when that is
   * over (a refusal or a failure included: they come back as `notice`, never as a rejection). A call made while another is under way does nothing.
   * `times`, when turning on, is written with the same row, so that the reminder never stands at another time in between.
   */
  set: (on: boolean, times?: string[]) => Promise<void>
  /** The times the reminders come at ('HH:MM', sorted): the saved ones, or while a change is being saved, the ones the user asked for. */
  times: string[]
  /**
   * Changes the times (a valid list: the screen only offers choices that make one). Shows them at once; if saving fails they go back to the last saved ones and
   * `notice` says so. Changes made one after another are saved in order.
   */
  setTimes: (times: string[]) => Promise<void>
}

interface Options {
  /** Asks Telegram to let the bot message the user (default: WebApp.requestWriteAccess). */
  askAccess?: () => Promise<boolean>
  /** The device's time zone (default: Intl). */
  timezone?: () => string | null
}

/**
 * The daily reminder as the app sees it. Lives in App, not in Settings: the time zone is brought up to date at every app open (if the user
 * has a reminder row and the zone differs), and that must not wait for them to visit Settings. `store` is null until the user is signed in.
 */
export function useReminders(store: ReminderStore | null, options: Options = {}): RemindersControl {
  const [status, setStatus] = useState<RemindersControl['status']>('loading')
  const [enabled, setEnabled] = useState(false)
  const [pending, setPending] = useState<boolean | null>(null)
  const [outcome, setOutcome] = useState<'declined' | 'failed' | null>(null)
  const [times, setTimesState] = useState<string[]>([...DEFAULT_TIMES])
  const [flags, setFlags] = useState({ paused: false, unreachable: false })
  const busy = useRef(false)
  // The saved state as of now, for the async work in `set` (which must not read a stale render's copy).
  const enabledRef = useRef(false)
  useEffect(() => {
    enabledRef.current = enabled
  }, [enabled])
  // The times as saved (what to go back to when a save fails), and the saves still to do, one after the other.
  const savedTimes = useRef<string[]>([...DEFAULT_TIMES])
  const saving = useRef<Promise<void>>(Promise.resolve())
  const latest = useRef(0)
  const opts = useRef(options)
  useEffect(() => {
    opts.current = options
  })

  useEffect(() => {
    if (!store) return
    let cancelled = false
    void (async () => {
      let row
      try {
        row = await store.read()
      } catch {
        if (!cancelled) setStatus('unavailable')
        return
      }
      if (cancelled) return
      setEnabled(row?.enabled === true)
      if (row) {
        savedTimes.current = row.times
        setTimesState(row.times)
      }
      setFlags({ paused: row?.paused === true, unreachable: row?.unreachable === true })
      setStatus('ready')
      await syncTimezone(store, (opts.current.timezone ?? deviceTimezone)(), row)
    })()
    return () => {
      cancelled = true
    }
  }, [store])

  const set = useCallback(
    async (on: boolean, newTimes?: string[]) => {
      if (!store || busy.current) return
      busy.current = true
      setOutcome(null)
      setPending(on)
      let next: 'declined' | 'failed' | null = null
      let saved = enabledRef.current
      if (on) {
        const ask = opts.current.askAccess ?? (() => requestMessageAccess(getWebApp().webApp))
        const result = await turnReminderOn(store, ask, (opts.current.timezone ?? deviceTimezone)(), newTimes)
        if (result === 'on') {
          saved = true
          if (newTimes) {
            savedTimes.current = newTimes
            setTimesState(newTimes)
          }
          setFlags({ paused: false, unreachable: false }) // a fresh turn-on clears them in the database (a trigger), so here too
        } else next = result
      } else if (await turnReminderOff(store)) {
        saved = false
      } else {
        next = 'failed'
      }
      enabledRef.current = saved
      setEnabled(saved)
      setOutcome(next)
      setPending(null)
      busy.current = false
    },
    [store],
  )

  const setTimes = useCallback(
    (next: string[]): Promise<void> => {
      if (!store) return Promise.resolve()
      setOutcome(null)
      setTimesState(next)
      const mine = ++latest.current
      const job = saving.current.then(async () => {
        if (await saveReminderTimes(store, next)) {
          savedTimes.current = next
          return
        }
        // Only the newest request puts the screen back: an older one that failed leaves it to the newer, which says what the person wants now.
        if (mine === latest.current) {
          setTimesState(savedTimes.current)
          setOutcome('failed')
        }
      })
      saving.current = job
      return job
    },
    [store],
  )

  const notice: ReminderNotice = outcome ?? (pending === null ? reminderFlag({ enabled, ...flags }) : null)
  return { status, shown: pending ?? enabled, busy: pending !== null, notice, set, times, setTimes }
}
