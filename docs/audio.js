import { createScriptureClient, ScriptureError } from "../src/data";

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

function unavailable(message) {
  load.hidden = true;
  credit.textContent = message;
}

player.onerror = () => retry("The recording failed to play.");
load.onclick = async () => {
  load.disabled = true;
  credit.textContent = "Finding a recording…";
  try {
    const [reader] = await client.listRecordings(ref);
    if (!reader) return unavailable("No recording for this chapter.");
    const audio = await client.getAudio({ ...ref, recordingId: reader.recordingId });
    const { delivery, scope, usage } = audio;
    if (!usage?.canPlay) return unavailable("Recording unavailable.");
    const mime = { mp3: "audio/mpeg", hls: "application/vnd.apple.mpegurl" };
    const source = delivery.kind === "stream" && scope.kind === "chapter"
      && delivery.sources.find(s => player.canPlayType(mime[s.format]));
    if (!source) return unavailable("No supported chapter stream.");

    credit.textContent = audio.copyright?.trim() ? audio.copyright : `Narrator: ${audio.title}`;
    if (usage.copyrightUrl) {
      const link = document.createElement("a");
      link.href = usage.copyrightUrl;
      link.textContent = "Recording terms";
      credit.append(" · ", link);
    }
    player.src = source.url;
    load.hidden = true;
    player.hidden = false;
    player.focus();
  } catch (error) {
    if (error instanceof ScriptureError && error.code === "unavailable") {
      return unavailable("Recording unavailable.");
    }
    retry("Could not load audio.");
  }
};
