import { describe, expect, it } from 'vitest'
import { LEECH_LAPSES, createLapseReader, earlierLapses, leechCount } from './lapses'

const row = (es_word: string, session_id: string | null) => ({ es_word, session_id })

describe('how often a word has been forgotten', () => {
  it('counts sittings, not rows: the «Еще раз» rows of a sitting do not add to it', () => {
    const counts = earlierLapses([row('a', 's1'), row('a', 's1'), row('a', 's1'), row('a', 's2'), row('b', 's1')], 'now')
    expect([counts.get('a'), counts.get('b'), counts.get('c')]).toEqual([2, 1, undefined])
  })

  it('leaves out this sitting, whose Again may already have reached the server; a row with no session is a sitting of its own', () => {
    expect(earlierLapses([row('a', 'now'), row('a', null), row('a', null)], 'now').get('a')).toBe(2)
  })

  it('asks from the fourth lapse, counting the one just made', () => {
    expect(LEECH_LAPSES).toBe(4)
    expect([0, 2, 3, 4, 11].map(leechCount)).toEqual([null, null, 4, 5, 12])
  })

  it('reads the Again rows of Review only, for these words and this user; a refused read throws', async () => {
    const asked: unknown[][] = []
    const client = (result: { data: unknown; error: unknown }) => {
      const query = { select: (c: string) => (asked.push(['select', c]), query), eq: (c: string, v: unknown) => (asked.push([c, v]), query), in: async (c: string, v: unknown) => (asked.push([c, v]), result) }
      return { from: (t: string) => (asked.push(['from', t]), query) } as never
    }
    await expect(createLapseReader(client({ data: [row('a', 's1')], error: null }), 'u1')(['a', 'b'])).resolves.toEqual([row('a', 's1')])
    expect(asked).toEqual([['from', 'review_log'], ['select', 'es_word, session_id'], ['user_id', 'u1'], ['mode', 'review'], ['rating', 1], ['es_word', ['a', 'b']]])
    await expect(createLapseReader(client({ data: null, error: new Error('refused') }), 'u1')(['a'])).rejects.toThrow('refused')
  })
})
