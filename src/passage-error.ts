import type { ScriptureErrorCode } from "./data-types";

// Keep upstream messages, request URLs and credentials out of reader-facing errors.
export const passageError = {
  invalid_reference: "Check the book and verse numbers. Use one chapter at a time, like John 3:16-18.",
  unavailable: "This passage isn’t available in the selected translation. Check the reference or choose a different translation.",
  unsupported: "This provider can’t display passages here. Choose a provider that supports this device.",
  authentication: "The provider denied access. Ask the site owner to check the app’s credentials and permissions.",
  rate_limit: "The provider’s request limit was reached. Wait before trying again.",
  network: "Couldn’t reach the Bible provider. Check your connection and try again.",
  timeout: "The Bible provider took too long to respond. Try again in a moment.",
  invalid_response: "The provider returned unreadable data. Try again later or report this passage to the site owner.",
} satisfies Record<ScriptureErrorCode, string>;
