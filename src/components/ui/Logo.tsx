/**
 * The Medixly wordmark, as on the website: Fraunces bold, set tight, in the
 * text colour, with the gold full stop.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display text-[24px] font-bold leading-none tracking-[-0.07em] text-foreground ${className}`}>
      Medixly<span className="text-highlight" aria-hidden="true">.</span>
    </span>
  );
}
