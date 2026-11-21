import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  applyTextSize,
  applyTheme,
  readTextSize,
  readThemeChoice,
  saveTextSize,
  saveThemeChoice,
  systemPrefersDark,
  type TextSize,
  type ThemeChoice,
} from '../lib/theme'

interface ThemeState {
  theme: ThemeChoice
  resolved: 'light' | 'dark'
  textSize: TextSize
  setTheme: (t: ThemeChoice) => void
  setTextSize: (s: TextSize) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeState | null>(null)

function subscribeSystem(cb: () => void) {
  if (typeof matchMedia !== 'function') return () => {}
  const mq = matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(readThemeChoice)
  const [textSize, setTextSizeState] = useState<TextSize>(readTextSize)
  const systemDark = useSyncExternalStore(subscribeSystem, systemPrefersDark, () => false)
  const resolved: 'light' | 'dark' = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme

  useEffect(() => applyTheme(resolved), [resolved])
  useEffect(() => applyTextSize(textSize), [textSize])

  const setTheme = useCallback((t: ThemeChoice) => {
    saveThemeChoice(t)
    setThemeState(t)
  }, [])

  const setTextSize = useCallback((s: TextSize) => {
    saveTextSize(s)
    setTextSizeState(s)
  }, [])

  const toggle = useCallback(() => setTheme(resolved === 'dark' ? 'light' : 'dark'), [resolved, setTheme])

  const value = useMemo(
    () => ({ theme, resolved, textSize, setTheme, setTextSize, toggle }),
    [theme, resolved, textSize, setTheme, setTextSize, toggle],
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
