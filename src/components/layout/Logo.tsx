/** App mark: a road on the brand colour. Matches public/favicon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#1E4E79" />
      <path d="M22 54 L29 10 h6 L42 54 Z" fill="#FFFFFF" />
      <path d="M32 16 v6 M32 28 v6 M32 40 v6" stroke="#1E4E79" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
