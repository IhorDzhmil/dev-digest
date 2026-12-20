import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 760 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  filter: { marginLeft: "auto", width: 220 } satisfies CSSProperties,
  hint: { margin: "12px 0 16px", fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  row: (linked: boolean, dropTarget: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 14px",
    marginBottom: 8,
    borderRadius: 7,
    border: "1px solid " + (dropTarget ? "var(--accent)" : "var(--border)"),
    background: linked ? "var(--bg-hover)" : "var(--bg-elevated)",
  }),
  handle: (active: boolean): CSSProperties => ({
    display: "inline-flex",
    padding: 2,
    border: "none",
    background: "none",
    color: "var(--text-muted)",
    cursor: active ? "grab" : "default",
    opacity: active ? 1 : 0.3,
  }),
  name: (linked: boolean): CSSProperties => ({
    flex: 1,
    fontSize: 14,
    color: linked ? "var(--text-primary)" : "var(--text-secondary)",
  }),
  note: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
