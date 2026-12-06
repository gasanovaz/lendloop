export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#1E4D3B" />
        <path
          d="M11 10.5C11 9.67 11.67 9 12.5 9H19.5C21.43 9 23 10.57 23 12.5V14.5"
          stroke="#F6F4EF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M20.5 12.5L23 15L25.5 12.5"
          stroke="#F6F4EF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M21 21.5C21 22.33 20.33 23 19.5 23H12.5C10.57 23 9 21.43 9 19.5V17.5"
          stroke="#E5B97C"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M11.5 19.5L9 17L6.5 19.5"
          stroke="#E5B97C"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-semibold tracking-tight text-[var(--ll-ink)]">
          LendLoop
        </span>
        {!compact && (
          <span className="mt-0.5 text-[11px] text-[var(--ll-ink-muted)]">
            Neighborhood tool board
          </span>
        )}
      </span>
    </span>
  );
}
