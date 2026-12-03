import type { Metadata } from 'next'

// Browser-tab title for the Terms of Service page (page.tsx is a Client
// Component, which can't export metadata).
export const metadata: Metadata = {
  title: 'Terms of Service | Would You Please',
}

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children
}
