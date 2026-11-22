// Turning database values into form text and back, by column type (data browser).
import type { Json } from '../../lib/database.types'
import type { Column, Row } from './api'

export type Kind = 'bool' | 'int' | 'num' | 'date' | 'datetime' | 'json' | 'enum' | 'uuid' | 'text'

export function kindOf(c: Pick<Column, 'udt' | 'enum'>): Kind {
  if (c.enum) return 'enum'
  switch (c.udt) {
    case 'bool':
      return 'bool'
    case 'int2':
    case 'int4':
    case 'int8':
      return 'int'
    case 'numeric':
    case 'float4':
    case 'float8':
      return 'num'
    case 'date':
      return 'date'
    case 'timestamptz':
    case 'timestamp':
      return 'datetime'
    case 'json':
    case 'jsonb':
      return 'json'
    case 'uuid':
      return 'uuid'
    default:
      return 'text'
  }
}

/** Value → text for an input. null → ''. */
export function toInput(v: Json | undefined, kind: Kind): string {
  if (v === null || v === undefined) return ''
  if (kind === 'json') return JSON.stringify(v, null, 2)
  return String(v)
}

/** Text from an input → value to send, or an error. '' means null (or "use the default" when adding). */
export function fromInput(s: string, c: Column): { value: unknown } | { error: string } {
  const kind = kindOf(c)
  const t = kind === 'json' || kind === 'text' ? s : s.trim()
  if (t === '') {
    if (c.nullable) return { value: null }
    return { error: `${c.name} is required.` }
  }
  switch (kind) {
    case 'int':
      return /^-?\d+$/.test(t) ? { value: Number(t) } : { error: `${c.name} must be a whole number.` }
    case 'num': {
      const n = Number(t.replace(',', '.'))
      return Number.isFinite(n) ? { value: n } : { error: `${c.name} must be a number.` }
    }
    case 'bool':
      return t === 'true' || t === 'false'
        ? { value: t === 'true' }
        : { error: `${c.name} must be yes or no.` }
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(t)
        ? { value: t }
        : { error: `${c.name} must be a date (YYYY-MM-DD).` }
    case 'uuid':
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)
        ? { value: t.toLowerCase() }
        : { error: `${c.name} must be an ID like 1b2c…` }
    case 'json':
      try {
        return { value: JSON.parse(t) }
      } catch {
        return { error: `${c.name} is not valid JSON.` }
      }
    case 'enum':
      return c.enum?.includes(t) ? { value: t } : { error: `${c.name}: choose one of ${c.enum?.join(', ')}.` }
    default:
      return { value: s }
  }
}

/** Short text for table cells and change lists. */
export function display(v: unknown, max = 60): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

export interface Change {
  field: string
  old: unknown
  next: unknown
}

/**
 * Compare form text with the original record. Returns the values to send and the
 * list of changes, or the first error. For a new record (old = null) empty optional
 * fields are left out so database defaults apply.
 */
export function collectChanges(
  columns: Column[],
  old: Row | null,
  form: Record<string, string>,
): { values: Record<string, unknown>; changes: Change[] } | { error: string } {
  const values: Record<string, unknown> = {}
  const changes: Change[] = []
  for (const c of columns) {
    if (c.readonly || !(c.name in form)) continue
    const kind = kindOf(c)
    const text = form[c.name]
    if (old) {
      if (text === toInput(old[c.name], kind)) continue
    } else if (text.trim() === '' && (c.has_default || c.nullable)) {
      continue
    }
    const r = fromInput(text, c)
    if ('error' in r) return r
    if (old && JSON.stringify(r.value) === JSON.stringify(old[c.name])) continue
    values[c.name] = r.value
    changes.push({ field: c.name, old: old ? old[c.name] : undefined, next: r.value })
  }
  return { values, changes }
}
