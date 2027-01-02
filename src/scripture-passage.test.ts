// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { ScriptureAudio } from "./scripture-audio";
import { createAOLabProvider, createYouVersionProvider, type BibleProvider } from "./providers";
import { createScriptureClient, type BibleAudio } from "./data";
import { ScriptureError } from "./data-types";
import { createBibleApiProvider } from "./providers/bible-api";
import { BIBLE_TOKENS, defineScripturePassage, ScripturePassage } from "./scripture-passage";
import { stubAOLab } from "./test/ao-lab-fetch";
import { stubYouVersion } from "./test/youversion-fetch";

// YouVersion's Bible CSS. Its path is a compatibility major, not a package version.
const BIBLE_CSS_STYLESHEET_URL = "https://cdn.youversion.com/platform/1/bible.css";

defineScripturePassage();

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  defineScripturePassage({ provider: "helloao", bibleVersionId: undefined, yvpPublicAppKey: undefined, yvpBibleVersionId: undefined });
});

// Keep animation/font timing out of these component contract checks.
Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() } });
HTMLElement.prototype.animate = () => ({ finished: Promise.resolve() }) as unknown as Animation;

function nextEvent(element: HTMLElement, name = "scripture-load"): Promise<CustomEvent> {
  return new Promise((resolve) => element.addEventListener(name, (event) => resolve(event as CustomEvent), { once: true }));
}

function stubMedia() {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("probably");
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
}

it("binds on-demand audio to the displayed edition and reuses its chapter", async () => {
  const paths = stubAOLab(() => ({
    translation: { id: "ALT", name: "Edition", language: "eng", textDirection: "ltr", licenseUrl: "https://example.org/" },
    book: { name: "John" }, chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["Text"] }] },
    thisChapterAudioLinks: { reader: "https://example.org/chapter.mp3" },
  }));
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = createAOLabProvider();
  passage.setAttribute("bible-version-id", "ALT");
  passage.setAttribute("passage-id", "JHN.3.16");
  expect(passage.audio).toBeUndefined();
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(await passage.audio?.listRecordings()).toMatchObject([{ versionId: "ALT", recordingId: "reader" }]);
  expect(await passage.audio?.getAudio("reader")).toMatchObject({ requestedPassageId: "JHN.3.16", scope: { kind: "chapter", passageId: "JHN.3" } });
  expect(paths).toEqual(["/ALT/JHN/3.json"]);
  expect(passage.shadowRoot!.querySelector("bible-sdk-audio")).toBeNull();
  stubMedia();
  const assigned = vi.spyOn(HTMLMediaElement.prototype, "src", "set");
  const blocked = nextEvent(passage, "scripture-audio-blocked");
  passage.addEventListener("scripture-audio-blocked", event => event.preventDefault());
  passage.setAttribute("audio", "");
  expect((await blocked).detail).toMatchObject({ status: "unknown", canPlay: false, chapterId: "JHN.3" });
  expect(assigned).not.toHaveBeenCalled();
  expect(passage.shadowRoot!.querySelector("bible-sdk-audio")!.hasAttribute("data-permission-blocked")).toBe(true);
  expect(passage.shadowRoot!.textContent).toContain("Text");
  const ready = nextEvent(passage, "scripture-audio-load");
  const controller = new AbortController();
  const effects = passage.bibleProvider!.effects!;
  const adapter = effects.audio!;
  passage.bibleProvider = { ...passage.bibleProvider!, effects: { ...effects, audio: {
    ...adapter, getAudio: (...args) => adapter.getAudio(...args).pipe(Effect.map(data => ({
      ...data, playback: { status: "allowed" as const, withdrawal: controller.signal },
    }))),
  } } };
  expect((await ready).detail).toMatchObject({ versionId: "ALT", recordingId: "reader" });
  const player = passage.shadowRoot!.querySelector("bible-sdk-audio")!;
  const parts = Array.from(player.shadowRoot!.querySelectorAll("[part]"), node => node.getAttribute("part"));
  expect(parts).toEqual(expect.arrayContaining(["player", "title", "speed", "seek", "toggle"]));
  expect(player.getAttribute("exportparts")!.split(",").sort()).toEqual(parts.sort());
  expect(player.shadowRoot!.querySelector("button")!.ariaLabel).toBe("Play John 3, Whole chapter, Requested: John 3:16");
  expect(player.shadowRoot!.querySelector("button")!.textContent).toContain("Requested: John 3:16");
  expect(passage.audio?.getAudio).toBeTypeOf("function");
  passage.setAttribute("reference", "quote");
  passage.setAttribute("layout", "inline");
  expect(player.isConnected).toBe(true);
  expect(player.getAttribute("layout")).toBe("inline");
  const media = player.shadowRoot!.querySelector("audio")!;
  controller.abort();
  expect(media.hasAttribute("src")).toBe(false);
  expect(media.isConnected).toBe(false);
  expect(passage.audio).toBeDefined();
  passage.removeAttribute("audio");
  expect(player.isConnected).toBe(false);
  expect(paths).toEqual(["/ALT/JHN/3.json"]);
  passage.remove();
  expect(passage.audio).toBeUndefined();
});

const voice = { provider: "youversion", versionId: "3034", recordingId: "voice", title: "Dramatized" };
const chapter = { ...voice, requestedPassageId: "JHN.3", scope: { kind: "chapter", passageId: "JHN.3" },
  delivery: { kind: "stream", sources: [{ format: "mp3", url: "https://example.org/test.mp3" }] },
  hasTimings: true, timings: [{ passageId: "JHN.3.16", startMs: 12500, endMs: 16300 }] } as const;
function fixtureProvider(getAudio: NonNullable<BibleProvider["audio"]>["getAudio"]): BibleProvider {
  return { id: voice.provider, defaultVersionId: voice.versionId, audio: { listRecordings: async () => [voice], getAudio },
    async getPassage() { return { html: "Verse", attribution: "Credit", version: { id: voice.versionId, title: "Edition", abbreviation: "E" } }; },
  };
}

it("keeps the replacement recording when a load listener clears the first provider", async () => {
  stubMedia();
  const provider = (copyright: string) => fixtureProvider(async () => ({ ...chapter, copyright, playback: { status: "allowed" } }));
  const first = provider("First studio");
  const client = createScriptureClient({ provider: first });
  const player = document.createElement("bible-sdk-audio");
  player.setAttribute("passage-id", "JHN.3");
  player.bibleProvider = first;
  player.addEventListener("scripture-audio-load", () => {
    player.bibleProvider = provider("Second studio");
    void client.clearCache();
  }, { once: true });
  document.body.append(player);
  await vi.waitFor(() => expect(player.shadowRoot!.querySelector('[part="audio-credit"]')?.textContent).toContain("Second studio"));
  expect(player.shadowRoot!.querySelector("audio")?.src).toBe("https://example.org/test.mp3");
});

it("loads only the authorized verse stream, never a prohibited chapter with matching cues", async () => {
  stubMedia();
  const assigned = vi.spyOn(HTMLMediaElement.prototype, "src", "set");
  const player = document.createElement("bible-sdk-audio");
  player.setAttribute("passage-id", "JHN.3.16");
  player.bibleProvider = fixtureProvider(async () => ({ ...chapter, playback: { status: "prohibited" } }));
  player.addEventListener("scripture-audio-blocked", event => event.preventDefault());
  const blocked = nextEvent(player, "scripture-audio-blocked");
  document.body.append(player);
  expect((await blocked).detail).toMatchObject({ canPlay: false, chapterId: "JHN.3" });
  expect(assigned).not.toHaveBeenCalled();

  const ready = nextEvent(player, "scripture-audio-load");
  const section = { id: "excerpt", firstVerseId: "JHN.3.16", lastVerseId: "JHN.3.16" };
  player.bibleProvider = fixtureProvider(async () => ({
    ...chapter, playback: { status: "allowed" }, scope: { kind: "section", ...section },
    delivery: { kind: "stream", sources: [{ format: "mp3", url: "https://example.org/verse.mp3" }] },
    copyright: "℗ Verse Studio", hasTimings: false, timings: [],
  }));
  expect((await ready).detail.usage).toMatchObject({ canPlay: true, section });
  expect(assigned).toHaveBeenCalledExactlyOnceWith("https://example.org/verse.mp3");
  expect(player.shadowRoot!.querySelector("button")!.ariaLabel).toBe("Play John 3:16");
  expect(player.shadowRoot!.querySelector(".credit")!.textContent).toBe("℗ Verse Studio");
});

it("reconnects one player and ignores withdrawal of the previous recording", async () => {
  stubMedia();
  const player = document.createElement("bible-sdk-audio");
  const previous = new AbortController();
  const current = new AbortController();
  const signals = [previous.signal, current.signal];
  player.bibleProvider = fixtureProvider(async () => ({ ...chapter, playback: { status: "allowed", withdrawal: signals.shift()! } }));
  player.setAttribute("passage-id", "JHN.3");
  player.addEventListener("scripture-audio-blocked", event => event.preventDefault());
  const connect = async () => {
    const ready = nextEvent(player, "scripture-audio-load");
    document.body.append(player);
    await ready;
    expect(player.shadowRoot!.querySelectorAll('[part="progress"]')).toHaveLength(1);
    return player.shadowRoot!.querySelector("audio")!;
  };
  const old = await connect();
  player.remove();
  const media = await connect();
  previous.abort();
  old.dispatchEvent(new Event("error"));
  expect(media.isConnected).toBe(true);
  current.abort();
  expect(media.isConnected).toBe(false);
});

it("retains a provider assigned before upgrade even with a matching provider attribute", async () => {
  const assigned = vi.spyOn(HTMLMediaElement.prototype, "src", "set");
  const provider = fixtureProvider(async () => ({ ...chapter, playback: { status: "prohibited" } }));
  for (const [tag, type] of [["early-audio", class extends ScriptureAudio {}], ["early-passage", class extends ScripturePassage {}]] as const) {
    const el = document.createElement(tag) as ScriptureAudio | ScripturePassage;
    el.bibleProvider = provider;
    el.setAttribute("provider", "youversion");
    el.setAttribute("audio", "");
    el.setAttribute("passage-id", "JHN.3.16");
    el.addEventListener("scripture-audio-blocked", event => event.preventDefault());
    const blocked = nextEvent(el, "scripture-audio-blocked");
    document.body.append(el);
    customElements.define(tag, type);
    expect((await blocked).detail.status).toBe("prohibited");
    expect(Object.hasOwn(el, "bibleProvider")).toBe(false);
    expect(el.bibleProvider).toBe(provider);
  }
  expect(assigned).not.toHaveBeenCalled();
});

it("keeps passage text but withholds both audio paths for a conflicting provider", async () => {
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Edition", language: "eng", licenseUrl: "https://berean.bible/" },
    book: { name: "John" }, chapter: { number: 7, content: [{ type: "verse", number: 16, content: ["Text"] }] },
    thisChapterAudioLinks: { david: "https://audio.bible.helloao.org/api/BSB/JHN/7/audio/david.mp3" },
  }));
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = fixtureProvider(vi.fn());
  passage.setAttribute("provider", "ao-lab");
  passage.setAttribute("audio", "");
  passage.setAttribute("passage-id", "JHN.7.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.textContent).toContain("Text");
  expect(passage.audio).toBeUndefined();
  expect(passage.shadowRoot!.querySelector("bible-sdk-audio")).toBeNull();
});

it.each(["pageshow", "timeupdate"])("rechecks the provider deadline on %s before the timer runs", async event => {
  stubMedia();
  const expiresAt = Date.now() + 60_000;
  const el = document.createElement("bible-sdk-audio");
  el.bibleProvider = fixtureProvider(async () => ({ ...chapter, copyright: "  ", playback: { status: "allowed", expiresAt } }));
  el.setAttribute("passage-id", "JHN.3.16");
  const ready = nextEvent(el, "scripture-audio-load");
  document.body.append(el);
  const { detail } = await ready;
  delete detail.usage.expiresAt;
  detail.scope.startMs = 0;
  expect(el.shadowRoot!.querySelector(".credit")!.textContent).toBe("Audio: Dramatized · YouVersion");
  const media = el.shadowRoot!.querySelector("audio")!;
  media.dispatchEvent(new Event("durationchange"));
  expect(Number(el.shadowRoot!.querySelector("input")!.max)).toBeCloseTo(3.8);
  el.addEventListener("scripture-audio-blocked", e => e.preventDefault());
  vi.spyOn(Date, "now").mockReturnValue(expiresAt);
  (event === "pageshow" ? window : media).dispatchEvent(new Event(event));
  expect(media.hasAttribute("src")).toBe(false);
});

it.each(["ignored", "clamped", "async clamp", "truncated"])("rejects a clip with %s media positioning", async kind => {
  stubMedia();
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const el = document.createElement("bible-sdk-audio");
  el.bibleProvider = fixtureProvider(async () => ({ ...chapter, playback: { status: "allowed" } }));
  el.setAttribute("passage-id", "JHN.3.16");
  const ready = nextEvent(el, "scripture-audio-load");
  document.body.append(el);
  await ready;
  const media = el.shadowRoot!.querySelector("audio")!;
  vi.spyOn(media, "duration", "get").mockReturnValue(kind === "truncated" ? 14 : 100);
  vi.spyOn(media, "readyState", "get").mockReturnValue(1);
  if (kind !== "truncated") vi.spyOn(media, "currentTime", "get").mockReturnValue(kind === "ignored" ? 0 : 13);
  const seeking = vi.spyOn(media, "seeking", "get").mockReturnValue(kind === "async clamp");
  media.dispatchEvent(new Event("loadedmetadata"));
  if (kind === "async clamp") {
    expect(media.muted).toBe(true);
    seeking.mockReturnValue(false);
    media.dispatchEvent(new Event("seeked"));
  }
  el.shadowRoot!.querySelector("button")!.click();
  expect(play).not.toHaveBeenCalled();
  expect(media.isConnected).toBe(false);
});

it("keeps the text but hides audio when a bridge returns another edition", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.setAttribute("audio", "");
  const audio = { listRecordings: vi.fn(), getAudio: vi.fn() };
  passage.bibleProvider = {
    id: "custom", defaultVersionId: "A", audio,
    async getPassage() { return { html: "Edition B text", attribution: "Credit", version: { id: "B", title: "B", abbreviation: "B" } }; },
  };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot?.textContent).toContain("Edition B text");
  expect(passage.shadowRoot!.querySelector("bible-sdk-audio")).toBeNull();
  expect(passage.audio).toBeUndefined();
  expect(audio.listRecordings).not.toHaveBeenCalled();
  expect(audio.getAudio).not.toHaveBeenCalled();
});

it("clears the narrator list and retry action even after a media failure", async () => {
  stubMedia();
  const getAudio = vi.fn(async () => ({ ...chapter, playback: { status: "allowed" as const } }));
  const provider = fixtureProvider(getAudio);
  const players = await Promise.all([0, 1].map(async () => {
    const player = document.createElement("bible-sdk-audio");
    player.setAttribute("passage-id", "JHN.3");
    player.setAttribute("narrator-picker", "");
    player.bibleProvider = provider;
    const ready = nextEvent(player, "scripture-audio-load");
    document.body.append(player);
    await ready;
    return player.shadowRoot!;
  }));
  players[0].querySelector("audio")!.dispatchEvent(new Event("error"));
  expect(players[0].querySelector("button")!.ariaLabel).toContain("Retry");
  const calls = getAudio.mock.calls.length;
  await createScriptureClient({ provider }).clearCache();
  for (const root of players) {
    expect(root.querySelector("audio")).toBeNull();
    expect(root.querySelectorAll(".voice option")).toHaveLength(0);
    expect(root.querySelector("button")!.disabled).toBe(true);
    root.querySelector("button")!.click();
  }
  await new Promise(resolve => setTimeout(resolve));
  expect(getAudio).toHaveBeenCalledTimes(calls);
});

it("announces loading, offers retry for a failed catalog and disables an empty one", async () => {
  const player = document.createElement("bible-sdk-audio");
  const listRecordings = vi.fn(async () => []).mockRejectedValueOnce(new Error("Offline"));
  player.bibleProvider = {
    id: "custom", defaultVersionId: "E", audio: { listRecordings, getAudio: vi.fn() },
    getPassage: vi.fn(),
  };
  player.setAttribute("passage-id", "JHN.3.16");
  document.body.append(player);
  const root = player.shadowRoot!;
  const toggle = root.querySelector("button")!;
  const status = root.querySelector('[role="status"]')!;
  expect(status.textContent).toBe("Loading audio John 3:16");
  expect(toggle.disabled).toBe(true);
  expect(root.querySelector<HTMLSelectElement>(".speed")!.disabled).toBe(true);
  await vi.waitFor(() => expect(status.textContent).toContain("Retry audio"));
  expect(toggle.disabled).toBe(false);
  toggle.click();
  await vi.waitFor(() => expect(status.textContent).toContain("Audio unavailable"));
  expect(toggle.disabled).toBe(true);
  expect(listRecordings).toHaveBeenCalledTimes(2);
});

it("shares playback across elements and keeps seeking and replay relative to the selected voice’s clip", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockImplementation(type => type === "audio/mpeg" ? "probably" : "");
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  const playing = new Set<HTMLMediaElement>();
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function(this: HTMLMediaElement) { return !playing.has(this); });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function(this: HTMLMediaElement) { playing.add(this); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function(this: HTMLMediaElement) { playing.delete(this); });
  const voices = ["a", "b", "c"].map(recordingId => ({ provider: "custom", versionId: "E", recordingId, title: `voice ${recordingId}` }));
  const fullNotice = "℗ Studio C\n© Publisher <original> & partners";
  const provider: BibleProvider = {
    id: "custom", defaultVersionId: "E",
    async getPassage() { return { html: "Text", attribution: "Credit", version: { id: "E", title: "Edition", abbreviation: "E" } }; },
    audio: {
      async listRecordings() { return voices; },
      async getAudio({ recordingId }) {
        return { ...voices.find(v => v.recordingId === recordingId)!, requestedPassageId: "JHN.3",
          playback: { status: "allowed" },
          copyright: recordingId === "c" ? fullNotice : recordingId === "b" ? "℗ Studio B" : undefined,
          scope: { kind: "chapter", passageId: "JHN.3" }, hasTimings: true,
          delivery: { kind: "stream", sources: [{ format: "mp3", url: `https://example.org/${recordingId}.mp3` }] },
          timings: recordingId === "a" ? [{ passageId: "JHN.3.16", startMs: 12500, endMs: 16300 }] : [],
        };
      },
    },
  };
  const standalone = document.createElement("bible-sdk-audio");
  standalone.setAttribute("narrator-picker", "");
  const passage = document.createElement("bible-sdk-passage");
  passage.setAttribute("audio", "");
  passage.setAttribute("recording-id", "b");
  passage.setAttribute("narrator-name", "eXact Name");
  for (const element of [standalone, passage]) {
    element.bibleProvider = provider;
    element.setAttribute("passage-id", "JHN.3.16");
    const ready = nextEvent(element, "scripture-audio-load");
    document.body.append(element);
    await ready;
  }
  const clip = standalone.shadowRoot!;
  const embedded = passage.shadowRoot!.querySelector("bible-sdk-audio")!.shadowRoot!;
  expect(embedded.querySelector("button")!.textContent).toContain("eXact Name");
  expect(embedded.querySelector('[part="audio-credit"]')).toBeNull();
  const credit = passage.shadowRoot!.querySelector('[part="attribution"] > [part="audio-credit"]')!;
  expect(credit.textContent).toBe("℗ Studio B");
  passage.setAttribute("reference", "quote");
  expect(passage.shadowRoot!.querySelector('blockquote [part="attribution"]')!.lastElementChild).toBe(credit);
  expect(passage.shadowRoot!.textContent).toContain("Credit");
  expect(clip.querySelector('[part="audio-credit"]')!.textContent).toBe("Audio: voice a");
  expect(playing.size).toBe(0);
  const media = clip.querySelector("audio")!;
  const seek = clip.querySelector("input")!;
  expect(Number(seek.max)).toBeCloseTo(3.8);
  clip.querySelector("button")!.click();
  expect(media.currentTime).toBe(12.5);
  media.dispatchEvent(new Event("waiting"));
  expect(clip.querySelector('[role="status"]')!.textContent).toBe("Loading audio John 3:16");
  expect(clip.querySelector("button")!.ariaLabel).toBe("Pause John 3:16");
  vi.spyOn(media, "readyState", "get").mockReturnValue(HTMLMediaElement.HAVE_FUTURE_DATA);
  media.dispatchEvent(new Event("playing"));
  expect(clip.querySelector('[role="status"]')!.textContent).toBe("");
  seek.value = "2.1";
  seek.dispatchEvent(new Event("input"));
  embedded.querySelector("button")!.click();
  expect(media.paused).toBe(true);
  clip.querySelector("button")!.click();
  expect(embedded.querySelector("audio")!.paused).toBe(true);
  expect(media.currentTime).toBeCloseTo(14.6);
  // A delayed timeupdate can arrive after the clip ends. Silence it before pausing or rewinding.
  const mutedAtPause: boolean[] = [];
  vi.spyOn(media, "pause").mockImplementation(() => {
    mutedAtPause.push(media.muted);
    playing.delete(media);
  });
  media.currentTime = 16.9;
  media.dispatchEvent(new Event("timeupdate"));
  expect(mutedAtPause).toEqual([true]);
  expect(media.paused).toBe(true);
  expect(media.currentTime).toBe(12.5);
  const picker = clip.querySelector("select")!;
  expect(picker.ariaLabel).toBe("Narrator");
  expect(picker.title).toBe("Narrator: voice a");
  expect(picker.options[1].textContent).toBe("voice b");
  const changed = nextEvent(standalone, "scripture-audio-load");
  standalone.setAttribute("narrator-name", "Original voice");
  picker.value = "b";
  picker.dispatchEvent(new Event("change"));
  await changed;
  expect(picker.title).toBe("Narrator: voice b");
  const second = clip.querySelector("audio")!;
  second.currentTime = 23;
  standalone.removeAttribute("narrator-picker");
  standalone.setAttribute("narrator-picker", "");
  expect(clip.querySelector("audio")).toBe(second);
  expect(second.currentTime).toBe(23);
  expect(picker.value).toBe("b");
  expect(clip.querySelector('[role="group"]')!.ariaLabel).toBe("Audio: John 3 · E · voice b");
  expect(clip.querySelector('[part="audio-credit"]')!.textContent).toBe("℗ Studio B");
  expect(clip.querySelector("button")!.ariaLabel).toBe("Play John 3, Whole chapter, Requested: John 3:16");
  expect(playing.size).toBe(0);
  passage.removeAttribute("audio");
  expect(credit.isConnected).toBe(false);
  expect(passage.shadowRoot!.querySelector('[part="attribution"]')!.textContent).toBe("Credit");

  const paragraph = document.createElement("p");
  const reloaded = nextEvent(standalone, "scripture-audio-load");
  standalone.setAttribute("recording-id", "b");
  standalone.setAttribute("layout", "inline");
  paragraph.append("Listen to ", standalone, " before reading on.");
  document.body.append(paragraph);
  await reloaded;
  expect(paragraph.textContent).toBe("Listen to  before reading on.");
  expect(paragraph.nextElementSibling?.textContent).toBe("℗ Studio B");
  const playingMedia = clip.querySelector("audio");
  standalone.removeAttribute("layout");
  expect(paragraph.nextElementSibling).toBeNull();
  expect(clip.querySelector('[part="audio-credit"]')!.textContent).toBe("℗ Studio B");
  standalone.setAttribute("layout", "inline");
  expect(clip.querySelector("audio")).toBe(playingMedia);
  const withNotice = nextEvent(standalone, "scripture-audio-load");
  picker.value = "c";
  picker.dispatchEvent(new Event("change"));
  await withNotice;
  expect(paragraph.nextElementSibling?.textContent).toBe(`Audio: voice c${fullNotice}`);
  const withoutNotice = nextEvent(standalone, "scripture-audio-load");
  picker.value = "a";
  picker.dispatchEvent(new Event("change"));
  await withoutNotice;
  expect(paragraph.nextElementSibling?.textContent).toBe("Audio: voice a");
  standalone.remove();
  expect(paragraph.nextElementSibling).toBeNull();
});

it("checks the exact AO Lab media source and lets readers choose a permitted alternative", async () => {
  stubMedia();
  const assigned = vi.spyOn(HTMLMediaElement.prototype, "src", "set");
  const url = "https://audio.bible.helloao.org/api/BSB/JHN/3/audio/hays.mp3";
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/" },
    book: { name: "John" }, chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["Text"] }] },
    thisChapterAudioLinks: { david: "https://other.example/david.mp3?secret=hidden", hays: url },
  }));
  const player = document.createElement("bible-sdk-audio");
  player.bibleProvider = createAOLabProvider();
  player.setAttribute("passage-id", "JHN.3.16");
  player.setAttribute("narrator-picker", "");
  const blocked = nextEvent(player, "scripture-audio-blocked");
  player.addEventListener("scripture-audio-blocked", event => event.preventDefault());
  document.body.append(player);
  expect(JSON.stringify((await blocked).detail)).not.toContain("secret");
  expect(assigned).not.toHaveBeenCalled();
  const picker = player.shadowRoot!.querySelector("select")!;
  expect(picker.options[0].disabled).toBe(true);
  const ready = nextEvent(player, "scripture-audio-load");
  picker.value = "hays";
  picker.dispatchEvent(new Event("change"));
  await ready;
  expect(assigned).toHaveBeenCalledExactlyOnceWith(url);
  expect(player.shadowRoot!.querySelector(".credit a")?.getAttribute("href")).toBe("https://berean.bible/terms.htm");
});

it("uses a Promise bridge for licensed streams and hides audio for cross-chapter passages", async () => {
  const passage = document.createElement("bible-sdk-passage");
  const reader = { provider: "api-bible", versionId: "alt", recordingId: "voice", title: "Reading" };
  const stream = { ...reader, requestedPassageId: "JHN.3", scope: { kind: "chapter", passageId: "JHN.3" },
    copyright: "Recording credit", reporting: { kind: "api-bible-fums", token: "report" },
    delivery: { kind: "stream", sources: [{ format: "mp3", url: "https://example.org/licensed.mp3" }] },
    hasTimings: true, timings: [{ passageId: "JHN.3.16", startMs: 150, endMs: 700 }] } as const;
  const audio = { listRecordings: vi.fn(async () => [reader]), getAudio: vi.fn<NonNullable<BibleProvider["audio"]>["getAudio"]>(async () => stream) };
  const provider: BibleProvider = {
    id: "api-bible", defaultVersionId: "alt", audio,
    async getPassage() { return { html: "Text", attribution: "Credit", version: { id: "alt", title: "Edition", abbreviation: "E" } }; },
  };
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(audio.listRecordings).not.toHaveBeenCalled();
  expect(await passage.audio?.listRecordings()).toEqual([reader]);
  expect(await passage.audio?.getAudio("voice")).toMatchObject({ scope: { kind: "clip", startMs: 150, endMs: 700 }, reporting: stream.reporting });
  expect(audio.getAudio).toHaveBeenCalledWith({ versionId: "alt", passageId: "JHN.3", recordingId: "voice" });
  expect(audio.listRecordings).toHaveBeenCalledTimes(1);
  const client = createScriptureClient({ provider });
  expect(client.capabilities.audio).toBe(true);
  const use = { passageId: "JHN.3.16", recordingId: "voice", use: "stream" } as const;
  expect((await client.checkUsage(use)).canPlay).toBe(false);
  const check = (playback: BibleAudio["playback"]) => {
    audio.getAudio.mockResolvedValueOnce({ ...stream, playback });
    return client.checkUsage(use);
  };
  const grant = { status: "allowed", expiresAt: Date.now() + 60_000, copyrightUrl: "https://example.org/rights", reportingHandled: true } as const;
  expect(await check(grant)).toMatchObject({ basis: "provider", canPlay: true, chapterId: "JHN.3" });
  expect((await check({ ...grant, expiresAt: Date.now() })).canPlay).toBe(false);
  expect((await check({ ...grant, withdrawal: AbortSignal.abort() })).canPlay).toBe(false);
  expect((await check({ ...grant, copyrightUrl: undefined })).reason).toContain("copyright");
  expect((await check({ ...grant, reportingHandled: false })).reason).toContain("reporting");
  audio.getAudio.mockResolvedValueOnce({ ...stream, playback: grant, reporting: { ...stream.reporting, token: " " } });
  expect((await client.checkUsage(use)).canPlay).toBe(false);
  expect(await check({ status: "prohibited" })).toMatchObject({ canPlay: false, status: "prohibited" });
  await expect(client.getAudio({ passageId: "ROM.8", recordingId: "voice" })).rejects.toMatchObject({ code: "invalid_response" });
  const section = { id: "reading", firstVerseId: "JHN.3.15", lastVerseId: "JHN.3.17" };
  const scope = { kind: "section", ...section } as const;
  audio.getAudio.mockResolvedValueOnce({ ...stream, scope, timings: [] });
  expect(await passage.audio?.getAudio("voice")).toMatchObject({ scope, section });
  const open = { ...stream.timings[0], endMs: null };
  audio.getAudio.mockResolvedValueOnce({ ...stream, scope, timings: [open] });
  expect(await passage.audio?.getAudio("voice")).toMatchObject({ scope, timings: [], hasTimings: false });
  audio.getAudio.mockResolvedValueOnce({ ...stream, scope, timings: [{ ...open, passageId: section.lastVerseId }] });
  expect(await client.getAudio({ passageId: section.lastVerseId, recordingId: "voice" })).toMatchObject({ scope: { kind: "clip", endMs: null } });
  audio.getAudio.mockResolvedValueOnce({ ...stream, scope });
  await expect(client.getAudio({ passageId: "JHN.3.18", recordingId: "voice" })).rejects.toMatchObject({ code: "unavailable" });
  for (const startMs of [700, 701]) {
    audio.getAudio.mockResolvedValueOnce({ ...stream, durationMs: 700, timings: [{ ...open, startMs }] });
    expect(await passage.audio?.getAudio("voice")).toMatchObject({ scope: stream.scope, timings: [], hasTimings: false });
  }
  for (const invalid of [
    { scope: { kind: "chapter", passageId: "ROM.8" } }, { scope: { kind: "clip", ...stream.timings[0] } },
    { scope, section: { ...section, lastVerseId: "JHN.3.18" } }, { section }, { scope: undefined },
    { reporting: undefined }, { delivery: { kind: "server" } }, { delivery: { kind: "stream", sources: [{ format: "mp3", url: "javascript:bad" }] } },
  ]) {
    audio.getAudio.mockResolvedValueOnce(JSON.parse(JSON.stringify({ ...stream, ...invalid })));
    await expect(passage.audio?.getAudio("voice")).rejects.toMatchObject({ code: "invalid_response" });
  }
  for (const passageId of ["TOB.1", "JOL.4"]) {
    const ready = nextEvent(passage);
    passage.setAttribute("passage-id", passageId);
    await ready;
    expect(await passage.audio?.listRecordings()).toEqual([reader]);
    expect(audio.listRecordings).toHaveBeenLastCalledWith({ versionId: "alt", passageId });
  }
  const changed = nextEvent(passage);
  passage.setAttribute("passage-id", "JHN.3.16-4.2");
  await changed;
  expect(passage.audio).toBeUndefined();
});

it.each(["heading", "quote"])("isolates publisher classes and language from the %s UI", async (layout) => {
  const passage = document.createElement("bible-sdk-passage");
  passage.lang = "ar";
  passage.setAttribute("reference", layout);
  passage.setAttribute("passage-id", "JHN.3.16");
  passage.bibleProvider = {
    id: "fixture", defaultVersionId: "test",
    async getPassage() { return {
      html: '<div class="scripture-attribution"><span class="scripture-credit">Words</span></div>',
      version: { id: "test", title: "English", abbreviation: "E", language: "en" },
      containerAttributes: layout === "quote" ? { lang: "en-GB" } : undefined,
      attribution: "English via Source",
      credit: { editionHtml: "English", providerHtml: '<a href="/terms" aria-description="Publisher terms">Source</a>', inline: true },
    }; },
  };
  document.body.append(passage);
  const root = passage.shadowRoot!;
  const credit = () => root.querySelector('[part="attribution"]')?.textContent;
  await vi.waitFor(() => expect(credit()).toBe("English · Source"));
  const description = () => root.querySelector('[part="attribution"] a')?.getAttribute("aria-description");
  expect(description()).toBe("Publisher terms");
  passage.lang = "ja";
  await vi.waitFor(() => expect(root.querySelector(".scripture-root")?.getAttribute("lang")).toBe("ja"));
  expect(credit()).toBe("English · Source");
  expect(description()).toBe("Publisher terms");
  expect(root.querySelector("section")?.textContent).toBe("Words");
  expect(root.querySelector("section")?.lang).toBe(layout === "quote" ? "en-GB" : "en");
});

it("replaces a verified text fallback with the reference link when the next text has the wrong ID", async () => {
  stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "16" }, { id: "17" }] };
    if (!path.includes("/passages/")) return { id: 3034, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Fixture owner" };
    if (url.searchParams.get("format") === "html") return { id: path.split("/").at(-1), reference: "John 3", content: "" };
    return { id: "JHN.3.16", reference: "John 3:16", content: "First line\n  Second line" };
  });
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  const root = passage.shadowRoot!;
  expect(root.querySelector('[part="text"]')?.textContent).toBe("First line\n  Second line");
  expect(root.querySelector('[part="attribution"]')?.textContent).toContain("Fixture owner");
  expect(root.textContent).toContain("Formatting and notes are unavailable.");
  const failed = nextEvent(passage, "scripture-error");
  passage.setAttribute("passage-id", "JHN.3.17");
  expect((await failed).detail.code).toBe("invalid_response");
  expect(root.textContent).not.toContain("First line");
  expect(root.querySelector('[part="error-link"]')?.textContent).toContain("John 3:17");
});

it("reports a malformed YouVersion host instead of leaving the passage busy", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.setAttribute("provider", "youversion");
  passage.setAttribute("yvp-public-app-key", "test");
  passage.setAttribute("yvp-api-host", "bad host");
  passage.setAttribute("passage-id", "JHN.3.16");
  const failed = nextEvent(passage, "scripture-error");
  document.body.append(passage);
  expect((await failed).detail).toMatchObject({ _tag: "ScriptureError", retryable: false });
  expect(passage.hasAttribute("aria-busy")).toBe(false);
});

it("renders Bible API credits without SDK commentary and preserves verse boundaries with numbers hidden", async () => {
  const text = "“Primera línea.”\nSegunda: e\u0301 & <literal>.";
  const license = "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); © Invented rights holder";
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
    translation: { identifier: "vbl", name: "Invented Spanish fixture", language: "Spanish", language_code: "spa", license },
    verses: [
      { book_id: "PSA", book: "Salmos", chapter: 23, verse: 1, text },
      { book_id: "PSA", book: "Salmos", chapter: 23, verse: 2, text: "Otra línea distinta." },
    ],
  }));
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = createBibleApiProvider();
  passage.setAttribute("bible-version-id", "vbl");
  passage.setAttribute("passage-id", "PSA.23.1-2");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  const root = passage.shadowRoot!;
  expect(root.querySelector('[part="text"]')?.textContent).toContain(text);
  expect(root.querySelector('[part="text"] literal')).toBeNull();
  expect(root.querySelector('[part="text"]')?.textContent).not.toContain("Plain-text extract:");
  const attribution = root.querySelector('[part="attribution"]')!;
  expect(attribution.textContent).toContain(license);
  expect(attribution.textContent).toMatch(/Imported source\/rights bible-api\.com$/);
  expect(attribution.querySelector(".scripture-edition")?.hasAttribute("data-notice")).toBe(true);
  expect(attribution.textContent).not.toContain("Psalm superscriptions");
  expect(root.querySelector('[part="text"] br')).not.toBeNull();
  passage.setAttribute("verse-numbers", "hide");
  expect(root.querySelector('[part="text"] br')).not.toBeNull();
  expect(root.querySelector('[part="text"]')?.textContent).toContain(text);
  expect(root.querySelector('[part="text"]')?.textContent).toContain("Otra línea distinta.");
  expect([...attribution.querySelectorAll("a")].map(a => a.href)).toEqual([
    "https://creativecommons.org/licenses/by-sa/4.0/",
    "https://github.com/seven1m/open-bibles#translation-details",
    "https://bible-api.com/",
  ]);
});

it("waits for a stylesheet once and reuses it after an error without another event", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "custom", defaultVersionId: "edition", async getPassage() { return {
    html: "Text", version: { id: "edition", title: "Test Bible", abbreviation: "TB" },
    attribution: "Owner", stylesheets: [{ kind: "bible", href: "https://example.com/scripture.css" }],
  }; } };
  const loaded = vi.fn();
  passage.addEventListener("scripture-load", loaded);
  passage.setAttribute("passage-id", "JHN.3.16");
  document.body.append(passage);
  await vi.waitFor(() => expect(passage.shadowRoot!.querySelector("link")).not.toBeNull());
  expect(loaded).not.toHaveBeenCalled();
  passage.shadowRoot!.querySelector("link")!.dispatchEvent(new Event("error"));
  await vi.waitFor(() => expect(loaded).toHaveBeenCalledOnce());
  passage.setAttribute("passage-id", "JHN.3.17");
  await vi.waitFor(() => expect(loaded).toHaveBeenCalledTimes(2));
});

it("exposes reporting only after a styled display loads, including cached displays, without reporting layout changes", async () => {
  const reporting = { kind: "api-bible-fums" as const, token: "invented-view-token" };
  const provider: BibleProvider = {
    id: "api-bible", defaultVersionId: "edition",
    async getPassage() { return {
      html: '<p class="q2"><span class="v">1</span>Invented poetry</p>',
      version: { id: "edition", title: "Test Bible", abbreviation: "TB" },
      attribution: "Owner", reporting, cache: { expiresAt: Date.now() + 60_000 },
      containerAttributes: { class: "scripture-bible api-bible scripture-styles" },
      stylesheets: [{ kind: "bible", href: "https://example.com/scripture.css" }],
    }; },
  };
  const getPassage = vi.spyOn(provider, "getPassage");
  for (const tag of ["bible-sdk-passage", "bible-sk-passage", "si-passage"] as const) {
    const passage = document.createElement(tag);
    passage.bibleProvider = provider;
    passage.setAttribute("passage-id", "PSA.3.1");
    passage.setAttribute("theme", "dark");
    const observed: CustomEvent[] = [];
    passage.addEventListener("scripture-load", (event) => observed.push(event as CustomEvent));
    const loaded = nextEvent(passage);
    document.body.append(passage);
    await vi.waitFor(() => expect(passage.shadowRoot?.querySelector("link")).not.toBeNull());
    expect(observed).toHaveLength(0);
    passage.shadowRoot!.querySelector("link")!.dispatchEvent(new Event("load"));
    expect((await loaded).detail).toMatchObject({ provider: "api-bible", reporting, cache: { expiresAt: expect.any(Number) } });
    expect(passage.shadowRoot!.querySelector(".api-bible")?.getAttribute("data-color-mode")).toBe("dark");
    expect(passage.shadowRoot!.querySelector(".q2")?.textContent).toBe("1Invented poetry");
    passage.setAttribute("theme", "light");
    passage.setAttribute("reference", "none");
    expect(passage.shadowRoot!.querySelector(".api-bible")?.getAttribute("data-color-mode")).toBe("light");
    expect(passage.shadowRoot!.querySelector('[part="attribution"]')?.textContent).toBe("Owner");
    expect(observed).toHaveLength(1);
  }
  expect(getPassage).toHaveBeenCalledTimes(1);
});

it.each(["bible-sdk-passage", "si-passage", "bible-sk-passage"] as const)("%s loads AO Lab/BSB without a key and emits provider-neutral metadata", async (tag) => {
  stubAOLab(() => ({
    translation: { id: "BSB", shortName: "BSB", name: "Berean Standard Bible", language: "eng", textDirection: "ltr", licenseUrl: "https://berean.bible/" },
    book: { name: "John" },
    numberOfVerses: 1,
    chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["For God so loved the world"] }] },
  }));
  const passage = document.createElement(tag);
  passage.setAttribute("passage-id", "JHN.3.16");
  // A leftover key must not implicitly opt the page into YouVersion.
  passage.setAttribute("yvp-public-app-key", "old-key");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  expect((await loaded).detail).toMatchObject({ provider: "helloao", bibleVersionId: "BSB", passageId: "JHN.3.16" });
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toContain("For God so loved the world");
  expect(passage.shadowRoot?.querySelector("section")?.lang).toBe("en");
  expect(passage.shadowRoot?.querySelector("bdi")?.lang).toBe("en");
  const attribution = passage.shadowRoot!.querySelector('[part="attribution"]')!;
  expect(attribution.textContent).toBe("Berean Standard Bible · Free Use Bible API");
  expect([...attribution.querySelectorAll("a")].map((a) => [a.textContent, a.href])).toEqual([
    ["Berean Standard Bible", "https://berean.bible/"],
    ["Free Use Bible API", "https://bible.helloao.org/docs/"],
  ]);
  expect(passage.shadowRoot?.querySelector("link")).toBeNull();
});

it("reorders safe credits and relabels notes across shadow hosts without another load", async () => {
  const paths = stubAOLab(() => ({
    translation: { id: "BSB", name: "Edition", language: "eng", textDirection: "ltr", licenseUrl: "https://example.org/", website: "https://example.org/" },
    book: { name: "Juan <img>" }, numberOfVerses: 1,
    chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["Text", { noteId: 1 }] }], footnotes: [{ noteId: 1, text: "Original" }] },
  }));
  const host = document.createElement("div");
  host.lang = "es-MX";
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = createAOLabProvider();
  passage.setAttribute("passage-id", "JHN.3.16");
  const loads = vi.fn();
  passage.addEventListener("scripture-load", loads);
  host.attachShadow({ mode: "open" }).append(passage);
  document.body.append(host);
  const root = passage.shadowRoot!;
  const credit = () => root.querySelector('[part="attribution"]')?.textContent;
  const description = () => root.querySelector(".scripture-provider a")?.getAttribute("aria-description");
  await vi.waitFor(() => expect(description()).toBe("Proveedor del texto bíblico"));
  expect(credit()).toBe("Edition · Free Use Bible API");
  const note = root.querySelector("button")!;
  expect(note.getAttribute("aria-label")).toBe("Nota sobre Juan <img> 3:16");
  host.lang = "ja";
  await vi.waitFor(() => expect(description()).toBe("聖書本文の提供元"));
  expect(root.querySelector("button")).toBe(note);
  expect(note.getAttribute("aria-label")).toBe("Juan <img> 3:16の注釈");
  expect(root.querySelector('[part="citation"]')?.textContent).toBe("Juan <img> 3:16 BSB");
  expect(root.querySelector('[role="note"]')?.textContent).toBe("Original");
  passage.lang = "ar";
  passage.messages = { "attribution.via": "{provider} {provider}" };
  await vi.waitFor(() => expect(description()).toBe("مزوّد النص الكتابي"));
  expect(credit()).toBe("Edition · Free Use Bible API");
  expect(root.querySelector(".scripture-root")?.getAttribute("dir")).toBe("rtl");
  expect(root.querySelector("section")?.dir).toBe("ltr");
  passage.messages = { "attribution.via": "{provider} <img> {translation}" };
  await vi.waitFor(() => expect(credit()).toBe("Free Use Bible API <img> Edition"));
  expect(root.querySelector("img")).toBeNull();
  expect([...root.querySelectorAll("a")].map(a => a.href)).toEqual(["https://bible.helloao.org/docs/", "https://example.org/"]);
  expect(paths).toHaveLength(1);
  expect(loads).toHaveBeenCalledTimes(1);
});

it("removes the spinner before showing Scripture, even while the entrance animation is running", async () => {
  vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(() => ({
    finished: new Promise(() => {}), cancel() {},
  }) as unknown as Animation);
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  const passage = document.createElement("si-passage");
  passage.bibleProvider = { id: "delayed", defaultVersionId: "delayed", getPassage: () => new Promise((resolve) => { finish = resolve; }) };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(passage.getAttribute("aria-busy")).toBe("true");
  expect(passage.shadowRoot?.querySelector('[role="status"]')).not.toBeNull();
  finish({ html: "Loaded Scripture", version: { id: "delayed", title: "Delayed", abbreviation: "D" }, attribution: "Owner" });
  await loaded;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(passage.hasAttribute("aria-busy")).toBe(false);
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("Loaded Scripture");
  expect(passage.shadowRoot?.querySelector('[role="status"]')).toBeNull();
});

it("does not resurrect cleared Scripture when display attributes change", async () => {
  const passage = document.createElement("si-passage");
  passage.bibleProvider = { id: "fixture", defaultVersionId: "fixture", async getPassage() { return { html: "Previous text", version: { id: "fixture", title: "Fixture", abbreviation: "F" }, attribution: "Owner" }; } };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  passage.removeAttribute("passage-id");
  await new Promise((resolve) => setTimeout(resolve));
  expect(passage.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain("Set passage-id");
  passage.setAttribute("reference", "quote");
  passage.setAttribute("dir", "rtl");
  expect(passage.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain("Set passage-id");
  expect(passage.shadowRoot?.textContent).not.toContain("Previous text");
  expect(passage.shadowRoot?.querySelector("a")).toBeNull();
});

it("switches same-ID providers without reusing another provider's cached passage or version default", async () => {
  const makeProvider = (id: string): BibleProvider => ({
    id: "custom", defaultVersionId: `${id}-default`,
    async getPassage(versionId) {
      return { html: `<p>${id} ${versionId}</p>`, version: { id: versionId, abbreviation: id, title: id }, attribution: `${id} license` };
    },
  });
  const first = makeProvider("first");
  const second = makeProvider("second");
  defineScripturePassage({ provider: first, bibleVersionId: "page-version" });
  const passage = document.createElement("si-passage");
  passage.setAttribute("passage-id", "ROM.8.28");
  let loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("first page-version");
  loaded = nextEvent(passage);
  passage.bibleProvider = second;
  expect((await loaded).detail).toMatchObject({ provider: "custom", bibleVersionId: "second-default" });
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("second second-default");
});

it.each(["bible-sdk-passage", "si-passage", "bible-sk-passage"] as const)("%s prefers generic page versions over legacy defaults, while component attributes override page settings", async (tag) => {
  const provider: BibleProvider = {
    id: "youversion", defaultVersionId: "3034",
    async getPassage(id) { return { html: id, version: { id, abbreviation: id, title: id }, attribution: "License" }; },
  };
  defineScripturePassage({ provider, bibleVersionId: "111", yvpBibleVersionId: 3034 });
  const passage = document.createElement(tag);
  passage.setAttribute("passage-id", "JHN.3.16");
  let loaded = nextEvent(passage);
  document.body.append(passage);
  expect((await loaded).detail.bibleVersionId).toBe("111");
  loaded = nextEvent(passage);
  passage.setAttribute("yvp-bible-version-id", "12");
  expect((await loaded).detail.bibleVersionId).toBe("12");
  loaded = nextEvent(passage);
  passage.setAttribute("bible-version-id", "59");
  expect((await loaded).detail.bibleVersionId).toBe("59");
});

it("discards late results after a provider change and retries rejected requests", async () => {
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  const old: BibleProvider = { id: "old", defaultVersionId: "old", getPassage: () => new Promise((resolve) => { finish = resolve; }) };
  let attempts = 0;
  const current: BibleProvider = {
    id: "current", defaultVersionId: "current",
    async getPassage() {
      if (++attempts === 1) throw new Error("Temporary outage");
      return { html: "Current text", version: { id: "current", abbreviation: "C", title: "Current" }, attribution: "Current license" };
    },
  };
  const passage = document.createElement("si-passage");
  passage.bibleProvider = old;
  passage.setAttribute("passage-id", "PSA.23.1");
  document.body.append(passage);
  await vi.waitFor(() => expect(finish).toBeDefined());
  const failed = nextEvent(passage, "scripture-error");
  passage.bibleProvider = current;
  await failed;
  const alert = passage.shadowRoot?.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("Check your connection");
  expect(alert?.textContent).not.toContain("Temporary outage");
  const loaded = nextEvent(passage);
  passage.bibleProvider = current;
  await loaded;
  finish({ html: "Stale text", version: { id: "old", abbreviation: "O", title: "Old" }, attribution: "Old license" });
  await new Promise((resolve) => setTimeout(resolve));
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("Current text");
});

it("removes expired mounted text before refreshing and never restores a stale replacement on layout changes", async () => {
  const expiresAt = Date.now() + 180;
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  let first = true;
  const display = { html: "Expiring text", version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Old notice", cache: { expiresAt } };
  const provider: BibleProvider = { id: "expiry", defaultVersionId: "edition", async getPassage() {
    if (first) { first = false; return display; }
    return new Promise((resolve) => { finish = resolve; });
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.textContent).toContain("Expiring text");
  await vi.waitFor(() => expect(finish).toBeDefined());
  expect(passage.shadowRoot!.querySelector('[part="text"]')).toBeNull();
  expect(passage.shadowRoot!.querySelector('[part="loader"]')).not.toBeNull();
  const failed = nextEvent(passage, "scripture-error");
  // Neither the expired host response nor its retry may bring the old text back.
  provider.getPassage = async () => display;
  finish(display);
  await failed;
  passage.setAttribute("reference", "quote");
  expect(passage.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull();
  expect(passage.shadowRoot!.textContent).not.toContain("Expiring text");
});

it("ignores a previous provider's purge during a synchronous scripture-load switch", async () => {
  const provider = (id: string) => ({ id, defaultVersionId: "ED", cacheTimeToLive: 0,
    getPassage: vi.fn(async () => ({ html: `Text ${id}`, attribution: `Credit ${id}`, version: { id: "ED", title: "Edition", abbreviation: "ED" } })),
  });
  const a = provider("A"), b = provider("B");
  const client = createScriptureClient({ provider: a });
  const control = document.createElement("bible-sdk-passage");
  const passage = document.createElement("bible-sdk-passage");
  for (const el of [control, passage]) {
    el.bibleProvider = a;
    el.setAttribute("passage-id", "JHN.3.16");
  }
  const loaded = nextEvent(control);
  document.body.append(control);
  await loaded;
  passage.addEventListener("scripture-load", () => {
    passage.bibleProvider = b;
    void client.clearCache();
  }, { once: true });
  document.body.append(passage);
  await vi.waitFor(() => expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe("Text B"));
  expect(b.getPassage).toHaveBeenCalledTimes(1);
  expect(passage.shadowRoot!.querySelector('[part="attribution"]')?.textContent).toBe("Credit B");
  expect(control.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("cleared");
});

it("purges mounted zero-TTL displays without refetching and drops detached content before fresh reconnection", async () => {
  let text = "Original active text";
  let requests = 0;
  const provider: BibleProvider = { id: "uncached", defaultVersionId: "edition", cacheTimeToLive: 0, async getPassage() {
    requests += 1;
    return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  let loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  await createScriptureClient({ provider }).clearCache();
  expect(requests).toBe(1);
  passage.setAttribute("reference", "none");
  expect(passage.shadowRoot!.textContent).not.toContain("Original active text");
  expect(passage.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("cleared");
  expect(passage.shadowRoot!.querySelector("a")).toBeNull();
  text = "New authorized text";
  passage.remove();
  expect(passage.shadowRoot!.querySelector(".scripture-root")!.textContent).toBe("");
  loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe(text);
  passage.remove();
  expect(passage.shadowRoot!.querySelector(".scripture-root")!.textContent).toBe("");
  text = "Fresh after detach";
  loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe(text);
  expect(requests).toBe(3);
});

it.each(["connection", "attribute change"])("does not revive queued passage work after a purge during %s", async (when) => {
  let requests = 0;
  const provider: BibleProvider = { id: "queued", defaultVersionId: "edition", cacheTimeToLive: 0, async getPassage() {
    requests += 1;
    return { html: "Authorized fixture", version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  if (when === "attribute change") {
    await loaded;
    passage.setAttribute("passage-id", "JHN.3.17");
  }
  await createScriptureClient({ provider }).clearCache();
  await new Promise((resolve) => setTimeout(resolve));
  expect(requests).toBe(when === "connection" ? 0 : 1);
  expect(passage.shadowRoot!.querySelector('[part="text"]')).toBeNull();
  expect(passage.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("cleared");
  passage.remove();
  const reloaded = nextEvent(passage);
  document.body.append(passage);
  await reloaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe("Authorized fixture");
});

it.each(["none", "route.bible"])("honors reference-link=%s set while the quote waits for fonts", async (setting) => {
  let finishFonts!: () => void;
  Object.assign(document.fonts, { ready: new Promise<void>((resolve) => { finishFonts = resolve; }) });
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "staged", defaultVersionId: "edition", async getPassage() {
    return { html: "Text", version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  passage.setAttribute("passage-id", "JHN.3");
  passage.setAttribute("reference", "quote");
  if (setting === "none") passage.setAttribute("reference-link", "route.bible");
  try {
    const loaded = nextEvent(passage);
    document.body.append(passage);
    const root = passage.shadowRoot!;
    await vi.waitFor(() => expect(root.querySelector('.scripture-stage [part="citation"]')).not.toBeNull());
    passage.setAttribute("reference-link", setting);
    if (setting === "route.bible") passage.setAttribute("share", "");
    finishFonts();
    await loaded;
    expect(Boolean(root.querySelector("bible-sdk-share"))).toBe(setting === "route.bible");
    expect(root.querySelector<HTMLAnchorElement>('[part="citation"] a')?.href).toBe(setting === "none" ? undefined : "https://route.bible/jhn.3");
    expect(root.querySelector('[part="citation"]')?.textContent).toBe("John 3 T");
  } finally {
    finishFonts();
    Object.assign(document.fonts, { ready: Promise.resolve() });
  }
});

it("discards pending staged zero-TTL text on detach and reconnects with a fresh display", async () => {
  let finishFonts!: () => void;
  Object.assign(document.fonts, { ready: new Promise<void>((resolve) => { finishFonts = resolve; }) });
  let text = "Withdrawn staged text";
  const provider: BibleProvider = { id: "staged", defaultVersionId: "edition", cacheTimeToLive: 0, async getPassage() {
    return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  try {
    document.body.append(passage);
    await vi.waitFor(() => expect(passage.shadowRoot!.querySelector('.scripture-stage')?.textContent).toContain(text));
    passage.remove();
    expect(passage.shadowRoot!.querySelector('.scripture-root')!.textContent).toBe("");
    finishFonts();
    text = "Fresh after staged detach";
    const loaded = nextEvent(passage);
    document.body.append(passage);
    await loaded;
    expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe(text);
    expect(passage.shadowRoot!.textContent).not.toContain("Withdrawn staged text");
  } finally {
    finishFonts();
    Object.assign(document.fonts, { ready: Promise.resolve() });
  }
});

it("copies every token bible.css declares on :root, :host, with the same default", async (context) => {
  // A CDN outage says nothing about drift, so it skips instead of failing.
  const css = await fetch(BIBLE_CSS_STYLESHEET_URL)
    .then((response) => (response.ok ? response.text() : null))
    .catch(() => null);
  if (css === null) return context.skip(`Could not fetch ${BIBLE_CSS_STYLESHEET_URL}`);

  const rule = /:root,\s*:host\s*\{([^}]*)\}/.exec(css);
  expect(rule, "bible.css no longer has a :root, :host rule").not.toBeNull();
  const live = Object.fromEntries(
    rule![1]
      .split(";")
      .map((declaration) => declaration.trim())
      .filter(Boolean)
      .map((declaration) => {
        const colon = declaration.indexOf(":");
        return [declaration.slice(0, colon).trim().replace(/^--yv-/, ""), declaration.slice(colon + 1).trim()];
      }),
  );
  expect(BIBLE_TOKENS).toEqual(live);
});

it("renders publisher notes as labeled buttons outside the Scripture text", async () => {
  const { noteHtml } = await import("./providers");
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "notes", defaultVersionId: "notes", getPassage: async () => ({
    html: `His one and only${noteHtml("Note for John 3:16", "Or unique")} Son`,
    version: { id: "notes", title: "Notes", abbreviation: "N" }, attribution: "Owner",
  }) };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  // jsdom has no popover API; the popover itself is verified in a browser.
  const button = passage.shadowRoot!.querySelector<HTMLButtonElement>(".scripture-note-button")!;
  expect(button.getAttribute("aria-label")).toBe("Note for John 3:16");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(passage.shadowRoot!.querySelector('[role="note"]')?.textContent).toBe("Or unique");
});

it.each(["heading", "citation", "quote"])("links only the %s citation title to route.bible, without the version, and keeps the publisher's text and credit", async (layout) => {
  const passage = document.createElement("bible-sdk-passage");
  passage.setAttribute("reference", layout);
  passage.setAttribute("passage-id", "ROM.8.28-30");
  passage.setAttribute("bible-version-id", "edition");
  passage.bibleProvider = { id: "fixture", defaultVersionId: "edition", async getPassage() { return {
    html: '<p class="scripture-citation"><a class="scripture-route-link" href="https://publisher.example/">Publisher</a> words</p>',
    reference: "Romanos 8:28-30",
    version: { id: "edition", title: "Edition", abbreviation: "ED", language: "es" },
    attribution: "Edition", credit: { editionHtml: '<a href="https://publisher.example/rights">Edition</a>', providerHtml: "Source", inline: true },
  }; } };
  const loads = vi.fn();
  passage.addEventListener("scripture-load", loads);
  document.body.append(passage);
  const root = passage.shadowRoot!;
  await vi.waitFor(() => expect(loads).toHaveBeenCalledTimes(1));
  const titleLink = () => root.querySelector<HTMLAnchorElement>('[part="citation"] > [part="reference-link"]');
  // Absent means a plain title.
  expect(titleLink()).toBeNull();
  const publisher = root.querySelector('[part="text"]')!.innerHTML;
  const credit = root.querySelector('[part="attribution"]')!.innerHTML;

  passage.setAttribute("reference-link", "route.bible");
  const link = titleLink()!;
  expect(link.href).toBe("https://route.bible/rom.8.28-30");
  expect(link.target).toBe("_blank");
  expect(link.rel).toBe("noreferrer");
  expect(link.textContent).toBe("Romanos 8:28-30");
  expect(link.querySelector("bdi")?.lang).toBe("es");
  expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(link.getAttribute("aria-description")).toBe("Opens in a new tab");
  expect(root.querySelector('[part="citation"]')?.textContent).toBe("Romanos 8:28-30 ED");
  expect(root.querySelector('[part="text"]')!.innerHTML).toBe(publisher);
  expect(root.querySelector('[part="attribution"]')!.innerHTML).toBe(credit);

  passage.lang = "es";
  await vi.waitFor(() => expect(titleLink()?.getAttribute("aria-description")).toBe("Se abre en una pestaña nueva"));
  passage.setAttribute("reference-link", "none");
  expect(titleLink()).toBeNull();
  expect(root.querySelector('[part="citation"]')?.textContent).toBe("Romanos 8:28-30 ED");
  expect(loads).toHaveBeenCalledTimes(1);
});

it("renders cross-chapter readings without single-chapter link or sharing controls", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "helloao", defaultVersionId: "BSB", async getPassage() { return {
    html: '<sup class="scripture-verse-number">13</sup>Behold',
    version: { id: "BSB", title: "Berean Standard Bible", abbreviation: "BSB" },
    attribution: "Berean Standard Bible",
  }; } };
  passage.setAttribute("passage-id", "ISA.52.13-53.12");
  passage.setAttribute("reference-link", "route.bible");
  passage.setAttribute("verse-links", "");
  passage.setAttribute("share", "");
  const loaded = nextEvent(passage, "scripture-load");
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toContain("Behold");
  expect(passage.shadowRoot!.querySelector('bible-sdk-share, a[href^="https://route.bible/"]')).toBeNull();
});

it("renders a book introduction without route links, sharing, or audio", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "youversion", defaultVersionId: "3034", async getPassage() { return {
    html: "<p>Intro words.</p>",
    reference: "Introduction to Genesis",
    version: { id: "3034", title: "Test Bible", abbreviation: "TB" },
    attribution: "Notice",
  }; } };
  passage.setAttribute("passage-id", "GEN.INTRO");
  passage.setAttribute("reference-link", "route.bible");
  passage.setAttribute("share", "");
  passage.setAttribute("audio", "");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  const root = passage.shadowRoot!;
  expect(root.querySelector('[part="citation"]')?.textContent).toBe("Introduction to Genesis TB");
  expect(root.querySelector('[part="text"]')?.textContent).toContain("Intro words.");
  expect(root.querySelector('bible-sdk-share, a[href^="https://route.bible/"], bible-sdk-audio')).toBeNull();
  expect(passage.audio).toBeUndefined();
});

it("offers a valid single-chapter passage on route.bible after a loading failure unless reference-link is none", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "down", defaultVersionId: "down", async getPassage() { throw new Error("Outage"); } };
  passage.setAttribute("passage-id", "JHN.3.16-18");
  const failed = nextEvent(passage, "scripture-error");
  document.body.append(passage);
  await failed;
  const root = passage.shadowRoot!;
  const alternative = () => root.querySelector<HTMLAnchorElement>('[part="error-link"]');
  expect(root.querySelector('[role="alert"]')?.textContent).toContain("Check your connection");
  const link = alternative()!;
  expect(link.textContent).toBe("Open John 3:16-18 on route.bible");
  expect(link.href).toBe("https://route.bible/jhn.3.16-18");
  expect(link.target).toBe("_blank");
  expect(link.rel).toBe("noreferrer");
  expect(link.closest('[role="alert"]')).toBeNull();

  passage.lang = "ja";
  await vi.waitFor(() => expect(alternative()?.textContent).toBe("route.bible でJohn 3:16-18を開く"));
  expect(alternative()).toBe(link);
  expect(link.querySelector("bdi")?.lang).toBe("en");
  expect(link.getAttribute("aria-description")).toBe("新しいタブで開きます");
  passage.setAttribute("reference-link", "none");
  expect(alternative()).toBeNull();
  expect(root.querySelector('[role="alert"]')).not.toBeNull();
  passage.removeAttribute("reference-link");
  expect(alternative()?.href).toBe("https://route.bible/jhn.3.16-18");
});

it.each([
  ["a cross-chapter passage", "JHN.3.16-JHN.4.2", new Error("Outage")],
  ["a chapter range", "JHN.3-4", new Error("Outage")],
  ["a display name instead of a passage ID", "John 3:16", new Error("Outage")],
  ["an unparseable passage", "XYZ.1.1", new Error("Outage")],
  ["a passage the provider rejects as invalid", "JHN.3.16", new ScriptureError({ code: "invalid_reference", message: "No such verse." })],
])("offers no route.bible alternative for %s", async (_, passageId, error) => {
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "down", defaultVersionId: "down", async getPassage() { throw error; } };
  passage.setAttribute("passage-id", passageId);
  const failed = nextEvent(passage, "scripture-error");
  document.body.append(passage);
  await failed;
  expect(passage.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull();
  expect(passage.shadowRoot!.querySelector("a")).toBeNull();
});
