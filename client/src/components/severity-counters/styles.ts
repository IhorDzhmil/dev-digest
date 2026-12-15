import type { CSSProperties } from "react";

export const s = {
  group: { display: "inline-flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  compactItem: {
    display: "inline-flex",
    alignItems: "center",
    gap: 3,
    fontSize: 12,
    fontWeight: 600,
  } satisfies CSSProperties,
  blockButton: {
    display: "inline-flex",
    alignItems: "center",
    padding: 0,
    border: "none",
    background: "transparent",
    font: "inherit",
    cursor: "pointer",
  } satisfies CSSProperties,
  button: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    backgroundColor: "transparent",
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
  } satisfies CSSProperties,
} as const;
