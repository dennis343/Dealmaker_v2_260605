export function Logo({ variant = "dark" }: { variant?: "dark" | "light" }) {
  const fg = variant === "dark" ? "text-primary" : "text-sidebar-foreground";
  const accent = variant === "dark" ? "text-[color:var(--kanzlei-red)]" : "text-[color:var(--kanzlei-gold)]";
  return (
    <div className="flex flex-col leading-tight">
      <span className={`font-serif text-lg font-semibold ${fg}`}>
        Anwalt <span className={accent}>&amp;</span> Partner
      </span>
      <span className="text-[10px] uppercase tracking-[0.18em] opacity-70">Lead &amp; Case Control</span>
    </div>
  );
}
