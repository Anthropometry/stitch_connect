import { describe, expect, it } from 'vitest'
import { verdict } from './photoCheck'

describe('M6 clothing check verdict (spec §3)', () => {
  it('flags a sure non-clothing guess', () => {
    expect(verdict([{ label: 'running shoe', score: 0.9 }, { label: 'sandal', score: 0.05 }])).toBe('running shoe')
    expect(verdict([{ label: 'purse', score: 0.7 }])).toBe('purse')
  })
  it('never flags when unsure, when it looks like clothing, or with no guesses', () => {
    expect(verdict([{ label: 'running shoe', score: 0.4 }])).toBeNull()
    expect(verdict([{ label: 'abaya', score: 0.8 }])).toBeNull()
    expect(verdict([{ label: 'sports car', score: 0.7 }, { label: 'kimono', score: 0.1 }])).toBeNull()
    expect(verdict([])).toBeNull()
  })
})
