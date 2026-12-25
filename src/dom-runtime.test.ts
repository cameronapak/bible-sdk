// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { followPopover, waitForEvent } from "./dom-runtime";

it.each(["load", "error", "cancel"])("removes both stylesheet listeners on %s", async outcome => {
  const target = new EventTarget();
  const added = vi.spyOn(target, "addEventListener");
  const removed = vi.spyOn(target, "removeEventListener");
  const finished = vi.fn();
  const cancel = Effect.runCallback(waitForEvent(target, ["load", "error"]), { onExit: finished });
  expect(added).toHaveBeenCalledTimes(2);
  if (outcome === "cancel") cancel();
  else target.dispatchEvent(new Event(outcome));
  await vi.waitFor(() => expect(finished).toHaveBeenCalledOnce());
  expect(removed.mock.calls).toEqual(added.mock.calls);
});

it("follows scroll in each enclosing shadow root and stops even when closed before paint", async () => {
  const outer = document.createElement("div");
  const inner = document.createElement("div");
  const host = document.createElement("div");
  outer.attachShadow({ mode: "open" }).append(inner);
  inner.attachShadow({ mode: "open" }).append(host);
  const measure = vi.fn();
  const follow = followPopover(host, measure);
  host.dispatchEvent(new Event("scroll"));
  inner.dispatchEvent(new Event("scroll"));
  expect(measure).toHaveBeenCalledTimes(2);
  follow.abort();
  inner.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  await new Promise(requestAnimationFrame);
  expect(measure).toHaveBeenCalledTimes(2);
});
