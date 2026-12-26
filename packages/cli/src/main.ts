#!/usr/bin/env node
import { createRequire } from "node:module";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { createScriptureClient, scripture } from "@faith-tools/bible-sdk/data/effect";
import { createAOLabProvider } from "@faith-tools/bible-sdk/providers/ao-lab";
import { Console, Effect, Option } from "effect";
import { Argument, CliConfig, CliError, CliOutput, Command, Flag, GlobalFlag } from "effect/cli";

const json = Flag.Boolean("json").pipe(Flag.withDefault(false), Flag.withDescription("Write one JSON object."));
const edition = Flag.String("edition").pipe(Flag.withDefault("BSB"), Flag.withDescription("Exact AO Lab edition ID."));
const uses = ["commercial", "offline", "cache", "ai.prompt", "ai.training"] as const;

// Strip terminal controls from human output, without changing the structured data.
function print(command: string, asJson: boolean, data: unknown, lines: string[]) {
  return Console.log(asJson ? JSON.stringify({ schemaVersion: 1, command, data })
    : lines.join("\n").replace(/[^\P{Cc}\n]/gu, ""));
}

const versions = Command.make("versions", {
  query: Argument.String("query").pipe(Argument.withDefault("")),
  language: Flag.String("language").pipe(Flag.optional), json,
}, Effect.fn(function*({ query, language, json }) {
  const items = (yield* scripture.listVersions()).filter(v =>
    (Option.isNone(language) || v.language === language.value.toLowerCase()) &&
    [v.id, v.title, v.abbreviation, v.languageName].some(s => s?.toLowerCase().includes(query.toLowerCase())));
  yield* print("versions", json, { provider: "helloao", versions: items }, [
    "AO Lab · Free Use Bible API", "",
    ...items.map(v => `${v.id}  ${v.title}  ${v.languageName ?? v.language ?? ""}`), "",
    items.length ? "Check terms with bible-sdk usage <edition>." : "No matching editions.",
  ]);
})).pipe(Command.withDescription("Find editions by name, ID or language."));

const usage = Command.make("usage", {
  edition: Argument.String("edition"), use: Flag.Literals("use", uses).pipe(Flag.optional), json,
}, Effect.fn(function*({ edition, use, json }) {
  const report = yield* scripture.getUsage({ versionId: edition });
  const decisions = { commercial: report.commercial, offline: report.offline, cache: report.cache,
    "ai.prompt": report.ai.prompt, "ai.training": report.ai.training };
  const selected = Option.getOrUndefined(use);
  const { provider, sources, attribution, reporting, privacy, reviewedAt } = report;
  const data = selected ? { provider, edition, use: selected, ...decisions[selected], sources, attribution, reporting, privacy, reviewedAt } : report;
  yield* print("usage", json, data, [
    `${report.version.title} (${edition}) · AO Lab`, "",
    ...(selected ? [selected] : uses).map(key => `${key}  ${decisions[key].status}  ${decisions[key].reason}`), "",
    `Attribution: ${attribution}`, `Reporting: ${reporting.text}`, `Privacy: ${privacy}`, "",
    ...sources.map(s => `${s.label}: ${s.url}`), `Reviewed ${reviewedAt}`,
  ]);
  if (selected && decisions[selected].status !== "allowed") process.exitCode = 3;
})).pipe(Command.withDescription("Check terms without requesting Scripture. With --use, exit 3 unless allowed."));

const books = Command.make("books", { edition, json }, Effect.fn(function*({ edition, json }) {
  const items = yield* scripture.listBooks({ versionId: edition });
  yield* print("books", json, { provider: "helloao", edition, books: items },
    [`${edition} · AO Lab`, "", ...items.map(b => `${b.id}  ${b.title}`)]);
})).pipe(Command.withDescription("List book IDs and names."));

const chapters = Command.make("chapters", { book: Argument.String("book"), edition, json },
  Effect.fn(function*({ book, edition, json }) {
    const items = yield* scripture.listChapters({ versionId: edition, bookId: book });
    yield* print("chapters", json, { provider: "helloao", edition, book, chapters: items },
      [`${edition} · AO Lab`, "", ...items.map(c => c.passageId)]);
  })).pipe(Command.withDescription("List chapter IDs for a book such as JHN."));

const cli = Command.make("bible-sdk").pipe(
  Command.withDescription("Explore AO Lab editions and their terms. No key required. Listing an edition does not grant permission."),
  Command.withSubcommands([versions, usage, books, chapters]),
  Command.withExamples([{ command: "bible-sdk versions --language en" }, { command: "bible-sdk usage BSB --use ai.prompt --json" }]),
);

const args = process.argv.slice(2);
const { version } = createRequire(import.meta.url)("../package.json");
// Supplying the hosted endpoint explicitly also rejects redirects on books.json.
const provider = createAOLabProvider({ baseUrl: "https://bible.helloao.org/api" });
const program = Command.runWith(cli, { version })(args.length ? args : ["--help"]).pipe(
  Effect.provide(createScriptureClient({ provider }).layer),
  Effect.provide(CliConfig.layer({ builtIns: [GlobalFlag.Help, GlobalFlag.Version] })),
  Effect.provide(CliOutput.layerPresenter({
    present: event => event._tag === "InvalidInvocation" ? Effect.void : CliOutput.defaultPresenter.present(event),
  })),
  Effect.provide(NodeServices.layer),
  Effect.catch(error => {
    const code = CliError.isCliError(error) ? "invalid_arguments" : error.code;
    const invalid = code === "invalid_arguments" || code === "invalid_reference";
    process.exitCode = invalid ? 2 : 4;
    const message = invalid ? "Invalid arguments. Run bible-sdk --help."
      : code === "unavailable" ? "Check the edition or book ID with bible-sdk versions or bible-sdk books."
      : `Could not retrieve AO Lab metadata (${code}).`;
    return Console.error(args.includes("--json") ? JSON.stringify({ schemaVersion: 1, error: { code, message } }) : message);
  }),
);
NodeRuntime.runMain(program, { disableErrorReporting: true });
