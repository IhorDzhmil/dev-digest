import type { CSSProperties } from "react";

export const s = {
  header: { display: "flex", alignItems: "center", gap: 12, padding: "16px 28px 0" } satisfies CSSProperties,
  icon: { color: "var(--accent)" } satisfies CSSProperties,
  title: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  tabs: { marginTop: 14 } satisfies CSSProperties,
  body: { flex: 1, minHeight: 0, overflow: "auto", padding: 28 } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  subtitle: { margin: "4px 0 16px", fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  preview: {
    maxWidth: 860,
    padding: 24,
    borderRadius: 9,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
} as const;
