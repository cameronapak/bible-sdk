import type { ScriptureErrorCode } from "./data-types";

// Keep upstream messages, request URLs and credentials out of reader-facing errors.
export const passageError = {
  invalid_reference: "We couldn’t find that reference. Check the book, chapter and verse numbers.",
  unavailable: "This passage isn’t available in the selected translation. Check the reference or choose a different translation.",
  unsupported: "We can’t show this passage here. Try a shorter passage or another translation.",
  authentication: "The provider denied access. Ask the site owner to check the app’s credentials and permissions.",
  rate_limit: "The provider’s request limit was reached. Wait before trying again.",
  network: "Couldn’t reach the Bible provider. Check your connection and try again.",
  timeout: "The Bible provider took too long to respond. Try again in a moment.",
  invalid_response: "We couldn’t verify the full passage. Try again later or choose another translation.",
} satisfies Record<ScriptureErrorCode, string>;
