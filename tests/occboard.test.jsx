/**
 * @file occboard.test.jsx
 * @description Behaviour of the home-first occupation board: sector scope
 *   (NOC group) and province scope, including the Yukon key mismatch
 *   (outlook uses YK, jobs/wages use YT).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OccBoard from '../src/OccBoard.jsx'

const PROVINCES = ['NL', 'PE', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC', 'YK', 'NT', 'NU']

function occ({ code, noc5, group, en, fr, outlook = {}, jobs = {}, wage = {}, hot = false }) {
  const fill = (keys, base) =>
    keys.reduce((acc, k) => ({ ...acc, [k]: k in base ? base[k] : null }), {})
  return {
    code,
    noc5,
    group,
    title: { en, fr },
    hot,
    outlook: fill(PROVINCES, outlook),
    jobs: fill(['CA', 'NL', 'PE', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU'], jobs),
    wage: fill(['CA', 'NL', 'NS', 'NB', 'QC', 'ON', 'MB', 'SK', 'AB', 'BC'], wage),
  }
}

const INDEX = {
  meta: { count: 2 },
  occs: [
    occ({
      code: 'NOC_00010', noc5: '00010', group: '0',
      en: 'Legislators', fr: 'Membres des corps législatifs',
      outlook: { YK: 4, ON: 3 },
      jobs: { CA: 0, ON: 0, YT: 0 },
      wage: { CA: 84000 },
    }),
    occ({
      code: 'NOC_00011', noc5: '00011', group: '0',
      en: 'Senior government managers', fr: 'Cadres supérieurs',
      outlook: { YK: 1, ON: 4 },
      jobs: { CA: 12, ON: 9, YT: 2 },
      wage: { CA: 120000 },
    }),
  ],
}

const getIndex = () => Promise.resolve(INDEX)
const noop = () => {}

describe('OccBoard — sector scope', () => {
  it('lists the occupations of the NOC group with a count', async () => {
    render(
      <OccBoard
        scope={{ kind: 'noc', id: '0' }}
        lang="en"
        provinceNames={{}}
        groups={[{ id: '0', en: 'Management', fr: 'Gestion' }]}
        getIndex={getIndex}
        onClose={noop}
        onPick={noop}
      />
    )
    expect(await screen.findByText('Legislators')).toBeInTheDocument()
    expect(screen.getByText('Senior government managers')).toBeInTheDocument()
    expect(screen.getByText(/2 occupations/)).toBeInTheDocument()
    expect(screen.getByText('Management')).toBeInTheDocument()
  })

  it('reports the picked occupation upward', async () => {
    const onPick = vi.fn()
    render(
      <OccBoard
        scope={{ kind: 'noc', id: '0' }}
        lang="en"
        provinceNames={{}}
        groups={[]}
        getIndex={getIndex}
        onClose={noop}
        onPick={onPick}
      />
    )
    await userEvent.click(await screen.findByText('Legislators'))
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick.mock.calls[0][0].code).toBe('NOC_00010')
  })
})

describe('OccBoard — province scope', () => {
  it('reads the Yukon outlook from YK while the job count comes from YT', async () => {
    render(
      <OccBoard
        scope={{ kind: 'prov', code: 'YT' }}
        lang="en"
        provinceNames={{ YT: 'Yukon' }}
        groups={[]}
        getIndex={getIndex}
        onClose={noop}
        onPick={noop}
      />
    )
    const row = (await screen.findByText('Legislators')).closest('button')
    expect(within(row).getByLabelText('5/5')).toBeInTheDocument()
    expect(within(row).getByText('Very Good')).toBeInTheDocument()
  })

  it('ranks provinces by outlook, then by postings', async () => {
    render(
      <OccBoard
        scope={{ kind: 'prov', code: 'ON' }}
        lang="en"
        provinceNames={{ ON: 'Ontario' }}
        groups={[]}
        getIndex={getIndex}
        onClose={noop}
        onPick={noop}
      />
    )
    await screen.findByText('Senior government managers')
    const rows = screen.getAllByRole('button').filter((b) => b.className.includes('ob-row'))
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Senior government managers')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Legislators')).toBeInTheDocument()
  })

  it('shows an em dash for provinces without a rating', async () => {
    render(
      <OccBoard
        scope={{ kind: 'prov', code: 'NU' }}
        lang="en"
        provinceNames={{ NU: 'Nunavut' }}
        groups={[]}
        getIndex={getIndex}
        onClose={noop}
        onPick={noop}
      />
    )
    const row = (await screen.findByText('Legislators')).closest('button')
    expect(within(row).getByText('—')).toBeInTheDocument()
    expect(within(row).getByLabelText('0/5')).toBeInTheDocument()
  })
})

describe('OccBoard — dismissal', () => {
  it('closes on Escape', async () => {
    const onClose = vi.fn()
    render(
      <OccBoard
        scope={{ kind: 'prov', code: 'ON' }}
        lang="en"
        provinceNames={{ ON: 'Ontario' }}
        groups={[]}
        getIndex={getIndex}
        onClose={onClose}
        onPick={noop}
      />
    )
    await screen.findByText('Legislators')
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('translates the chrome in French', async () => {
    render(
      <OccBoard
        scope={{ kind: 'prov', code: 'ON' }}
        lang="fr"
        provinceNames={{ ON: 'Ontario' }}
        groups={[]}
        getIndex={getIndex}
        onClose={noop}
        onPick={noop}
      />
    )
    expect(await screen.findByText(/professions/)).toBeInTheDocument()
    expect(screen.getByText('Membres des corps législatifs')).toBeInTheDocument()
  })
})
