import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { makeSkill, renderSkills, stubApi } from "@/test/skills";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useParams: () => ({ id: "s1" }) }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));

import { SkillsLayout, useReportUnsaved } from ".";

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Editor({ unsaved }: { unsaved: boolean }) {
  useReportUnsaved(unsaved);
  return null;
}

describe("SkillsLayout", () => {
  it("AC-S8: asks before leaving unsaved changes", async () => {
    stubApi(() => [makeSkill(), makeSkill({ id: "s2", name: "other" })]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { rerender } = renderSkills(<SkillsLayout><Editor unsaved /></SkillsLayout>);
    fireEvent.click(await screen.findByText("other"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();

    rerender(<SkillsLayout><Editor unsaved={false} /></SkillsLayout>);
    fireEvent.click(screen.getByText("other"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/skills/s2?tab=config");
  });
});
