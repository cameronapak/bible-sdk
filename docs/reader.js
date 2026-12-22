for (const form of document.querySelectorAll("form[data-reader]")) {
  const { edition, reading } = form.elements;
  const status = form.querySelector("output");
  const passage = document.createElement("bible-sdk-passage");

  function sync() {
    status.value = "";
    if (!edition.value || !reading.value) {
      passage.remove();
      return;
    }
    passage.setAttribute("bible-version-id", edition.value);
    passage.setAttribute("passage-id", reading.value);
    if (!passage.isConnected) form.append(passage);
  }

  passage.addEventListener("scripture-load", ({ detail }) => {
    status.value = `Loaded ${detail.reference || detail.passageId} (${detail.bibleVersion.abbreviation})`;
  });
  form.addEventListener("change", sync);
  // Wait until the browser has restored both fields.
  form.addEventListener("reset", () => requestAnimationFrame(sync));
  edition.addEventListener("scripture-versions-load", sync);
  edition.addEventListener("scripture-error", sync);
  sync();
}
