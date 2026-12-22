"use client";

import React, { useEffect, useState } from "react";

type Run = { run_id: string; agent_name: string | null; status: string; duration_ms: number | null };

export default function AgentLoad({ prId }: { prId: string }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyBusy, setOnlyBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch("http://localhost:3001/pulls/" + prId + "/runs")
      .then((r) => r.json())
      .then((d) => {
        setRuns(d);
        setLoading(false);
      });
  }, [prId]);

  const groups: Record<string, Run[]> = {};
  for (const r of runs) {
    const key = r.agent_name || "Unknown agent";
    groups[key] = [...(groups[key] || []), r];
  }
  const rows = Object.entries(groups)
    .map(([name, rs]) => {
      const failed = rs.filter((r) => r.status === "failed").length;
      const timed = rs.filter((r) => r.duration_ms != null);
      const avg = timed.length ? timed.reduce((a, r) => a + (r.duration_ms || 0), 0) / timed.length : 0;
      const rate = failed / rs.length;
      const level = rate > 0.5 ? "bad" : rs.length >= 3 ? "busy" : "ok";
      return { name, count: rs.length, avg, rate, level };
    })
    .filter((r) => !onlyBusy || r.count >= 3)
    .sort((a, b) => b.rate - a.rate || b.count - a.count);

  if (loading) return <div>Loading...</div>;
  return (
    <div style={{ padding: 16, border: "1px solid var(--border)" }}>
      <label>
        <input type="checkbox" checked={onlyBusy} onChange={(e) => setOnlyBusy(e.target.checked)} /> Only busy agents
      </label>
      {rows.map((r) => (
        <div key={r.name} style={{ display: "flex", gap: 12 }}>
          <b>{r.name}</b>
          <span>{r.count} runs</span>
          <span>{(r.avg / 1000).toFixed(1)}s avg</span>
          <span style={{ color: r.level === "bad" ? "#e5484d" : r.level === "busy" ? "#f5a623" : "#30a46c" }}>
            {r.level === "bad" ? "Failing" : r.level === "busy" ? "Busy" : "Healthy"}
          </span>
        </div>
      ))}
    </div>
  );
}
