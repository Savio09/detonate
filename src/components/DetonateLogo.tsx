interface DetonateLogoProps {
  className?: string;
}

export function DetonateLogo({ className = "" }: DetonateLogoProps) {
  return (
    <a
      href="#"
      onClick={(event) => event.preventDefault()}
      className={`inline-flex items-center gap-2 min-w-0 shrink-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 ${className}`.trim()}
    >
      <img
        src="/detonate.svg"
        alt=""
        aria-hidden="true"
        className="h-7 w-7 shrink-0"
      />
      <span className="text-sm font-semibold tracking-tight text-zinc-950 truncate">
        Detonate
      </span>
    </a>
  );
}
