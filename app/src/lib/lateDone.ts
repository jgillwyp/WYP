// Done late (2026-11-28) — Jim: "The Done Date when later than the Due Date
// should show as red text throughout the app (including printed reports)."
// One shared rule so every list, detail screen, and print report agrees:
// both dates set and the Done Date falls on a later calendar day than the
// Due Date. Calendar-date only, same as every other overdue check in the app
// (Due/Done Time are not compared). Both values are ISO 'YYYY-MM-DD' strings,
// so plain string comparison orders them correctly.
export function isDoneLate(dueDate: string | null | undefined, doneDate: string | null | undefined): boolean {
  const due = (dueDate ?? '').trim()
  const done = (doneDate ?? '').trim()
  return due !== '' && done !== '' && done > due
}
