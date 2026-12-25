// @vitest-environment jsdom
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { afterEach, expect, expectTypeOf, vi } from "vitest";
import { it } from "@effect/vitest";
import { definePassageInput, type PassageInputDetail } from "./passage-input";
import { Audio, Passage, PassageInput } from "./ui-effect";

// Form submission is checked in a real browser; jsdom has no form-associated internals.
HTMLElement.prototype.attachInternals = () => ({ labels: [], setFormValue() {}, setValidity() {} }) as unknown as ElementInternals;
definePassageInput();
afterEach(() => document.body.replaceChildren());

it("leaves composing keys to the IME before committing a typed reference", () => {
  const field = document.createElement("bible-sdk-passage-input");
  document.body.append(field);
  const input = field.shadowRoot!.querySelector("input")!;
  input.value = "Romans 8";
  input.dispatchEvent(new Event("input"));
  for (const key of ["Enter", "ArrowDown", "Escape"]) {
    expect(input.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing: true, cancelable: true }))).toBe(true);
  }
  expect(field.value).toBe("");
  expect(input.getAttribute("aria-expanded")).toBe("true");
  expect(input.hasAttribute("aria-activedescendant")).toBe(false);
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(field.value).toBe("ROM.8");
});

it("discards the highlighted suggestion on form reset", () => {
  const field = document.createElement("bible-sdk-passage-input");
  field.setAttribute("value", "JHN.3");
  document.body.append(field);
  const input = field.shadowRoot!.querySelector("input")!;
  input.value = "Romans 8";
  input.dispatchEvent(new Event("input"));
  field.shadowRoot!.querySelector<HTMLElement>('[role="option"]')!.scrollIntoView = vi.fn();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  expect(input.hasAttribute("aria-activedescendant")).toBe(true);
  field.formResetCallback();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(field.value).toBe("JHN.3");
  expect(input.value).toBe("John 3");
});

it("keeps the keyboard selection and accessible focus in sync across a render", async () => {
  const field = document.createElement("bible-sdk-passage-input");
  document.body.append(field);
  const root = field.shadowRoot!;
  const input = root.querySelector("input")!;
  input.value = "Rom";
  input.dispatchEvent(new Event("input"));
  const option = root.querySelector<HTMLElement>('[role="option"]')!;
  option.scrollIntoView = vi.fn();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  const check = () => {
    expect(input.getAttribute("aria-activedescendant")).toBe(option.id);
    expect([...root.querySelectorAll('[aria-selected="true"]')]).toEqual([option]);
  };
  check();
  await new Promise(resolve => requestAnimationFrame(resolve));
  check();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(input.value).toBe("Romans ");
});

it.each(["bible-sdk-passage-input", "si-passage-input", "bible-sk-passage-input"] as const)("%s commits a typed passage with the existing change event", (tag) => {
  const field = document.createElement(tag);
  document.body.append(field);
  const input = field.shadowRoot!.querySelector("input")!;
  const changes: unknown[] = [];
  field.addEventListener("change", (event) => changes.push((event as CustomEvent).detail));
  input.value = "Romans 8:28";
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(field.value).toBe("ROM.8.28");
  expect(changes).toEqual([{ passageId: "ROM.8.28", label: "Romans 8:28" }]);
});

it("uses the selected edition's titles for browsing, typing and changing editions without changing IDs", () => {
  const field = document.createElement("bible-sdk-passage-input");
  document.body.append(field);
  const input = field.shadowRoot!.querySelector("input")!;
  const changes: unknown[] = [];
  field.addEventListener("change", event => changes.push((event as CustomEvent).detail));
  field.books = [{ id: "JHN", title: "Juan" }, { id: "1JN", title: "1 Juan" }];
  input.focus();
  expect([...field.shadowRoot!.querySelectorAll("bdi")].map(node => node.textContent)).toEqual(["Juan", "1\u00a0Juan"]);
  input.value = "1 Jua";
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(input.value).toBe("1 Juan ");
  expect(field.shadowRoot!.querySelectorAll('[role="option"]')).toHaveLength(5);
  input.value = "1 Juan 3:1-4";
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(changes).toEqual([{ passageId: "1JN.3.1-4", label: "1 Juan 3:1-4" }]);
  field.books = [{ id: "1JN", title: "ヨハネの第一の手紙" }];
  expect(input.value).toBe("ヨハネの第一の手紙 3:1-4");
  input.blur();
  expect(field.value).toBe("1JN.3.1-4");
  expect(changes).toHaveLength(1);
  field.books = undefined;
  expect(input.value).toBe("1 John 3:1-4");
});

it.each([true, false])("keeps overlapping titles distinct on blur and edits (shorter first: %s)", (shorterFirst) => {
  const field = document.createElement("bible-sdk-passage-input");
  const books = [{ id: "JHN", title: "Juan" }, { id: "1JN", title: "Juan 1" }];
  field.books = shorterFirst ? books : books.reverse();
  field.value = "1JN.3";
  const input = field.shadowRoot!.querySelector("input")!;
  const changed = vi.fn();
  field.addEventListener("change", changed);
  input.dispatchEvent(new Event("blur"));
  expect(field.value).toBe("1JN.3");
  expect(changed).not.toHaveBeenCalled();
  input.value = "Juan 1 4:2";
  input.dispatchEvent(new Event("blur"));
  expect(field.value).toBe("1JN.4.2");
  expect(changed).toHaveBeenCalledTimes(1);
});

it("matches unvocalized Arabic while preserving the publisher’s spelling and disambiguating duplicate titles", () => {
  const field = document.createElement("bible-sdk-passage-input");
  field.books = [{ id: "JHN", title: "إِنْجِيلُ يُوحَنَّا" }];
  field.value = "إنجيل يوحنا 3:16";
  const input = field.shadowRoot!.querySelector("input")!;
  expect(input.value).toBe("إِنْجِيلُ يُوحَنَّا 3:16");
  expect(field.value).toBe("JHN.3.16");
  field.books = [{ id: "1JN", title: "Juan" }, { id: "JHN", title: "Juan" }];
  expect(input.value).toBe("JHN 3:16");
  field.value = "1JN.1.2";
  expect(input.value).toBe("1JN 1:2");
});

it("updates open suggestions in place and falls back to English for unsupported locales", async () => {
  const field = document.createElement("bible-sdk-passage-input");
  document.body.append(field);
  const input = field.shadowRoot!.querySelector("input")!;
  input.focus();
  const badge = field.shadowRoot!.querySelector('[part="count"]')!;
  field.lang = "ja";
  await vi.waitFor(() => expect(badge.textContent).toBe("全50章"));
  field.lang = "ar";
  field.lang = "de-DE";
  await vi.waitFor(() => expect(badge.textContent).toBe("50 chapters"));
  expect(input.getAttribute("aria-expanded")).toBe("true");
});

it.effect("updates the Effect UI passage and audio from the input's decoded change detail", () => Effect.gen(function*() {
  const Message = UiSchema.TaggedEnum({ Selected: { passageId: Schema.String, label: Schema.String } });
  const Reader = Html.component({ name: "Reader", model: Schema.String, message: Message }).make({
    init: () => "JHN.3.16",
    update: { Selected: (_, { passageId }) => passageId },
    view: (h, passageId) => h.section(
      PassageInput(h).on("change", (detail) => {
        expectTypeOf(detail).toEqualTypeOf<Readonly<PassageInputDetail>>();
        return Message.Selected(detail);
      }),
      Audio(h).attr("passage-id", passageId).attr("layout", "inline"),
      Passage(h).attr("passage-id", passageId),
    ),
  });

  yield* BrowserHost.mountEffect(Reader, {}, document.body);
  const audio = document.querySelector("bible-sdk-audio")!;
  expect(audio.getAttribute("layout")).toBe("inline");
  expect(audio.getAttribute("passage-id")).toBe("JHN.3.16");
  const passage = document.querySelector("bible-sdk-passage")!;
  expect(passage.getAttribute("passage-id")).toBe("JHN.3.16");
  const input = document.querySelector("bible-sdk-passage-input")!.shadowRoot!.querySelector("input")!;
  input.value = "Romans 8:28";
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  yield* Effect.promise(() => vi.waitFor(() => expect(passage.getAttribute("passage-id")).toBe("ROM.8.28")));
  expect(audio.getAttribute("passage-id")).toBe("ROM.8.28");
}));
