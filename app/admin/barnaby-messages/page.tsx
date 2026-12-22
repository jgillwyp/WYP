'use client'

import RequireAdmin from '../../RequireAdmin'
import AdminBarnabyMessagesForm from '../../components/AdminBarnabyMessagesForm'

export default function AdminBarnabyMessagesPage() {
  return (
    <RequireAdmin>
      <AdminBarnabyMessagesForm />
    </RequireAdmin>
  )
}
