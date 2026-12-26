#!/usr/bin/env node
import { createRequire } from "node:module";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { createScriptureClient, findReferences, scripture, validatePassageId, type VersionUsage } from "@faith-tools/bible-sdk/data/effect";
import { createAOLabProvider } from "@faith-tools/bible-sdk/providers/ao-lab";
import { Console, Effect, Option } from "effect";
import { Argument, CliConfig, CliError, CliOutput, Command, Flag, GlobalFlag, Primitive } from "effect/cli";

// One invocation per process. A parse error can occur before Effect reaches this flag.
let parsedJson: boolean | undefined;
const json = Flag.Boolean("json").pipe(
  Flag.withDefault(false),
  Flag.mapEffect(value => Effect.sync(() => parsedJson = value)),
  Flag.withDescription("Write one JSON object."),
);
const edition = Flag.String("edition").pipe(Flag.withDefault("BSB"), Flag.withDescription("Exact AO Lab edition ID."));
const uses = ["commercial", "offline", "cache", "ai.prompt", "ai.training", "redistribution"] as const;

function inspect(report: VersionUsage) {
  const decisions = { commercial: report.commercial, offline: report.offline, cache: report.cache,
    "ai.prompt": report.ai.prompt, "ai.training": report.ai.training,
    redistribution: report.redistribution ?? { status: "unknown", reason: "Sharing unchanged text has not been confirmed." } };
  const blockers = uses.filter(key => decisions[key].status !== "allowed").map(key => `${key}: ${decisions[key].status}`);
  if (report.reporting.kind !== "none") blockers.push(`reporting: ${report.reporting.kind}`);
  if (report.cache.followResponseHeaders || report.cache.refreshWithinDays !== undefined) blockers.push("cache controls required");
  return { decisions, blockers };
}

// Strip terminal controls from human output, without changing the structured data.
function print(command: string, asJson: boolean, data: unknown, lines: string[]) {
  return Console.log(asJson ? JSON.stringify({ schemaVersion: 1, command, data })
    : lines.join("\n").replace(/[^\P{Cc}\n\t]/gu, ""));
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
  const { decisions, blockers } = inspect(report);
  const selected = Option.getOrUndefined(use);
  const { provider, sources, attribution, reporting, privacy, reviewedAt } = report;
  const data = selected ? { provider, edition, use: selected, ...decisions[selected], sources, attribution, reporting, privacy, reviewedAt }
    : { ...report, redistribution: decisions.redistribution, cliPassage: { available: !blockers.length, blockers } };
  yield* print("usage", json, data, [
    `${report.version.title} (${edition}) · AO Lab`, "",
    ...(selected ? [selected] : uses).map(key => `${key}  ${decisions[key].status}  ${decisions[key].reason}`), "",
    ...(selected ? [] : [`CLI passage: ${blockers.length ? "blocked" : "available"}`, ""]),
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

const passage = Command.make("passage", { reference: Argument.String("reference"), edition, json },
  Effect.fn(function*({ reference, edition, json }) {
    const input = reference.trim();
    const [match] = findReferences(input);
    // Only normalize a complete match. The SDK validates USFM IDs and ranges.
    const parsed = match?.text === input ? match.passage : undefined;
    const passageId = parsed?.end && parsed.start.book === parsed.end.book
      ? parsed.canonical.replace(`-${parsed.end.book}.`, "-")
      : parsed?.canonical ?? input;
    yield* validatePassageId(passageId).pipe(Effect.mapError(() => ({ code: "invalid_reference" as const })));
    const usage = yield* scripture.getUsage({ versionId: edition });
    const { blockers } = inspect(usage);
    if (blockers.length) {
      return yield* Effect.fail({ code: "usage_blocked" as const, blockers, edition });
    }
    const result = yield* scripture.getPassage({ versionId: edition, passageId });
    const { provider, source, requestedPassageId, version, text, attribution, licenses, display, instructions, numbering } = result;
    if (provider !== usage.provider || version.id !== edition || source.versionId !== edition || requestedPassageId !== passageId
      || (!json && /[^\P{Cc}\n\t]/u.test(text))
      || result.reporting || result.cache || result.sourceLimitations?.some(l => l.appliesToRequest)
      || instructions.some(i => i.level === "required" && !["display-attribution", "preserve-scripture", "verify-license"].includes(i.code))) {
      return yield* Effect.fail({ code: "passage_withheld" as const });
    }
    yield* print("passage", json, {
      provider, source, requestedPassageId, passageId: result.passageId, reference: result.reference, version, text,
      attribution, licenses, display, instructions, numbering, sourceLimitations: result.sourceLimitations, usage,
    }, [
      `${result.reference} · ${version.title} (${edition})`, "", text, "", attribution.text,
      ...new Set(attribution.urls.filter(url => !attribution.text.split(/\s+/).includes(url))),
      ...instructions.filter(i => i.level === "notice").map(i => i.text),
    ]);
  })).pipe(Command.withDescription("Read one reference or USFM ID with credit. The SDK checks permissions first."),
    Command.withExamples([{ command: 'bible-sdk passage "John 3:16"' }, { command: "bible-sdk passage ROM.8.28-30 --edition AAB" }]));

const cli = Command.make("bible-sdk").pipe(
  Command.withDescription("Explore AO Lab editions and their terms. No key required. Listing an edition does not grant permission."),
  Command.withSubcommands([versions, usage, books, chapters, passage]),
  Command.withExamples([{ command: 'bible-sdk passage "John 3:16"' }, { command: "bible-sdk versions --language en" }, { command: "bible-sdk usage BSB --use ai.prompt --json" }]),
);

const args = process.argv.slice(2);
const printError = Effect.fnUntraced(function*(code: string, message: string) {
  let asJson = parsedJson;
  if (asJson === undefined) {
    const flags = args.slice(0, args.includes("--") ? args.indexOf("--") : args.length);
    const i = flags.findIndex(arg => arg === "--json" || arg.startsWith("--json="));
    if (i >= 0) {
      const bare = flags[i] === "--json";
      const value = bare ? flags[i + 1] ?? "true" : flags[i].slice(7);
      asJson = yield* Primitive.Boolean.parse(value).pipe(Effect.orElseSucceed(() => bare));
    }
  }
  yield* Console.error(asJson ? JSON.stringify({ schemaVersion: 1, error: { code, message } }) : message);
});

const { version } = createRequire(import.meta.url)("../package.json");
const provider = createAOLabProvider({ requireRedistribution: true });
const program = Command.runWith(cli, { version })(args.length ? args : ["--help"]).pipe(
  Effect.provide(createScriptureClient({ provider }).layer),
  Effect.provide(CliConfig.layer({ builtIns: [GlobalFlag.Help, GlobalFlag.Version] })),
  Effect.provide(CliOutput.layerPresenter({
    present: event => event._tag === "InvalidInvocation" ? Effect.void : CliOutput.defaultPresenter.present(event),
  })),
  Effect.catch(error => {
    const code = CliError.isCliError(error) ? "invalid_arguments" : error.code;
    const invalid = code === "invalid_arguments" || code === "invalid_reference";
    const blocked = code === "usage_blocked" || code === "passage_withheld";
    process.exitCode = invalid ? 2 : blocked ? 3 : 4;
    const message = "blockers" in error ? [
      `Cannot print this edition (${error.blockers.join(", ")}).`,
      "No Scripture was requested.",
      `Review the terms: bible-sdk usage ${/^[a-z0-9][a-z0-9_-]*$/i.test(error.edition) ? error.edition : "<edition>"}`,
    ].join("\n")
      : code === "passage_withheld" || (args[0] === "passage" && code === "invalid_response") ? "Could not verify the response. No Scripture was printed."
      : code === "invalid_reference" ? 'Check the reference. Try "John 3:16" or JHN.3.16 for a passage, or JHN for a book.'
      : invalid ? "Invalid arguments. Run bible-sdk --help."
      : code === "unavailable" ? "Check the edition or book ID with bible-sdk versions or bible-sdk books."
      : `Could not retrieve AO Lab data (${code}).`;
    return printError(code, message);
  }),
  Effect.catchDefect(() => {
    process.exitCode = 1;
    return printError("unexpected", "The command failed unexpectedly.");
  }),
  Effect.provide(NodeServices.layer),
);
NodeRuntime.runMain(program, { disableErrorReporting: true });
