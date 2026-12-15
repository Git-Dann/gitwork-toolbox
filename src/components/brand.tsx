/** The Gitwork marks, matching the studio's report covers. */

/**
 * Optical metrics per letter. A "T" carries far less mass than a "G", so at the
 * same point size it reads undersized in the circle; it needs to sit larger to
 * hold equivalent weight. The accent dot also moves outward, because the empty
 * lower-right of a "T" lets it read as the brand's full stop rather than as a
 * stray mark tucked into a counter.
 */
const GLYPH = {
  G: { size: 0.58, rise: -0.02, dot: 0.13, right: 0.14, bottom: 0.22 },
  T: { size: 0.64, rise: 0, dot: 0.13, right: 0.13, bottom: 0.19 },
} as const;

export function Roundel({
  size = 28,
  letter = "T",
}: {
  size?: number;
  letter?: keyof typeof GLYPH;
}) {
  const m = GLYPH[letter];
  return (
    <span
      aria-hidden
      className="relative grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, background: "var(--text)" }}
    >
      <span
        className="font-display leading-none"
        style={{ color: "var(--bg)", fontSize: size * m.size, marginTop: size * m.rise }}
      >
        {letter}
      </span>
      <span
        className="absolute rounded-full"
        style={{
          width: Math.max(3, size * m.dot),
          height: Math.max(3, size * m.dot),
          right: size * m.right,
          bottom: size * m.bottom,
          background: "var(--accent)",
        }}
      />
    </span>
  );
}

export function Wordmark({ subtitle = "by Gitwork" }: { subtitle?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <Roundel size={26} letter="T" />
      <span className="flex flex-col leading-none">
        <span className="display text-[1.05rem]">
          Toolbox<span className="text-accent">.</span>
        </span>
        <span className="label mt-0.5 text-mute">{subtitle}</span>
      </span>
    </span>
  );
}

/** Headline with the brand's violet full stop, and optional violet italic run. */
export function Headline({
  children,
  emphasis,
  tail = ".",
  className = "",
}: {
  children: React.ReactNode;
  emphasis?: string;
  tail?: string;
  className?: string;
}) {
  return (
    <h1 className={`display ${className}`}>
      {children}
      {emphasis ? <em className="text-accent italic">{emphasis}</em> : null}
      <span className="text-accent">{tail}</span>
    </h1>
  );
}
