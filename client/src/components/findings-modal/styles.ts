import type { CSSProperties } from "react";

export const s = {
  list: { display: "flex", flexDirection: "column" } satisfies CSSProperties,
  row: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "10px 24px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  rowTop: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 } satisfies CSSProperties,
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: 600,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  meta: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 12,
    color: "var(--text-muted)",
    minWidth: 0,
  } satisfies CSSProperties,
  agent: { fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  description: {
    fontSize: 12.5,
    color: "var(--text-secondary)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  skeleton: { display: "flex", flexDirection: "column", gap: 10, padding: "16px 24px" } satisfies CSSProperties,
  error: { padding: "24px", fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
} as const;
