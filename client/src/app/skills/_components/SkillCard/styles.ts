import type { CSSProperties } from "react";

const ellipsis: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

export const s = {
  card: (active: boolean, enabled: boolean): CSSProperties => ({
    padding: 14,
    borderRadius: 8,
    cursor: "pointer",
    border: "1px solid " + (active ? "var(--accent)" : "var(--border)"),
    background: active ? "var(--accent-bg)" : "var(--bg-elevated)",
    opacity: enabled ? 1 : 0.6,
    marginBottom: 10,
  }),
  row: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  name: { ...ellipsis, flex: 1, fontSize: 14, fontWeight: 600 } as CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 4 } satisfies CSSProperties,
  description: { ...ellipsis, margin: "8px 0", fontSize: 13, color: "var(--text-muted)" } as CSSProperties,
  meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 } satisfies CSSProperties,
  origin: { marginTop: 8, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
