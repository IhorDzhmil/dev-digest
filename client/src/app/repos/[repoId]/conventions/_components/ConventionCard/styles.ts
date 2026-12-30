import type { CSSProperties } from "react";

export const s = {
  card: (accepted: boolean) =>
    ({
      display: "flex",
      flexDirection: "column",
      gap: 12,
      padding: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderStyle: "solid",
      // Only the colour changes: border-color, not the `border` shorthand, so React does not warn.
      borderColor: accepted ? "var(--ok)" : "var(--border)",
      background: "var(--bg-elevated)",
    }) satisfies CSSProperties,
  head: { display: "flex", alignItems: "flex-start", gap: 16 } satisfies CSSProperties,
  main: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  rule: { fontSize: 14, fontWeight: 700, color: "var(--text-primary)", lineHeight: 1.4 } satisfies CSSProperties,
  actions: { display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 } satisfies CSSProperties,
  evidence: { display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  link: { fontSize: 12.5, color: "var(--accent)", wordBreak: "break-all" } satisfies CSSProperties,
  snippet: {
    margin: 0,
    padding: "10px 12px",
    borderRadius: 6,
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
    fontSize: 12,
    lineHeight: 1.5,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  confidence: { display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  confidenceBar: { flex: 1, maxWidth: 220 } satisfies CSSProperties,
} as const;
