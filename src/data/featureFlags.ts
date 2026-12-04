import type { SupabaseClient } from '@supabase/supabase-js'

// Feature flags, the app's side. The model and the rule are in the proxy repo's sql/feature-flags.sql: a flag has a ROLLOUT (off / admin / all, the owner's dial for the whole product),
// and a person can have per-user rows (a tester let in or kept out, later an entitlement); the database works out which flags are ON for the signed-in person and says so through ONE
// function, my_feature_flags(), which answers with the names and only theirs. The tables themselves cannot be read or written from here (row-level security, no policy).
//
//   - an unknown flag, a name the server does not send, a failed request, no session: OFF. Nothing here can break the app; a feature behind a flag simply is not there.
//   - the request is made once, when the person is known (lib/featureFlags.ts holds the answer for the session); the app never writes a flag.

/** The flags this build of the app knows. A feature is added here when it is built, and its row is made by the SQL that ships with it (off). */
export const FEATURE_FLAGS = ['topic_sets'] as const
export type FeatureFlag = (typeof FEATURE_FLAGS)[number]

/** The names of the flags that are on, from what the server sent: an array of text, and anything else (null, an object, a number) is no flags at all. Non-text entries are dropped. */
export function parseFlags(raw: unknown): ReadonlySet<string> {
  return new Set(Array.isArray(raw) ? raw.filter((name): name is string => typeof name === 'string') : [])
}

/** The flags that are on for the signed-in person. Throws when the request fails (the caller treats that as "all off"). */
export async function fetchFlags(client: Pick<SupabaseClient, 'rpc'>): Promise<ReadonlySet<string>> {
  const { data, error } = await client.rpc('my_feature_flags')
  if (error) throw new Error(error.message)
  return parseFlags(data)
}
