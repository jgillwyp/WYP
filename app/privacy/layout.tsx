import type { Metadata } from 'next'

// page.tsx is a Client Component, which can't export metadata, so the
// browser-tab title lives here. Twilio's campaign review requires the page
// to be titled "Privacy Policy".
export const metadata: Metadata = {
  title: 'Privacy Policy | Would You Please',
}

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children
}
