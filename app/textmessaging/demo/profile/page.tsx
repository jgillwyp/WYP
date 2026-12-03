import ProfileTextDemoForm from '../../../components/ProfileTextDemoForm'

// Public demo of Profile's text-message opt-in, for Twilio campaign review.
// Plain Server Component, no searchParams, no Suspense, no RequireAuth —
// same reasoning as ../page.tsx: the full form is in the first HTML
// response, readable without JavaScript or a sign-in.
export default function ProfileTextDemoPage() {
  return <ProfileTextDemoForm />
}
