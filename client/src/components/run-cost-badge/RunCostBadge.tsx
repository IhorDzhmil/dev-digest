/* RunCostBadge — the USD cost of one agent run (cross-page: PR list, PR
   timeline). "compact" shows the price only; "full" prefixes the token total
   ("9,119 tok · $0.0013"). Unknown cost renders a muted "—", never "$0.00". */
import React from "react";
import { formatTokenTotal, formatUsd } from "./helpers";

const base: React.CSSProperties = {
  fontSize: 11.5,
  color: "var(--text-muted)",
  whiteSpace: "nowrap",
};

const unknown: React.CSSProperties = { ...base, opacity: 0.6 };

export function RunCostBadge({
  cost,
  variant = "compact",
  tokensIn,
  tokensOut,
}: {
  cost: number | null | undefined;
  variant?: "compact" | "full";
  tokensIn?: number | null;
  tokensOut?: number | null;
}) {
  const price = formatUsd(cost);
  const tokens = variant === "full" ? formatTokenTotal(tokensIn, tokensOut) : null;
  const text = tokens ? `${tokens} · ${price}` : price;
  return (
    <span className="mono" style={cost == null && !tokens ? unknown : base}>
      {text}
    </span>
  );
}
