import type { CSSProperties } from "react";
import type { DiffLine } from "./helpers";

const DIFF_COLORS: Record<DiffLine["kind"], CSSProperties> = {
  same: { color: "var(--text-secondary)" },
  added: { color: "var(--ok)", background: "var(--ok-bg)" },
  removed: { color: "var(--crit)", background: "var(--crit-bg)" },
};

export const s = {
  wrap: { maxWidth: 860 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  subtitle: { margin: "4px 0 16px", fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  item: {
    marginBottom: 10,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  row: { display: "flex", alignItems: "center", gap: 12, padding: "12px 14px" } satisfies CSSProperties,
  text: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  caption: { fontSize: 14 } satisfies CSSProperties,
  date: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  diff: { borderTop: "1px solid var(--border)", padding: 14 } satisfies CSSProperties,
  diffTitle: { fontSize: 12, color: "var(--text-muted)", marginBottom: 8 } satisfies CSSProperties,
  diffBody: { maxHeight: 400, overflow: "auto", margin: 0, fontSize: 12.5, lineHeight: 1.6 } satisfies CSSProperties,
  line: (kind: DiffLine["kind"]): CSSProperties => ({ whiteSpace: "pre-wrap", ...DIFF_COLORS[kind] }),
} as const;
