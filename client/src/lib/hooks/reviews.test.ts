import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { notify } from "../toast";
import { useRunEvents } from "./reviews";

class FakeEventSource {
  static all: FakeEventSource[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  listeners: Record<string, (ev: MessageEvent) => void> = {};
  close = vi.fn();
  constructor(public url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(kind: string, fn: (ev: MessageEvent) => void) {
    this.listeners[kind] = fn;
  }
  emit(kind: string, msg: string) {
    this.listeners[kind]!(new MessageEvent(kind, { data: JSON.stringify({ t: "0", kind, msg }) }));
  }
}

beforeEach(() => {
  FakeEventSource.all = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useRunEvents", () => {
  it("collects events of every run and stops only when all streams are closed", () => {
    const toast = vi.spyOn(notify, "error");
    const { result } = renderHook(() => useRunEvents(["a", "b"]));
    const [a, b] = FakeEventSource.all as [FakeEventSource, FakeEventSource];
    expect(a.url).toMatch(/\/runs\/a\/events$/);
    expect(result.current.running).toBe(true);

    act(() => {
      a.emit("info", "started");
      b.emit("error", "model failed");
      a.onmessage!(new MessageEvent("message", { data: "keepalive" }));
    });
    expect(result.current.events.map((e) => e.msg)).toEqual(["started", "model failed"]);
    expect(toast.mock.calls).toEqual([["model failed"]]);

    act(() => a.onerror!());
    expect(result.current.running).toBe(true);
    act(() => b.onerror!());
    expect(result.current.running).toBe(false);
  });

  it("closes old streams when the runs change and on unmount", () => {
    const { rerender, unmount } = renderHook(({ ids }) => useRunEvents(ids), { initialProps: { ids: ["a"] } });
    rerender({ ids: ["b"] });
    const [a, b] = FakeEventSource.all as [FakeEventSource, FakeEventSource];
    expect(a.close).toHaveBeenCalled();
    expect(b.close).not.toHaveBeenCalled();

    unmount();
    expect(b.close).toHaveBeenCalled();
  });
});
