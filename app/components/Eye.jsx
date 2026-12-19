export default function Eye({ hidden = false }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    {hidden && <path d="M3 3L21 21" />}
  </svg>
}
