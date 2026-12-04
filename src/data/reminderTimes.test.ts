import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ALL_TIMES, DEFAULT_TIMES, MAX_TIMES, MIN_GAP_MINUTES, choosableTimes, minutesOf, nextTime, sortTimes, timeOf, timesFromRow, validTimes, withAddedTime, withTime, withoutTime } from './reminderTimes'

describe('a time', () => {
  it('is HH:00 or HH:30, and nothing else', () => {
    expect(ALL_TIMES).toHaveLength(48)
    expect(ALL_TIMES[0]).toBe('00:00')
    expect(ALL_TIMES[1]).toBe('00:30')
    expect(ALL_TIMES[47]).toBe('23:30')
    for (const t of ALL_TIMES) expect(timeOf(minutesOf(t) as number)).toBe(t)
    for (const bad of ['8:30', '08:15', '24:00', '08:30:00', ' 08:30', '', null, undefined, 830, ['08:30']]) expect(minutesOf(bad), String(bad)).toBeNull()
  })
})

describe('a list of times', () => {
  it('is one to three, ascending, two hours apart, also round the clock', () => {
    expect(DEFAULT_TIMES).toEqual(['20:00'])
    expect(MAX_TIMES).toBe(3)
    expect(MIN_GAP_MINUTES).toBe(120)
    for (const good of [['20:00'], ['08:30', '13:00', '20:00'], ['00:00', '02:00'], ['01:00', '23:00']]) expect(validTimes(good), good.join()).toBe(true)
    for (const bad of [[], ['20:00', '21:30'], ['20:00', '20:00'], ['13:00', '08:30'], ['08:00', '10:00', '12:00', '14:00'], ['23:00', '00:30'], [null], 'a', null, undefined]) expect(validTimes(bad), JSON.stringify(bad)).toBe(false)
  })

  it('is read from the row as it is when good, and as the evening one when not', () => {
    expect(timesFromRow(['08:30', '20:00'])).toEqual(['08:30', '20:00'])
    for (const raw of [null, undefined, [], ['20:00', '20:30'], 'x', 5]) expect(timesFromRow(raw)).toEqual(['20:00'])
    expect(timesFromRow(undefined)).not.toBe(DEFAULT_TIMES) // a copy
  })

  it('is sorted by the time of day', () => {
    expect(sortTimes(['20:00', '08:30', '13:00'])).toEqual(['08:30', '13:00', '20:00'])
    expect(sortTimes(['20:00', 'x', '08:30'])).toEqual(['08:30', '20:00'])
  })
})

describe('what a row may choose', () => {
  it('offers, for one row, only the times that keep the list valid: none closer than two hours to another row', () => {
    const options = choosableTimes(['20:00'])
    expect(options).not.toContain('19:30')
    expect(options).not.toContain('20:30')
    expect(options).not.toContain('21:30')
    expect(options).toContain('18:00')
    expect(options).toContain('22:00')
    expect(options).not.toContain('20:00') // another row's time is taken
    expect(choosableTimes(['08:30'])).toContain('20:00') // a row's own time is among its options: the others are all that is left out
    const two = choosableTimes(['08:30', '20:00'])
    for (const t of two) expect(validTimes(sortTimes(['08:30', '20:00', t])), t).toBe(true)
    expect(two).toContain('13:00')
    expect(two).not.toContain('09:30')
    expect(choosableTimes([]).length).toBe(48)
  })

  it('a time at the edge of the day keeps its distance round the clock: with 01:00, 23:00 is allowed and 23:30 is not', () => {
    const options = choosableTimes(['01:00'])
    expect(options).toContain('23:00')
    expect(options).not.toContain('23:30')
  })

  it('every choosable time of a row makes a valid list, and every time left out makes an invalid one', () => {
    for (const times of [['20:00'], ['08:30', '20:00'], ['00:00', '12:00']]) {
      const others = times.slice(1)
      const chosen = new Set(choosableTimes(others))
      for (const t of ALL_TIMES) expect(chosen.has(t), `${others.join()} + ${t}`).toBe(validTimes(sortTimes([...others, t])))
    }
  })
})

describe('adding a time', () => {
  it('starts at three hours after the latest, wrapping past midnight, at the first time that is allowed', () => {
    expect(nextTime(['20:00'])).toBe('23:00')
    expect(nextTime(['08:30'])).toBe('11:30')
    expect(nextTime(['08:30', '23:00'])).toBe('02:00') // 23:00 + 3h = 02:00, which is 3.5 hours before 08:30
    expect(nextTime(['20:00', '23:00'])).toBe('02:00')
    expect(nextTime(['22:00'])).toBe('01:00')
  })

  it('moves on to the next allowed time when three hours after is not allowed', () => {
    // 21:00 and 06:00: 00:00 is three hours after 21:00 but only 6 hours before 06:00 (fine); a tighter pair leaves less room
    expect(nextTime(['05:00', '21:00'])).toBe('00:00')
    expect(nextTime(['03:00', '07:00'])).toBe('10:00') // 07:00 + 3h; 03:00 and 10:00 are far enough round the clock
    const tight = nextTime(['01:00', '11:00'])
    expect(validTimes(sortTimes(['01:00', '11:00', tight as string]))).toBe(true)
  })

  it('is nothing when the list is full', () => {
    expect(nextTime(['08:30', '13:00', '20:00'])).toBeNull()
    expect(withAddedTime(['08:30', '13:00', '20:00'])).toBeNull()
  })

  it('gives a sorted, valid list whatever it starts from', () => {
    for (const a of ALL_TIMES) {
      const one = withAddedTime([a]) as string[]
      expect(validTimes(one), a).toBe(true)
      expect(one).toEqual(sortTimes(one))
      const two = withAddedTime(one)
      if (two) expect(validTimes(two), one.join()).toBe(true)
    }
  })
})

describe('changing and removing', () => {
  it('changing a time re-sorts the list, and is refused when it would not be valid', () => {
    expect(withTime(['08:30', '13:00', '20:00'], 0, '21:30')).toBeNull() // 20:00 and 21:30
    expect(withTime(['08:30', '13:00', '20:00'], 0, '16:00')).toEqual(['13:00', '16:00', '20:00'])
    expect(withTime(['20:00'], 0, '08:30')).toEqual(['08:30'])
  })

  it('removing a time leaves the others, and never the last one', () => {
    expect(withoutTime(['08:30', '13:00', '20:00'], 1)).toEqual(['08:30', '20:00'])
    expect(withoutTime(['20:00'], 0)).toBeNull()
  })
})

// The same rules are in the proxy (reminder-slots.js). When that repo is next to this one, the two are asked about every list of one to three times, and must agree.
const proxy = resolve(__dirname, '../../../riopalabras-proxy/reminder-slots.js')
describe.skipIf(!existsSync(proxy))('the proxy\'s rule (riopalabras-proxy/reminder-slots.js)', () => {
  it('says the same as this one about every list of one to three half-hour times', () => {
    const theirs = createRequire(import.meta.url)(proxy) as { validTimes: (t: unknown) => boolean; MAX_TIMES: number; MIN_GAP_MINUTES: number }
    expect([theirs.MAX_TIMES, theirs.MIN_GAP_MINUTES]).toEqual([MAX_TIMES, MIN_GAP_MINUTES])
    const check = (list: string[]) => expect(validTimes(list), list.join()).toBe(theirs.validTimes(list))
    for (const a of ALL_TIMES) {
      check([a])
      for (const b of ALL_TIMES) {
        check([a, b])
        for (const c of ALL_TIMES) if ((minutesOf(a) as number) % 60 === 0 || (minutesOf(c) as number) % 60 === 30) check([a, b, c])
      }
    }
  })
})
