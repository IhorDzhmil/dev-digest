import type { CSSProperties } from "react";

export const s = {
  footer: { display: "flex", gap: 10, justifyContent: "flex-end" } satisfies CSSProperties,
  body: { padding: 24 } satisfies CSSProperties,
  banner: {
    marginBottom: 20,
    padding: "10px 12px",
    borderRadius: 8,
    background: "var(--accent-bg)",
    border: "1px solid var(--accent)",
    fontSize: 13,
    lineHeight: 1.5,
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  hint: { marginTop: 4, color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { margin: "0 0 16px", fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
} as const;
