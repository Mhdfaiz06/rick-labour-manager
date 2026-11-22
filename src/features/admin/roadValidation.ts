import { S } from '../../lib/strings'

/** Same rules as the database (add_road / update_road). */
export function validateRoad(
  code: string,
  name: string,
  length: string,
): { error?: string; km: number | null } {
  const km = length.trim() === '' ? null : Number(length.trim().replace(',', '.'))
  if (!/^[A-Z]{2,4}$/.test(code) || code === 'ALL') return { error: S.admin.roadCodeHint, km }
  if (name.trim().length < 2 || name.trim().length > 60) return { error: 'Please enter the road name.', km }
  if (km !== null && (!Number.isFinite(km) || km <= 0 || km >= 10000))
    return { error: 'Length must be more than 0 km.', km }
  return { km }
}
