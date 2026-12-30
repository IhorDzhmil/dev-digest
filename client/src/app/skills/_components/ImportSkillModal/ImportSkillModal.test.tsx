import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { makeSkill, renderSkills, stubApi, writes } from "@/test/skills";
import { ImportSkillModal } from "./ImportSkillModal";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const choose = (name: string, text: string) =>
  fireEvent.change(screen.getByLabelText("Choose a file"), { target: { files: [new File([text], name)] } });

describe("ImportSkillModal", () => {
  it("AC-S12: shows an editable preview and saves only after the confirmation", async () => {
    const calls = stubApi(({ path }) =>
      path === "/skills/import/preview"
        ? { name: "flaky", description: "d", type: "custom", body: "text", ignored_files: ["run.sh"] }
        : makeSkill({ id: "new" }),
    );
    const onCreated = vi.fn();
    renderSkills(<ImportSkillModal onClose={vi.fn()} onCreated={onCreated} />);
    const submit = screen.getByRole("button", { name: "Import skill" });
    expect(submit).toBeDisabled();

    choose("flaky.md", "text");
    expect(await screen.findByDisplayValue("flaky")).toBeInTheDocument();
    expect(screen.getByText("run.sh")).toBeInTheDocument();
    expect(screen.getByText("This is somebody else's text")).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      { method: "POST", path: "/skills/import/preview", body: { filename: "flaky.md", content_base64: btoa("text") } },
    ]);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "flaky-tests" } });
    fireEvent.click(submit);
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(writes(calls)[1]).toEqual({
      method: "POST",
      path: "/skills",
      body: { name: "flaky-tests", description: "d", type: "custom", body: "text", source: "imported_file" },
    });
  });

  it("AC-S12: shows a file error in the window", async () => {
    stubApi(
      () => new Response(JSON.stringify({ error: { code: "validation_error", message: "The archive has no .md file" } }), { status: 422 }),
    );
    renderSkills(<ImportSkillModal onClose={vi.fn()} onCreated={vi.fn()} />);
    choose("x.zip", "zip");
    expect(await screen.findByRole("alert")).toHaveTextContent("The archive has no .md file");
    expect(screen.getByRole("button", { name: "Import skill" })).toBeDisabled();
  });
});
