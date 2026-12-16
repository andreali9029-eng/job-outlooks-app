/**
 * @file netPay.test.js
 * @description Contract tests for the 2026 take-home pay calculator.
 *   Assertions are payroll-table invariants (caps, brackets, provincial
 *   differences) rather than hand-copied magic numbers, so a rate update in
 *   tax-2026.json does not have to be mirrored here.
 */
import { describe, it, expect } from 'vitest'
import { calcNetPay } from '../src/netPay.js'
import TAX from '../src/data/tax-2026.json'

const PROVINCES = ['NL', 'PE', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU']
const HOURS = 37.5
/** Hourly wage that produces exactly `gross` per year at 37.5 h/week. */
const wageFor = (gross) => gross / (HOURS * 52)

describe('calcNetPay — totals', () => {
  it('computes gross from wage × hours × 52 weeks', () => {
    const r = calcNetPay({ hourlyWage: 30, hoursPerWeek: HOURS, province: 'ON' })
    expect(r.annualGross).toBeCloseTo(30 * HOURS * 52, 6)
  })

  it('keeps gross = net + all deductions', () => {
    const r = calcNetPay({ hourlyWage: 42, hoursPerWeek: HOURS, province: 'ON', unionPct: 1.5 })
    const sum = r.fedTax + r.provTax + r.health + r.cpp + r.ei + r.qpip + r.union
    expect(sum).toBeCloseTo(r.totalDeductions, 6)
    expect(r.annualGross - r.totalDeductions).toBeCloseTo(r.annualNet, 6)
  })

  it('derives the hourly and biweekly figures from the annual net', () => {
    const r = calcNetPay({ hourlyWage: 35, hoursPerWeek: HOURS, province: 'BC' })
    expect(r.hourlyNet * HOURS * 52).toBeCloseTo(r.annualNet, 4)
    expect(r.biweeklyNet * 26).toBeCloseTo(r.annualNet, 4)
  })

  it('returns zero everywhere for a zero wage, never NaN', () => {
    const r = calcNetPay({ hourlyWage: 0, province: 'ON' })
    expect(r.annualNet).toBe(0)
    expect(r.totalDeductions).toBe(0)
    Object.values(r).forEach((v) => expect(Number.isNaN(v)).toBe(false))
  })

  it('is monotonic: a higher wage never lowers the net', () => {
    let prev = -1
    for (const w of [15, 25, 40, 60, 120]) {
      const net = calcNetPay({ hourlyWage: w, province: 'ON' }).annualNet
      expect(net).toBeGreaterThan(prev)
      prev = net
    }
  })

  it('produces finite, positive numbers for every province', () => {
    PROVINCES.forEach((province) => {
      const r = calcNetPay({ hourlyWage: 25, province })
      expect(Number.isFinite(r.annualNet)).toBe(true)
      expect(r.annualNet).toBeGreaterThan(0)
      expect(r.annualNet).toBeLessThan(r.annualGross)
    })
  })
})

describe('calcNetPay — statutory caps', () => {
  it('caps EI at the maximum insurable earnings', () => {
    const r = calcNetPay({ hourlyWage: 300, province: 'ON' })
    expect(r.ei).toBeCloseTo(TAX.ei.mie * TAX.ei.rate, 6)
  })

  it('uses the lower Quebec EI rate', () => {
    const on = calcNetPay({ hourlyWage: 300, province: 'ON' })
    const qc = calcNetPay({ hourlyWage: 300, province: 'QC' })
    expect(qc.ei).toBeCloseTo(TAX.ei.mie * TAX.ei.qcRate, 6)
    expect(qc.ei).toBeLessThan(on.ei)
  })

  it('caps CPP at YMPE plus the second-tier YAMPE ceiling', () => {
    const r = calcNetPay({ hourlyWage: 500, province: 'ON' })
    const expected =
      (TAX.cpp.ympe - TAX.cpp.exemption) * TAX.cpp.rate +
      (TAX.cpp.yampe - TAX.cpp.ympe) * TAX.cpp.cpp2Rate
    expect(r.cpp).toBeCloseTo(expected, 6)
  })

  it('charges QPIP only in Quebec', () => {
    expect(calcNetPay({ hourlyWage: 30, province: 'QC' }).qpip).toBeGreaterThan(0)
    expect(calcNetPay({ hourlyWage: 30, province: 'ON' }).qpip).toBe(0)
  })
})

describe('calcNetPay — Ontario health premium', () => {
  const healthAt = (gross) => calcNetPay({ hourlyWage: wageFor(gross), province: 'ON' }).health

  it('is zero at or below $20,000', () => {
    expect(healthAt(15000)).toBe(0)
    expect(healthAt(20000)).toBe(0)
  })

  it('steps through the published bands', () => {
    expect(healthAt(30000)).toBe(300)
    expect(healthAt(60000)).toBe(600)
    expect(healthAt(100000)).toBe(750)
    expect(healthAt(300000)).toBe(900)
  })

  it('is never charged outside Ontario', () => {
    ;['AB', 'BC', 'QC', 'NS'].forEach((p) => {
      expect(calcNetPay({ hourlyWage: 80, province: p }).health).toBe(0)
    })
  })
})

describe('calcNetPay — union dues', () => {
  it('deducts the requested percentage of gross', () => {
    const base = calcNetPay({ hourlyWage: 30, province: 'ON' })
    const dues = calcNetPay({ hourlyWage: 30, province: 'ON', unionPct: 2 })
    expect(dues.union).toBeCloseTo(base.annualGross * 0.02, 6)
    expect(dues.union - base.union).toBeCloseTo(base.annualGross * 0.02, 6)
  })

  it('clamps out-of-range percentages instead of producing a negative net', () => {
    const r = calcNetPay({ hourlyWage: 30, province: 'ON', unionPct: 999 })
    expect(r.union).toBeCloseTo(r.annualGross * 0.2, 6)
    expect(r.annualNet).toBeGreaterThan(0)
  })
})
