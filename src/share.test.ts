// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import * as uqr from "uqr";
import { passageInputCommit } from "./dom-runtime";
import { definePassageInput } from "./passage-input";
import { BIBLE_SDK_SHARE_TAG, defineShare } from "./share";

vi.mock("uqr", { spy: true });
defineShare();
definePassageInput();
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(id = "ROM.8.28-30") {
  const share = document.createElement(BIBLE_SDK_SHARE_TAG);
  share.setAttribute("passage-id", id);
  document.body.append(share);
  const root = share.shadowRoot!;
  const trigger = root.querySelector("button")!;
  const action = (label: string) => [...root.querySelectorAll("button")].find(button => button.textContent === label)!;
  return { share, root, trigger, action };
}

it("shares only the reference and neutral URL and handles canceled native shares quietly", async () => {
  const share = vi.fn().mockRejectedValueOnce(new DOMException("Canceled", "AbortError"))
    .mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { languages: ["en"], share, clipboard: { writeText } });
  const { root, action } = mount();
  action("Share via…").click();
  await vi.waitFor(() => expect(share).toHaveBeenCalledWith({ title: "Romans 8:28-30", url: "https://route.bible/rom.8.28-30" }));
  // Let a later rejection render without interrupting the canceled share on the first element.
  const denied = mount();
  denied.action("Share via…").click();
  await vi.waitFor(() => expect(denied.root.querySelector('[role="status"]')!.textContent).toBe("Couldn’t share. Try another option."));
  expect(root.querySelector('[role="status"]')!.textContent).toBe("");
  action("Copy link").click();
  await vi.waitFor(() => expect(action("Link copied")).toBeDefined());
  action("Copy reference").click();
  await vi.waitFor(() => expect(action("Reference copied")).toBeDefined());
  expect(writeText.mock.calls).toEqual([["https://route.bible/rom.8.28-30"], ["Romans 8:28-30"]]);
});

it("follows late connections and clearing without sharing the fallback behind an empty field", () => {
  const validity = { customError: false };
  vi.spyOn(HTMLElement.prototype, "attachInternals").mockReturnValue({ labels: [], validity, setFormValue() {}, setValidity(flags: ValidityStateFlags) { validity.customError = !!flags.customError; } } as unknown as ElementInternals);
  const { share, trigger } = mount();
  share.setAttribute("passage-input-id", "field");
  const field = document.createElement("bible-sdk-passage-input");
  field.id = "field";
  field.value = "JHN.3.16";
  document.body.append(field);
  expect(trigger.getAttribute("aria-label")).toBe("Share John 3:16");
  field.value = "";
  expect(trigger.disabled).toBe(true);
  field.setAttribute("value", "ROM.8");
  expect(trigger.disabled).toBe(false);
  field.value = "wrong";
  expect(trigger.disabled).toBe(true);
  field.formResetCallback();
  expect(trigger.getAttribute("aria-label")).toBe("Share Romans 8");
  const input = field.shadowRoot!.querySelector("input")!;
  const change = vi.fn();
  field.addEventListener("change", change);
  input.focus();
  input.value = "wrong";
  input.dispatchEvent(new Event("input"));
  input.blur();
  expect(trigger.disabled).toBe(true);
  const commit = vi.fn();
  field.addEventListener(passageInputCommit, commit);
  input.focus();
  input.value = "Romans 8";
  input.dispatchEvent(new Event("input"));
  input.blur();
  expect(commit).toHaveBeenCalledTimes(1);
  expect(change).not.toHaveBeenCalled();
  expect(trigger.disabled).toBe(false);
  expect(trigger.getAttribute("aria-label")).toBe("Share Romans 8");
  field.remove();
  expect(trigger.getAttribute("aria-label")).toBe("Share Romans 8:28-30");
  share.setAttribute("passage-id", "JHN.3.16-JHN.4.2");
  expect(trigger.disabled).toBe(true);
});

it("keeps the QR code's accessible name and clears the error on retry", async () => {
  const { root, action } = mount("JHN.3.16");
  const code = root.querySelector('[role="img"]')!;
  const status = root.querySelector('[role="status"]')!;
  vi.mocked(uqr.renderSVG).mockImplementationOnce(() => { throw new Error("Render failed"); });
  action("QR code").click();
  await vi.waitFor(() => expect(status.textContent).not.toBe(""));
  action("QR code").click();
  await vi.waitFor(() => expect(code.querySelector(".qr-code")).not.toBeNull());
  expect(code.getAttribute("aria-label")).toContain("John 3:16");
  expect(status.textContent).toBe("");
});

it("discards a rendered or pending QR on passage changes and downloads only the new code", async () => {
  const { share, root, action } = mount();
  const qr = action("QR code");
  const download = action("Download SVG");
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  qr.click();
  await vi.waitFor(() => expect(download.disabled).toBe(false));
  share.setAttribute("passage-id", "JHN.3.16");
  expect(root.querySelector('[role="img"] svg')).toBeNull();
  expect(qr.getAttribute("aria-expanded")).toBe("false");
  expect(download.disabled).toBe(true);
  qr.click();
  share.setAttribute("passage-id", "PSA.23");
  qr.click();
  await vi.waitFor(() => expect(download.disabled).toBe(false));
  download.click();
  const link = click.mock.contexts[0] as HTMLAnchorElement;
  expect(link.download).toBe("psa.23-qr.svg");
  expect(decodeURIComponent(link.href.split(",")[1])).toBe(uqr.renderSVG("https://route.bible/psa.23", { ecc: "M", border: 4 }));
});

it("localizes the compact accessible name and allows action overrides", async () => {
  const { share, trigger, action } = mount("PSA.23");
  share.lang = "es";
  share.setAttribute("compact", "");
  share.messages = { "share.copyLink": "Copiar URL" };
  await vi.waitFor(() => expect(trigger.getAttribute("aria-label")).toBe("Compartir Psalms 23"));
  expect(action("Copiar URL")).toBeDefined();
  expect(action("Compartir mediante…").hidden).toBe(true);
});
