import type { CSSProperties } from "react";

/** The textarea lies exactly on top of the coloured text, so both need the same font metrics. */
const text: CSSProperties = {
  gridArea: "1 / 1",
  margin: 0,
  padding: "12px 16px 12px 56px",
  border: "none",
  fontSize: 13,
  lineHeight: "20px",
  letterSpacing: 0,
  tabSize: 2,
  whiteSpace: "pre-wrap",
  overflowWrap: "break-word",
};

export const s = {
  wrap: {
    border: "1px solid var(--border-strong)",
    borderRadius: 7,
    background: "var(--bg-elevated)",
    overflow: "hidden",
  } satisfies CSSProperties,
  head: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  tokens: { marginLeft: "auto", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  scroll: { height: 360, overflowY: "auto" } satisfies CSSProperties,
  stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minHeight: "100%" } satisfies CSSProperties,
  highlight: { ...text, color: "var(--text-primary)", pointerEvents: "none" } as CSSProperties,
  // minHeight keeps an empty line as tall as in the textarea
  line: { position: "relative", minHeight: 20 } satisfies CSSProperties,
  headingLine: { position: "relative", minHeight: 20, color: "var(--accent)" } satisfies CSSProperties,
  number: {
    position: "absolute",
    left: -56,
    width: 40,
    textAlign: "right",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  input: {
    ...text,
    width: "100%",
    height: "100%",
    resize: "none",
    overflow: "hidden",
    outline: "none",
    background: "transparent",
    color: "transparent",
    caretColor: "var(--text-primary)",
  } as CSSProperties,
} as const;
