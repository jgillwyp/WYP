'use client'

import RequireAuth from '../../RequireAuth'
import ProfileForm from '../../components/ProfileForm'

export default function ProfilePage() {
  return (
    <RequireAuth>
      <ProfileForm />
    </RequireAuth>
  )
}
