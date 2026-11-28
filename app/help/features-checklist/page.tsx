'use client'

import RequireAuth from '../../RequireAuth'
import TesterChecklistForm from '../../components/TesterChecklistForm'

// Features Usage Checklist (2026-11-28) — the normal-user version of the
// Pre-Release Tester Checklist, reached from Housekeeping → Help.
export default function FeaturesChecklistPage() {
  return (
    <RequireAuth>
      <TesterChecklistForm variant="user" />
    </RequireAuth>
  )
}
