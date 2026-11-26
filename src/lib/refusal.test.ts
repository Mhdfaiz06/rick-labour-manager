import { describe, expect, it } from 'vitest'
import { explainRefusal, sendKey } from './refusal'

// Real messages from the database (supabase/migrations), as users see them.
const cases: [string, string][] = [
  ['Abhijit Bagdi is marked present in attendance on Thu 26 Nov (VC Road). Bill it from Live attendance instead.', 'attendance'],
  ['Victor is already in weekly entry #46 for Thu 29 Oct.', 'entry'],
  ['Anil is already billed in #200.', 'entry'],
  ['Anil is already present on Thu 26 Nov.', 'entry'],
  ['A statement for this road, week and section already exists.', 'duplicate'],
  ['A daily entry for this road, date and section already exists.', 'duplicate'],
  ['Entry #12 for this road, week and section has rejected labourers. Open it and use Edit & resend.', 'duplicate'],
  ['This entry was changed since you opened it, so your changes were not saved. Please open it again.', 'stale'],
  ['The DGM has already approved this entry, so your changes were not saved.', 'stale'],
  ['Nasim already marked this day (at 1:20 PM). Your changes were not saved – open it again to see theirs.', 'stale'],
  ['This statement was already resent as #47. Open that one instead.', 'stale'],
  ['Nothing has changed.', 'nothing'],
  ['Attendance for Mon 26 Oct was locked at 12:00 PM on Tue 27 Oct.', 'locked'],
  ['Anil is in bill #200, so its attendance can\'t be changed.', 'locked'],
  ['You can\'t enter a week that hasn\'t started yet.', 'locked'],
  ['You don\'t have access to this road.', 'access'],
  ['Only the supervisor who took this attendance can bill it.', 'access'],
  ['Your access has been turned off. Please contact the DGM.', 'access'],
  ['Tintu is marked inactive. Turn them back on in Labourers first.', 'labourer'],
  ['Victor is added twice.', 'labourer'],
  ['Labourer 3 is not on the VC list.', 'labourer'],
  ['Every labourer needs at least one attendance day. Remove anyone who did not work.', 'days'],
  ['Add at least one labourer.', 'days'],
  ['A statement can have at most 10 labourers.', 'days'],
  ['Anil: deduction can\'t be negative.', 'amount'],
  ['Anil: Grass cutting days (4) can\'t be more than attendance days (3).', 'amount'],
  ['Anil: extra work "Culvert": enter an amount between ₹1 and ₹1,00,000.', 'amount'],
  ['Anil: only one day can be added at billing.', 'amount'],
  ['Please enter the section / chainage.', 'details'],
  ['That date is not a week-ending day. Please choose a week from the list.', 'details'],
  ['Daily entries can only be made for today and the 4 days before.', 'details'],
  ['That wage plan is not available any more. Choose another.', 'details'],
  ['Something went wrong. Please try again.', 'other'],
]

describe('explainRefusal', () => {
  it.each(cases)('%s → %s', (message, kind) => {
    const r = explainRefusal(message)
    expect(r.kind).toBe(kind)
    expect(r.message).toBe(message)
    expect(r.fix.length).toBeGreaterThan(20)
  })

  it('picks up the entry number', () => {
    expect(explainRefusal('Victor is already in weekly entry #46 for Thu 29 Oct.').entryNo).toBe(46)
    expect(explainRefusal('Nothing has changed.').entryNo).toBeNull()
  })
})

describe('sendKey', () => {
  it('is the same for the same content and different after any change', () => {
    expect(sendKey({ a: 1, b: [1, 2] })).toBe(sendKey({ a: 1, b: [1, 2] }))
    expect(sendKey({ a: 1, b: [1, 2] })).not.toBe(sendKey({ a: 1, b: [1, 3] }))
    expect(sendKey(undefined)).toBe('null')
  })
})
