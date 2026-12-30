import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { makeRepo, renderConventions, stubApi, writes } from "@/test/conventions";
import { CreateSkillFromConventionsModal } from "./CreateSkillFromConventionsModal";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

const created = { id: "sk1", name: "api-conventions" };

const open = (onClose = vi.fn()) => {
  const ui = renderConventions(
    <CreateSkillFromConventionsModal repoId="r1" repo={makeRepo()} conventionIds={["a", "c"]} onClose={onClose} />,
  );
  return { onClose, ...ui };
};

describe("CreateSkillFromConventionsModal", () => {
  it("AC-C8: has name and description with defaults, and no type, enabled or body field", () => {
    stubApi(() => created);
    open();
    expect(screen.getByRole("dialog")).toHaveTextContent("Create skill from conventions");
    expect(screen.getByText(/Merged from 2 accepted conventions in acme\/api\./)).toBeInTheDocument();
    expect(screen.getByLabelText(/Name/)).toHaveValue("api-conventions");
    expect(screen.getByLabelText(/Description/)).toHaveValue("2 house conventions extracted from api");
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("AC-C8: sends the edited name and description with the ids", async () => {
    const calls = stubApi(() => created);
    open();
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "house-rules" } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: "Our rules" } });
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(writes(calls)).toEqual([
      {
        method: "POST",
        path: "/repos/r1/conventions/skill",
        body: { name: "house-rules", description: "Our rules", convention_ids: ["a", "c"] },
      },
    ]);
  });

  it("AC-C8: Create skill is disabled while the name is blank or the request runs", async () => {
    let finish!: (value: unknown) => void;
    stubApi(() => new Promise((resolve) => (finish = resolve)));
    open();
    const submit = screen.getByRole("button", { name: "Create skill" });
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "   " } });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "x" } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled());
    finish(created);
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it("AC-C13: the window cannot be closed while the skill is being created", async () => {
    let finish!: (value: unknown) => void;
    stubApi(() => new Promise((resolve) => (finish = resolve)));
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    const cancel = await screen.findByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toBeDisabled());
    fireEvent.click(cancel);
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    finish(created);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk1?tab=config"));
    expect(onClose).toHaveBeenCalled();
  });

  it("AC-C8: a server error is shown in the window and the window stays open", async () => {
    stubApi(() => new Response(JSON.stringify({ error: { code: "validation_error", message: "Candidate is not accepted" } }), { status: 422 }));
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(await screen.findByText(/Candidate is not accepted/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("AC-C13: after saving the window closes and the new skill opens on its Config tab", async () => {
    stubApi(() => created);
    const { onClose, qc } = open();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk1?tab=config"));
    expect(onClose).toHaveBeenCalled();
    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
    expect(keys).toContain(JSON.stringify(["skills"]));
    expect(keys).toContain(JSON.stringify(["conventions", "r1"]));
  });

  it("AC-C8: Cancel closes without a request", () => {
    const calls = stubApi(() => created);
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(writes(calls)).toEqual([]);
  });
});
