import { Schema } from "effect";
import { Html } from "effect/ui/html";

/** Experimental Effect UI binding. Register with defineScriptureAudio() or defineScripturePassage(). */
export const Audio = Html.customElement({ tag: "bible-sdk-audio" });

/** Experimental Effect UI binding. Register with defineScripturePassage() in the browser. */
export const Passage = Html.customElement({ tag: "bible-sdk-passage" });

/** Experimental Effect UI binding. Register with definePassageInput() in the browser. */
export const PassageInput = Html.customElement({
  tag: "bible-sdk-passage-input",
  events: {
    change: Schema.Struct({ passageId: Schema.String, label: Schema.String }),
  },
});
