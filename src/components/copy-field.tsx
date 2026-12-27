"use client";

import { useEffect, useState } from "react";

/**
 * A line of text with a copy button. The whole point of the connect page is getting a
 * URL or a block of config into somebody's clipboard, so the copy is the control and the
 * text is just the label.
 */
export function CopyField({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  // Reset without leaking a timer if the component unmounts mid-countdown.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard access is refused in some browsers and in any non-secure context.
      // The text is on screen and selectable, so there is nothing to recover — just
      // don't claim a copy that never happened.
      setCopied(false);
    }
  };

  return (
    <div>
      {label ? <p className="label mb-2 text-mute">{label}</p> : null}
      <div className="surface flex items-start gap-3 p-3">
        <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-soft">
          {value}
        </code>
        <button
          type="button"
          onClick={copy}
          className="label shrink-0 rounded-full px-3 py-1.5 transition-opacity hover:opacity-85"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          aria-live="polite"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
