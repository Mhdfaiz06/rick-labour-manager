// WCAG AA contrast for every text/background pair in both themes.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  const out: Record<string, string> = {}
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2]
  return out
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function mix(fg: [number, number, number], bg: [number, number, number], a: number): [number, number, number] {
  return [0, 1, 2].map((i) => Math.round(fg[i] * a + bg[i] * (1 - a))) as [number, number, number]
}

function ratio(a: [number, number, number], b: [number, number, number]): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

const themes = {
  light: { tokens: block("[data-theme='light'] {"), badgeAlpha: 0.12 },
  dark: { tokens: block("[data-theme='dark'] {"), badgeAlpha: 0.18 },
}

describe.each(Object.entries(themes))('%s theme', (_name, { tokens: t, badgeAlpha }) => {
  it('parsed all tokens', () => {
    expect(Object.keys(t)).toHaveLength(15)
  })

  const pairs: [string, string][] = [
    ['text', 'bg'],
    ['text', 'surface'],
    ['text', 'surface-2'],
    ['text-muted', 'bg'],
    ['text-muted', 'surface'],
    ['text-muted', 'surface-2'],
    ['primary-fg', 'primary'],
    ['primary', 'surface'],
    ['primary', 'bg'],
    ['accent', 'surface'],
    ['warning', 'surface'],
    ['danger', 'surface'],
    ['danger', 'bg'],
    ['extra-fg', 'extra'],
    ['text', 'extra-soft'],
    ['text-muted', 'extra-soft'],
  ]
  it.each(pairs)('%s on %s ≥ 4.5:1', (fg, bg) => {
    expect(ratio(rgb(t[fg]), rgb(t[bg]))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['accent', 'warning', 'danger', 'primary'])('%s badge text on its tinted background ≥ 4.5:1', (c) => {
    const tinted = mix(rgb(t[c]), rgb(t.surface), badgeAlpha)
    expect(ratio(rgb(t[c]), tinted)).toBeGreaterThanOrEqual(4.5)
  })

  it('focus ring is visible against surfaces (≥ 3:1)', () => {
    expect(ratio(rgb(t.focus), rgb(t.surface))).toBeGreaterThanOrEqual(3)
    expect(ratio(rgb(t.focus), rgb(t.bg))).toBeGreaterThanOrEqual(3)
  })

  it('danger button text (white/surface on danger) ≥ 4.5:1', () => {
    expect(ratio(rgb(t['primary-fg']), rgb(t.danger))).toBeGreaterThanOrEqual(4.5)
  })

  it('"Not synced" pill text on warning ≥ 4.5:1', () => {
    expect(ratio(rgb(t['primary-fg']), rgb(t.warning))).toBeGreaterThanOrEqual(4.5)
  })

  it('accent button text on accent ≥ 4.5:1', () => {
    expect(ratio(rgb(t['primary-fg']), rgb(t.accent))).toBeGreaterThanOrEqual(4.5)
  })
})
