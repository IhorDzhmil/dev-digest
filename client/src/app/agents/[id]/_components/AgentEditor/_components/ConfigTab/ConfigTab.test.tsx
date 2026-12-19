import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import messages from "../../../../../../../../messages/en/agents.json";
import { AgentEditor } from "../..";

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

let patches: Record<string, unknown>[] = [];

beforeEach(() => {
  patches = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PUT") return new Response("[]");
      const patch = JSON.parse(String(init.body));
      patches.push(patch);
      return new Response(JSON.stringify({ ...AGENT, ...patch, version: 2 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderEditor(initial: Agent) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (agent: Agent) => (
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AgentEditor agent={agent} tab="config" onTab={() => {}} />
        </ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const { rerender } = render(ui(initial));
  return (agent: Agent) => rerender(ui(agent));
}

const enabledToggle = () => screen.getAllByRole("switch")[0]!;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save agent" }));

describe("ConfigTab", () => {
  it("does not overwrite an enabled flag that was changed outside the form", async () => {
    const update = renderEditor(AGENT);

    update({ ...AGENT, enabled: false, version: 2 });
    expect(enabledToggle()).toHaveAttribute("aria-checked", "false");

    save();
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).not.toHaveProperty("enabled");
  });

  it("saves the enabled flag when it was changed in the form", async () => {
    renderEditor(AGENT);

    fireEvent.click(enabledToggle());
    save();

    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ enabled: false });
  });

  it("starts from the new agent's values when another agent is opened", () => {
    const update = renderEditor(AGENT);
    fireEvent.change(screen.getByDisplayValue("Security Reviewer"), { target: { value: "Draft" } });

    update({ ...AGENT, id: "ag2", name: "Perf Reviewer" });

    expect(screen.getByDisplayValue("Perf Reviewer")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Draft")).not.toBeInTheDocument();
  });
});
