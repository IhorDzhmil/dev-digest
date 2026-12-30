import type { CSSProperties } from "react";

export const s = {
  page: { display: "flex", flexDirection: "column", gap: 16, padding: "24px 28px" } satisfies CSSProperties,
  header: { display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  headerText: { flex: 1, minWidth: 260 } satisfies CSSProperties,
  title: { margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  subtitle: { margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  counter: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  status: { margin: 0, fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
} as const;
