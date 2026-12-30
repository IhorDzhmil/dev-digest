import type { IconName } from "@devdigest/ui";

export const TABS = [
  { key: "config", icon: "Settings" },
  { key: "preview", icon: "Eye" },
  { key: "stats", icon: "BarChart" },
  { key: "versions", icon: "History" },
] as const satisfies readonly { key: string; icon: IconName }[];
