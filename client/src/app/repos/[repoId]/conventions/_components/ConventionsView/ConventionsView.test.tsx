import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ConventionCandidate } from "@devdigest/shared";
import type { AbstractIntlMessages } from "next-intl";
import conventionsMessages from "../../../../../../../messages/en/conventions.json";
import { makeCandidate, makeRepo, markMessages, renderConventions, stubApi, writes } from "@/test/conventions";
import { ConventionsView } from "./ConventionsView";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useParams: () => ({ repoId: "r1" }),
}));

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

const A = makeCandidate({ id: "a", rule: "Rule A", confidence: 0.9 });
const B = makeCandidate({ id: "b", rule: "Rule B", confidence: 0.6, evidence_path: "src/b.ts" });

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const apiError = (status: number, message: string) => json(status, { error: { code: "x", message } });

/** A fake server that keeps the candidate list in memory. */
function fakeServer(initial: ConventionCandidate[] | null, opts: { scan?: () => unknown } = {}) {
  let items = initial ?? [];
  let scanned = initial !== null;
  const calls = stubApi(async ({ method, path, body }) => {
    if (method === "GET" && path === "/repos/r1/conventions") {
      return { items, scanned_at: scanned ? "2026-12-21T10:00:00.000Z" : null };
    }
    if (method === "POST" && path === "/repos/r1/conventions/scan") {
      const result = await (opts.scan ?? (() => ({ items: [A, B], sample_files: 2, dropped: 0 })))();
      if (result instanceof Response) return result;
      items = (result as { items: ConventionCandidate[] }).items;
      scanned = true;
      return result;
    }
    const patch = path.match(/^\/conventions\/(\w+)$/);
    if (patch && method === "PATCH") {
      items = items.map((c) => (c.id === patch[1] ? { ...c, accepted: (body as { accepted: boolean }).accepted } : c));
      return items.find((c) => c.id === patch[1]);
    }
    if (patch && method === "DELETE") {
      items = items.filter((c) => c.id !== patch[1]);
      return { ok: true };
    }
    if (method === "POST" && path === "/repos/r1/conventions/skill") {
      return json(201, { id: "sk1", name: "api-conventions" });
    }
    return json(404, { error: { code: "not_found", message: "no route" } });
  });
  return calls;
}

const view = (conventions?: AbstractIntlMessages) =>
  renderConventions(<ConventionsView repoId="r1" repo={makeRepo()} />, conventions ? { conventions } : {});

describe("ConventionsView", () => {
  it("AC-C11: before the first scan shows the empty state with Run extraction", async () => {
    fakeServer(null);
    view();
    expect(await screen.findByText("No conventions extracted yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Run extraction" }).length).toBeGreaterThan(0);
  });

  it("AC-C1: Run extraction shows Scanning…, disables every button, then shows the conventions", async () => {
    let finish!: (value: unknown) => void;
    fakeServer(null, { scan: () => new Promise((resolve) => (finish = resolve)) });
    view();
    fireEvent.click((await screen.findAllByRole("button", { name: "Run extraction" }))[0]!);

    expect(await screen.findByText("Scanning…")).toBeInTheDocument();
    for (const button of screen.queryAllByRole("button")) expect(button).toBeDisabled();

    finish({ items: [A, B], sample_files: 2, dropped: 0 });
    expect(await screen.findByText("Rule A")).toBeInTheDocument();
    expect(screen.getByText("Rule B")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Scanning…")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Re-scan" })).toBeEnabled();
  });

  it("AC-C1: Re-scan also disables the buttons while it runs", async () => {
    let finish!: (value: unknown) => void;
    fakeServer([A], { scan: () => new Promise((resolve) => (finish = resolve)) });
    view();
    fireEvent.click(await screen.findByRole("button", { name: "Re-scan" }));
    expect(await screen.findByText("Scanning…")).toBeInTheDocument();
    for (const button of screen.queryAllByRole("button")) expect(button).toBeDisabled();
    finish({ items: [A, B], sample_files: 2, dropped: 0 });
    expect(await screen.findByText("Rule B")).toBeInTheDocument();
  });

  it("AC-C11: a failed scan shows Extraction failed and the server message, and keeps the list", async () => {
    fakeServer([A], { scan: () => apiError(409, "Repo is not indexed yet") });
    view();
    fireEvent.click(await screen.findByRole("button", { name: "Re-scan" }));
    expect(await screen.findByText("Extraction failed")).toBeInTheDocument();
    expect(screen.getByText(/Repo is not indexed yet/)).toBeInTheDocument();
    expect(screen.getByText("Rule A")).toBeInTheDocument();
  });

  it("AC-C11: a failed load shows the load error", async () => {
    stubApi(() => apiError(500, "boom"));
    view();
    expect(await screen.findByText("Could not load conventions.")).toBeInTheDocument();
  });

  it("AC-C2: accept and reject update the cards and the N of M counter", async () => {
    const calls = fakeServer([A, B]);
    view();
    expect(await screen.findByText("0 of 2 accepted")).toBeInTheDocument();

    const cardA = screen.getByText("Rule A").closest("article")!;
    fireEvent.click(within(cardA).getByRole("button", { name: "Accept" }));
    expect(await screen.findByText("1 of 2 accepted")).toBeInTheDocument();
    expect(within(screen.getByText("Rule A").closest("article")!).getByText("Accepted")).toBeInTheDocument();
    expect(screen.getAllByRole("article").map((card) => within(card).getByText(/^Rule /).textContent)).toEqual(["Rule A", "Rule B"]);

    fireEvent.click(within(screen.getByText("Rule A").closest("article")!).getByRole("button", { name: "Accept" }));
    expect(await screen.findByText("0 of 2 accepted")).toBeInTheDocument();

    fireEvent.click(within(screen.getByText("Rule B").closest("article")!).getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(screen.queryByText("Rule B")).not.toBeInTheDocument());
    expect(await screen.findByText("0 of 1 accepted")).toBeInTheDocument();

    expect(writes(calls)).toEqual([
      { method: "PATCH", path: "/conventions/a", body: { accepted: true } },
      { method: "PATCH", path: "/conventions/a", body: { accepted: false } },
      { method: "DELETE", path: "/conventions/b", body: undefined },
    ]);
  });

  it("AC-C3: Create skill needs an accepted candidate and sends only the accepted ids", async () => {
    const calls = fakeServer([{ ...A, accepted: false }, { ...B, accepted: true }, makeCandidate({ id: "c", rule: "Rule C", accepted: true, confidence: 0.3 })]);
    view();
    const create = await screen.findByRole("button", { name: "Create skill" });
    expect(create).toBeEnabled();
    fireEvent.click(create);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create skill" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk1?tab=config"));
    const sent = writes(calls).find((call) => call.path === "/repos/r1/conventions/skill")!;
    expect((sent.body as { convention_ids: string[] }).convention_ids).toEqual(["b", "c"]);
  });

  it("AC-C3: Create skill is disabled while nothing is accepted", async () => {
    fakeServer([A, B]);
    view();
    expect(await screen.findByRole("button", { name: "Create skill" })).toBeDisabled();
  });

  it("AC-C10: page, card and window texts come from conventions.json", async () => {
    fakeServer([{ ...A, accepted: true }, B]);
    view(markMessages(conventionsMessages, "⟦"));
    const heading = await screen.findByRole("heading", { name: /acme\/api/ });
    expect(heading.textContent).toContain("⟦");
    await screen.findByText("Rule A");
    const marked = (el: HTMLElement) => expect(el.textContent, el.outerHTML.slice(0, 120)).toContain("⟦");
    for (const button of screen.getAllByRole("button")) marked(button);
    marked(screen.getByText(/1 of 2/));
    for (const text of screen.getAllByText(/confidence/i)) marked(text);

    const create = screen.getAllByRole("button").find((b) => b.textContent?.includes("Create skill"))!;
    fireEvent.click(create);
    const dialog = await screen.findByRole("dialog");
    for (const button of within(dialog).getAllByRole("button")) {
      if (button.getAttribute("aria-label") !== "Close") marked(button);
    }
    for (const label of dialog.querySelectorAll("label")) marked(label as HTMLElement);
    marked(within(dialog).getByText(/Merged from/));
  });
});
