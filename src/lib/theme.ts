// Theme + text size. The same logic runs before React in index.html (pre-paint script)
// so the page never flashes the wrong theme. Keep the keys and colours in sync.
import { readStore, writeStore } from './storage'

export type ThemeChoice = 'light' | 'dark' | 'system'
export type TextSize = 'normal' | 'large'

export const THEME_KEY = 'rick.theme'
export const TEXT_SIZE_KEY = 'rick.textSize'

/** Top-bar colour per theme, used for <meta name="theme-color">. */
const BAR_COLOR = { light: '#FFFFFF', dark: '#161E27' } as const

export function readThemeChoice(): ThemeChoice {
  const v = readStore(THEME_KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

export function readTextSize(): TextSize {
  return readStore(TEXT_SIZE_KEY) === 'large' ? 'large' : 'normal'
}

export function systemPrefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  return choice === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : choice
}

export function applyTheme(choice: ThemeChoice): void {
  const resolved = resolveTheme(choice)
  document.documentElement.setAttribute('data-theme', resolved)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[resolved])
}

export function applyTextSize(size: TextSize): void {
  document.documentElement.classList.toggle('text-large', size === 'large')
}

export function saveThemeChoice(choice: ThemeChoice): void {
  writeStore(THEME_KEY, choice === 'system' ? null : choice)
}

export function saveTextSize(size: TextSize): void {
  writeStore(TEXT_SIZE_KEY, size === 'large' ? 'large' : null)
}
