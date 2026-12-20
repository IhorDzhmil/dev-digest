import type { CSSProperties } from "react";

export const s = {
  footer: { display: "flex", gap: 10, justifyContent: "flex-end" } satisfies CSSProperties,
  body: { padding: 24 } satisfies CSSProperties,
  picker: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px dashed var(--border-strong)",
    fontSize: 13,
    cursor: "pointer",
  } satisfies CSSProperties,
  file: { display: "flex", alignItems: "center", gap: 12, marginBottom: 20, fontSize: 13 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, marginBottom: 16 } satisfies CSSProperties,
  warning: {
    padding: 12,
    marginBottom: 20,
    borderRadius: 7,
    border: "1px solid var(--warn)",
    background: "var(--warn-bg)",
    fontSize: 13,
    lineHeight: 1.5,
  } satisfies CSSProperties,
  ignored: { marginBottom: 20, fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  ignoredList: { maxHeight: 120, overflow: "auto", margin: "6px 0 0", paddingLeft: 20 } satisfies CSSProperties,
} as const;
