import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { loadMessages } from "@/i18n/request";
import { stubApi } from "@/test/conventions";
import ConventionsPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({ repoId: "gone" }),
}));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: null, repos: [], reposLoaded: true }),
  useRepoNotFound: (repoId: string) => repoId === "gone",
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Conventions page", () => {
  it("AC-C11: an unknown repo shows the repo-not-found state and loads nothing", () => {
    const calls = stubApi(() => ({ items: [], scanned_at: null }));
    render(
      <NextIntlClientProvider locale="en" messages={loadMessages("en")}>
        <QueryClientProvider client={new QueryClient()}>
          <ConventionsPage />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("No repo selected")).toBeInTheDocument();
    expect(calls).toEqual([]);
  });
});
