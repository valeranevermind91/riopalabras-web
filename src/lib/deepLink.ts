// Where a link into the app asks to open. The bot's reminder has an "Изменить время" button that opens the Mini App at `/?open=reminders`: Settings, at the reminders.
// Only the places listed here can be asked for; anything else in the address is ignored.

export type DeepLink = 'reminders'

const PARAM = 'open'
const PLACES: readonly DeepLink[] = ['reminders']

/** The place the address (its query string, as in `location.search`) asks for, or null. */
export function readDeepLink(search: string): DeepLink | null {
  const value = new URLSearchParams(search).get(PARAM)
  return PLACES.find((place) => place === value) ?? null
}

/**
 * The address without the `open` parameter, as a path and query and hash to hand to history.replaceState: so a reload (or Back) does not open the place again. The hash is kept
 * as it is: Telegram passes the launch data in it. Null when the address has no such parameter (nothing to change).
 */
export function withoutDeepLink(pathname: string, search: string, hash: string): string | null {
  const params = new URLSearchParams(search)
  if (!params.has(PARAM)) return null
  params.delete(PARAM)
  const rest = params.toString()
  return `${pathname}${rest ? `?${rest}` : ''}${hash}`
}
