// LD Trucking Services logo: a two-tone truck with the letters hidden in its shape —
// the light-blue cargo box is a "D" (rounded front corner) and the white cab is an "L" (cabin + hood).
// Same artwork as src/app/icon.svg (the browser tab icon).
export function Logo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} role="img" aria-label="LD Trucking Services">
      <rect width="48" height="48" rx="11" fill="#24589a" />
      <path d="M5 14h14a6 6 0 0 1 6 6v11H5z" fill="#9cc0e8" />
      <path d="M27 15h5a2 2 0 0 1 2 2v7h7a2 2 0 0 1 2 2v5H27z" fill="#fff" />
      <rect x="29" y="17.5" width="3" height="4" rx=".8" fill="#24589a" />
      <path d="M5 31h38" stroke="#fff" strokeWidth="2" />
      <circle cx="12" cy="34" r="3.8" fill="#24589a" stroke="#fff" strokeWidth="2.4" />
      <circle cx="36" cy="34" r="3.8" fill="#24589a" stroke="#fff" strokeWidth="2.4" />
    </svg>
  );
}
