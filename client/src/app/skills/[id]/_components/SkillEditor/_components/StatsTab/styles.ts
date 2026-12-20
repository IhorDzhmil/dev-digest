import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 560, display: "flex", flexDirection: "column", gap: 20 } satisfies CSSProperties,
  h2: { fontSize: 14, fontWeight: 600, marginBottom: 10 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    marginBottom: 8,
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    fontSize: 14,
    color: "var(--text-primary)",
    textDecoration: "none",
  } satisfies CSSProperties,
  open: { marginLeft: "auto", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  none: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
