import type { SupabaseClient } from '@supabase/supabase-js'
import { FUNNEL_PREFIX } from '../data/funnel'
import { metricsKeyFor } from '../data/metrics'
import { logStorageKeyFor, safeLocalStorage, storageKeyFor, type StorageLike } from '../data/queueStore'
import { LEARNED_AT_PREFIX } from '../data/reviewLog'
import type { WriteQueue } from '../data/writeQueue'

// An account deleted on the server while this device still holds its session. The token stays a good JWT until it expires, so the app would go on writing as a user
// who is not there: a table with a key to auth.users refuses the row (23503), one without it takes it.

/**
 * What the auth server answers (403) to a token whose user has been deleted. A write's own error never decides this: 23503 can be about another key, and 401 or 403
 * about an expired login or a policy. Nor does `session_not_found`: the person is still there, and signing in again is enough (auth.ts).
 */
export const USER_GONE_CODE = 'user_not_found'

/** Whether the auth server says the signed-in user does not exist. Anything else, an unreachable server included, is no. */
export async function accountGone(client: Pick<SupabaseClient, 'auth'>): Promise<boolean> {
  try {
    const { error } = await client.auth.getUser()
    return error?.code === USER_GONE_CODE
  } catch {
    return false
  }
}

/** Removes what the device holds for one account: unsent writes and the small per-account notes. Theme and language are the device's and stay, as do other accounts' keys. */
export function forgetAccount(userId: string, storage: StorageLike | null = safeLocalStorage()): void {
  for (const key of [storageKeyFor(userId), logStorageKeyFor(userId), `${LEARNED_AT_PREFIX}${userId}`, metricsKeyFor(userId), `${FUNNEL_PREFIX}${userId}`]) {
    try {
      storage?.removeItem(key)
    } catch {
      // storage that cannot be written holds nothing that would be sent again
    }
  }
}

/** Which account a Telegram ID signed in to last, on this device (the Telegram ID follows, the value is the account's id). */
const LAST_ACCOUNT_PREFIX = 'riopalabras.account.v1.'

/**
 * At start-up: notes the account this Telegram ID signs in to, and when it is not the one noted before, removes what the device holds for the one it replaced.
 * An account deleted while its session had already expired is never seen as gone (the app just signs in anew), so this is what clears up after it. A second
 * Telegram account sharing this storage has a note of its own, and nothing of its is touched.
 */
export function rememberAccount(telegramId: number | null, userId: string, storage: StorageLike | null = safeLocalStorage()): void {
  if (telegramId === null || !storage) return
  const key = `${LAST_ACCOUNT_PREFIX}${telegramId}`
  try {
    const last = storage.getItem(key)
    if (last === userId) return
    if (last) forgetAccount(last, storage)
    storage.setItem(key, userId) // after the removal: cut short, the next start does it again
  } catch {
    // storage that cannot be read or written holds nothing that would be sent
  }
}

interface LeaveDeps {
  client: Pick<SupabaseClient, 'auth'>
  userId: string
  queue: Pick<WriteQueue, 'abandon'> | null
  /** False when the client already holds another account's session, which must stay. */
  signOut: boolean
  storage?: StorageLike | null
}

/**
 * Lets go of a deleted account: its session, then its queue and keys. False when the session could not be removed; nothing else is touched then, so that
 * loading the app again cannot find the same session and go round for ever.
 */
export async function leaveAccount({ client, userId, queue, signOut, storage }: LeaveDeps): Promise<boolean> {
  if (signOut) {
    try {
      await client.auth.signOut({ scope: 'local' }) // the server's refusal for a user it does not know is ignored by the client; the stored session goes
      if ((await client.auth.getSession()).data.session) return false
    } catch {
      return false
    }
  }
  queue?.abandon()
  forgetAccount(userId, storage)
  return true
}

/**
 * The app's one holder of all this, made once and handed the queue as it changes: asks, at most one question at a time, and starts the app over, at most once.
 * `reload` loads the app afresh, which signs in through Telegram and, for a new account, opens the intro. `onLeaving` says when the app should stop showing the
 * old account (true, before anything is removed: a screen still up could write its keys back) and, if it could not be left after all, show it again (false).
 */
export function createAccountWatch(reload: () => void, onLeaving: (leaving: boolean) => void = () => {}, storage?: StorageLike | null) {
  let queue: LeaveDeps['queue'] = null
  let leaving = false
  let checking = false

  const startOver = async (client: LeaveDeps['client'], userId: string, signOut: boolean): Promise<void> => {
    if (leaving) return
    leaving = true
    const current = queue // taken now: the app lets go of its queue as soon as it stops showing the account
    onLeaving(true)
    if (await leaveAccount({ client, userId, queue: current, signOut, storage })) reload()
    else {
      leaving = false
      onLeaving(false)
    }
  }

  return {
    use(current: LeaveDeps['queue']) {
      queue = current
    },
    /** True once the app is on its way out: nobody should be signed in again meanwhile. */
    leaving: () => leaving,
    startOver,
    async check(client: LeaveDeps['client'], userId: string): Promise<void> {
      if (checking || leaving) return
      checking = true
      try {
        if (await accountGone(client)) await startOver(client, userId, true)
      } finally {
        checking = false
      }
    },
  }
}
