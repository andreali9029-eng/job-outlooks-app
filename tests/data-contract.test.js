/**
 * @file data-contract.test.js
 * @description Guards the JSON that the daily/monthly pipelines rewrite.
 *   These run in CI *before* the data commit, so a broken scrape fails the
 *   workflow instead of being published.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))

const index = read('../public/data/match-index.json')
const latest = read('../public/data/trends/jobcounts-latest.json')
const history = read('../public/data/trends/jobcounts-history.json')

const PROVINCES = ['NL', 'PE', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC', 'YK', 'NT', 'NU']
const JOB_KEYS = ['CA', 'NL', 'PE', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU']
const WAGE_KEYS = ['CA', 'NL', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC']

describe('match-index.json', () => {
  it('holds the full NOC 2021 set and says so in meta', () => {
    expect(index.occs).toHaveLength(516)
    expect(index.meta.count).toBe(516)
    expect(index.meta.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('has no duplicate occupation codes', () => {
    const codes = index.occs.map((o) => o.code)
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('keeps code, noc5 and group consistent', () => {
    index.occs.forEach((o) => {
      expect(o.code).toBe(`NOC_${o.noc5}`)
      expect(o.noc5).toMatch(/^\d{5}$/)
      expect(o.group).toBe(o.noc5[0])
    })
  })

  it('covers all NOC groups with the documented counts', () => {
    const byGroup = {}
    index.occs.forEach((o) => { byGroup[o.group] = (byGroup[o.group] || 0) + 1 })
    expect(byGroup).toEqual({
      '0': 6, '1': 60, '2': 66, '3': 43, '4': 52,
      '5': 37, '6': 61, '7': 94, '8': 29, '9': 68,
    })
  })

  it('has bilingual titles on every occupation', () => {
    index.occs.forEach((o) => {
      expect(o.title.en.length).toBeGreaterThan(0)
      expect(o.title.fr.length).toBeGreaterThan(0)
    })
  })

  it('uses 13 provinces for outlook (Yukon is YK, never YT)', () => {
    index.occs.forEach((o) => {
      expect(Object.keys(o.outlook).sort()).toEqual([...PROVINCES].sort())
      expect(o.outlook).not.toHaveProperty('YT')
    })
  })

  it('keeps job and wage keys inside their canonical region sets', () => {
    index.occs.forEach((o) => {
      Object.keys(o.jobs).forEach((k) => {
        expect(JOB_KEYS).toContain(k)
      })
      // The outlook/ jobs split: YK is the outlook key, YT the jobs key.
      expect(o.jobs).not.toHaveProperty('YK')

      Object.keys(o.wage).forEach((k) => {
        expect(WAGE_KEYS).toContain(k)
      })
      expect(o.wage).not.toHaveProperty('YT')
    })
  })

  it('populates job counts only for the curated hot occupations', () => {
    const withJobs = index.occs.filter((o) => Object.keys(o.jobs).length > 0)
    expect(withJobs.length).toBeGreaterThan(0)
    withJobs.forEach((o) => expect(o.hot).toBe(true))
    index.occs
      .filter((o) => o.hot)
      .forEach((o) => expect(Object.keys(o.jobs).length).toBeGreaterThan(0))
  })

  it('keeps outlook on the 0-4 ordinal scale, or null when not rated', () => {
    index.occs.forEach((o) => {
      Object.values(o.outlook).forEach((v) => {
        if (v !== null) {
          expect(Number.isInteger(v)).toBe(true)
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(4)
        }
      })
    })
  })

  it('keeps every live job count a non-negative integer', () => {
    index.occs.forEach((o) => {
      Object.values(o.jobs).forEach((v) => {
        expect(Number.isInteger(v)).toBe(true)
        expect(v).toBeGreaterThanOrEqual(0)
      })
    })
  })

  it('keeps wages positive where present and never zero-filled', () => {
    index.occs.forEach((o) => {
      Object.entries(o.wage).forEach(([, v]) => {
        expect(typeof v).toBe('number')
        expect(v).toBeGreaterThan(0)
      })
    })
  })

  it('marks the curated hot list, not everything', () => {
    const hot = index.occs.filter((o) => o.hot).length
    expect(hot).toBeGreaterThan(0)
    expect(hot).toBeLessThan(60)
  })

  it('has at least 300 occupations with a real outlook somewhere', () => {
    const rated = index.occs.filter((o) =>
      Object.values(o.outlook).some((v) => typeof v === 'number')
    ).length
    expect(rated).toBeGreaterThanOrEqual(300)
  })
})

describe('trend snapshots', () => {
  it('dates the latest snapshot in ISO form', () => {
    expect(latest.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(Date.parse(latest.date))).toBe(false)
  })

  it('carries every region for every tracked occupation', () => {
    const codes = Object.keys(latest.counts)
    expect(codes.length).toBeGreaterThan(0)
    codes.forEach((c) => {
      expect(Object.keys(latest.counts[c]).sort()).toEqual([...JOB_KEYS].sort())
    })
  })

  it('never reports a negative posting count', () => {
    Object.values(latest.counts).forEach((row) =>
      Object.values(row).forEach((v) => {
        expect(Number.isInteger(v)).toBe(true)
        expect(v).toBeGreaterThanOrEqual(0)
      })
    )
  })

  it('keeps the history aligned with the latest snapshot', () => {
    expect(history.updated).toBe(latest.date)
    const codes = Object.keys(history.occupations)
    expect(codes.length).toBeGreaterThan(0)

    codes.forEach((code) => {
      const occ = history.occupations[code]
      expect(occ.title_en.length).toBeGreaterThan(0)
      expect(occ.title_fr.length).toBeGreaterThan(0)
      Object.entries(occ.series).forEach(([region, s]) => {
        expect(s.dates).toHaveLength(s.counts.length)
        expect(s.dates.length).toBeGreaterThan(1)
        expect([...s.dates].sort()).toEqual(s.dates)
        expect(s.dates[s.dates.length - 1]).toBe(history.updated)
        s.counts.forEach((v) => {
          expect(Number.isInteger(v)).toBe(true)
          expect(v).toBeGreaterThanOrEqual(0)
        })
        expect(region.length).toBeGreaterThanOrEqual(2)
      })
    })
  })
})
