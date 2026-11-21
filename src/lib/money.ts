// Money is whole rupees (integers). Display with Indian digit grouping.
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** 123450 → '₹1,23,450' */
export function formatRupees(n: number): string {
  return `${n < 0 ? '−' : ''}₹${inr.format(Math.abs(Math.round(n)))}`
}

/** 123450 → '1,23,450' (no symbol) */
export function formatNumber(n: number): string {
  return inr.format(n)
}

/** Parse input like '1,500' or '₹ 500' into whole rupees. Empty → 0. Invalid → null. */
export function parseRupees(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '')
  if (cleaned === '') return 0
  if (!/^\d+$/.test(cleaned)) return null
  const n = Number(cleaned)
  return Number.isSafeInteger(n) ? n : null
}
