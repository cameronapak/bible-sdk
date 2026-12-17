// @vitest-environment jsdom
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { afterEach, expect, expectTypeOf, vi } from "vitest";
import { it } from "@effect/vitest";
import { definePassageInput, type PassageInputDetail } from "./passage-input";
import { Passage, PassageInput } from "./ui-effect";

// Form submission is checked in a real browser; jsdom has no form-associated internals.
HTMLElement.prototype.attachInternals = () => ({ labels: [], setFormValue() {}, setValidity() {} }) as unknown as ElementInternals;
definePassageInput();
afterEach(() => document.body.replaceChildren());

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

it.effect("updates the Effect UI passage from the input's decoded change detail", () => Effect.gen(function*() {
  const Message = UiSchema.TaggedEnum({ Selected: { passageId: Schema.String, label: Schema.String } });
  const Reader = Html.component({ name: "Reader", model: Schema.String, message: Message }).make({
    init: () => "JHN.3.16",
    update: { Selected: (_, { passageId }) => passageId },
    view: (h, passageId) => h.section(
      PassageInput(h).on("change", (detail) => {
        expectTypeOf(detail).toEqualTypeOf<Readonly<PassageInputDetail>>();
        return Message.Selected(detail);
      }),
      Passage(h).attr("passage-id", passageId),
    ),
  });

  yield* BrowserHost.mountEffect(Reader, {}, document.body);
  const passage = document.querySelector("bible-sdk-passage")!;
  expect(passage.getAttribute("passage-id")).toBe("JHN.3.16");
  const input = document.querySelector("bible-sdk-passage-input")!.shadowRoot!.querySelector("input")!;
  input.value = "Romans 8:28";
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  yield* Effect.promise(() => vi.waitFor(() => expect(passage.getAttribute("passage-id")).toBe("ROM.8.28")));
}));
