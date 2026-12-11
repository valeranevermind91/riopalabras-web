import { describe, expect, it } from 'vitest'
import { lastDays } from './metrics'
import { activityDots, countedDays, weekdayLetter } from './streakDots'
import { strings } from '../strings'

const MON = new Date(2026, 9, 5, 12) // Monday 5 October 2026

describe('weekday letters (week starts Monday, taken from the date)', () => {
  it('Mon..Sun are M T W T F S S', () => {
    expect(strings.home.weekdays.join('')).toBe('MTWTFSS')
    const week = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11']
    expect(week.map(weekdayLetter).join('')).toBe('MTWTFSS')
  })

  it('comes from the date itself, wherever it falls (month and year ends, leap day)', () => {
    expect(weekdayLetter('2026-12-31')).toBe('T') // Thursday
    expect(weekdayLetter('2027-01-01')).toBe('F')
    expect(weekdayLetter('2028-02-29')).toBe('T') // Tuesday
    expect(weekdayLetter('2026-10-04')).toBe('S') // Sunday
  })
})

describe('the dots', () => {
  it('seven, six days ago first and today last, with the letters of their own dates', () => {
    const dots = activityDots(MON, new Set(), false)
    expect(dots.map((d) => d.date)).toEqual(lastDays(MON))
    expect(dots.map((d) => d.letter).join('')).toBe('TWTFSSM')
    expect(dots.filter((d) => d.today).map((d) => d.date)).toEqual(['2026-10-05'])
  })

  it('the labels follow the calendar, not the position: another day, another sequence', () => {
    const friday = activityDots(new Date(2026, 9, 9, 12), new Set(), false) // Friday 9 October 2026
    expect(friday.map((d) => d.letter).join('')).toBe('SSMTWTF')
    expect(friday.at(-1)!.letter).toBe('F')
  })

  it('active from the server\'s days; today also from the local row; others never from the local row', () => {
    const dots = activityDots(MON, new Set(['2026-10-03']), true)
    expect(dots.filter((d) => d.active).map((d) => d.date)).toEqual(['2026-10-03', '2026-10-05'])
    expect(activityDots(MON, new Set(), false).some((d) => d.active)).toBe(false)
  })
})

describe('the dots are not a streak', () => {
  it('the module no longer computes a streak from them: the number is the stored one (computeStreak)', async () => {
    const mod = await import('./streakDots')
    expect(Object.keys(mod).sort()).toEqual(['DOT_COUNT', 'activityDots', 'countedDays', 'weekdayLetter'])
  })
})

describe('the days that counted toward the streak (the stored run: streak_count days ending on streak_last_activity_date)', () => {
  const run = (streakCount: number, streakLastActivityDate: string | null) => [...countedDays({ streakCount, streakLastActivityDate })].sort()

  it('the run ends on the last counted day and goes back streak_count days, whether or not it is broken since', () => {
    expect(run(3, '2026-10-05')).toEqual(['2026-10-03', '2026-10-04', '2026-10-05'])
    expect(run(1, '2026-10-02')).toEqual(['2026-10-02'])
    expect(run(2, '2026-09-20')).toEqual(['2026-09-19', '2026-09-20']) // old: outside the week, which the dots simply ignore
  })

  it('across a month and a year end, and a daylight-saving change, by calendar days', () => {
    expect(run(3, '2026-11-01')).toEqual(['2026-10-30', '2026-10-31', '2026-11-01'])
    expect(run(2, '2027-01-01')).toEqual(['2026-12-31', '2027-01-01'])
    expect(run(3, '2026-03-30')).toEqual(['2026-03-28', '2026-03-29', '2026-03-30'])
  })

  it('no more than the week is ever produced, however long the streak', () => {
    expect(countedDays({ streakCount: 1200, streakLastActivityDate: '2026-10-05' }).size).toBe(7)
    expect(countedDays({ streakCount: 1200, streakLastActivityDate: '2026-10-05' }, 3).size).toBe(3)
  })

  it('nothing without a date or a count', () => {
    expect(run(5, null)).toEqual([])
    expect(run(0, '2026-10-05')).toEqual([])
    expect(run(-2, '2026-10-05')).toEqual([])
    expect(run(5, 'not a date')).toEqual([])
  })

  it('a counted day lights its dot even when the server has no row, and is filled; an active day that did not count is lit but not filled', () => {
    const counted = countedDays({ streakCount: 2, streakLastActivityDate: '2026-10-04' })
    const dots = activityDots(MON, new Set(['2026-10-02', '2026-10-05']), false, undefined, counted)
    expect(dots.filter((d) => d.counted).map((d) => d.date)).toEqual(['2026-10-03', '2026-10-04'])
    expect(dots.filter((d) => d.active).map((d) => d.date)).toEqual(['2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05'])
    expect(dots.filter((d) => d.active && !d.counted).map((d) => d.date)).toEqual(['2026-10-02', '2026-10-05'])
  })
})
