/**
 * The logo mark, shared by WypHeader and LandingPage (2026-12-27). Same
 * artwork as the app icon (public/icons/icon-source.svg) without its blue
 * square. The bubble's outline color is CSS (.logo-outline, globals.css):
 * brand blue on white, white inside the blue .hdr.
 */
export default function WypLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="2 12 232 202" aria-hidden="true">
      <path
        className="logo-outline"
        d="M 64,22 H 144 A 36 36 0 0 1 180,58 V 126 A 36 36 0 0 1 144,162 H 96 L 10,204 L 34,146 A 36 36 0 0 1 28,126 V 58 A 36 36 0 0 1 64,22 Z"
        fill="#FFFFFF"
        strokeLinejoin="round"
      />
      <rect x="50" y="48" width="106" height="16" rx="8" fill="#1F2933" />
      <rect x="50" y="82" width="80" height="16" rx="8" fill="#1F2933" />
      <rect x="50" y="116" width="40" height="16" rx="8" fill="#1F2933" />
      <polyline
        points="104,122 140,158 210,52"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="44"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="104,122 140,158 210,52"
        fill="none"
        stroke="#1F2933"
        strokeWidth="28"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
