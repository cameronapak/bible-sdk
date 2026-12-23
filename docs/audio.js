import { createScriptureClient } from "../src/data";

const client = createScriptureClient();
const ref = { versionId: "BSB", passageId: "JHN.3" };
const load = document.querySelector("#load-audio");
const player = document.querySelector("#chapter-audio");
const credit = document.querySelector("#recording-credit");

function retry(message) {
  credit.textContent = message;
  player.hidden = true;
  load.hidden = false;
  load.disabled = false;
  load.textContent = "Retry loading John 3";
}

player.onerror = () => retry("The recording failed to play.");
load.onclick = async () => {
  load.disabled = true;
  credit.textContent = "Finding a recording…";
  try {
    const [reader] = await client.listRecordings(ref);
    if (!reader) return retry("No recording for this chapter.");
    const audio = await client.getAudio({ ...ref, recordingId: reader.recordingId });
    const { delivery, scope } = audio;
    const source = delivery.kind === "stream" && scope.kind === "chapter"
      && delivery.sources.find(s => s.format === "mp3");
    if (!source) return retry("No chapter MP3 available.");

    credit.textContent = audio.copyright || `Narrator: ${reader.title}`;
    player.src = source.url;
    load.hidden = true;
    player.hidden = false;
    player.focus();
  } catch (error) {
    retry(error.code === "unavailable" ? "Recording unavailable." : "Could not load audio.");
  }
};
