/** Opsonin mark: a core (the robot) held by two stacked arc blades; the outer blade is the
 *  immune membrane, open at the top-right where the antibody enters. Monochrome by design. */
export function LogoMark({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <path d="M41 17.5A19 19 0 1 1 30.5 6.1" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="butt" />
      <path d="M35.2 21.2A12.5 12.5 0 1 1 27.4 12" fill="none" stroke="currentColor" strokeWidth="3.4" opacity=".72" />
      <circle cx="24" cy="24" r="5.2" fill="currentColor" />
      <path d="M33.5 4.5 43.5 14.5" stroke="currentColor" strokeWidth="2.4" opacity=".9" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`display inline-flex items-center gap-2.5 text-[15px] font-bold tracking-[.18em] ${className}`}>
      <LogoMark size={28} />
      OPSONIN
    </span>
  );
}
