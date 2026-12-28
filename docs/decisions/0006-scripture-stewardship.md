# 0006. Make responsible Scripture usage the easiest path

Status: accepted principle for text, audio and future Scripture resources.

**Make responsible Scripture access as easy as the provider and publisher intended. No easier, no harder.**

## Be a trustworthy guide to the authorities

Bible SDK explains what providers and publishers authorize. It cannot grant permission. Someone looking for a translation needs to know where to get it, whether the terms cover their project and what to do next.

1. **Be transparent.** Name the provider, resource and intended use. Cite the evidence for each claim and say when we reviewed it. A provider listing establishes availability, not a license for a particular app.
2. **Be humble.** Say what we could not confirm. Reserve “unavailable” and “prohibited” for explicit evidence. If sources disagree, show both and explain the conflict. Withhold only the use that lacks support.
3. **Be helpful.** Name the condition that matters and link to the provider or publisher who can resolve it. Tell developers what to check or request. Separate their obligations from the work the SDK does for them.
4. **Be accountable.** Give people a way to [report incorrect guidance](https://github.com/cameronapak/bible-sdk/issues/new) or contribute a correction. Ask for the provider, edition, disputed claim and a public source. Keep keys, private agreements and project details out of public reports. Correct the shared record and check every place that uses it.

For example, a translation may appear in a provider’s reading app without a public listing for developers. Say “developer availability unconfirmed” and link to the developer library. If the provider explicitly excludes that translation, explain the exclusion for that provider and point to any documented alternative.

## The CLI serves people and agents

**Make Scripture accessible from any terminal, to any person or agent, while honoring the people who made it available.**

People can read directly in a terminal. Scripts and agents can use the same commands without an interactive prompt. Neither path depends on a particular assistant or its memory. An agent can remember a preferred translation with permission, but it must check the intended use again before each lookup. An ordinary reading does not establish permission for AI processing.

## Credit and permission answer different questions

Readers should know who made a resource available. Developers should know what use the evidence supports, what remains unknown and which responsibilities belong to their app.

1. Always give credit, even when optional. Keep the publisher’s notice and links intact. When the notice is absent, credit the known resource and source without claiming ownership.
2. Never assume permission. Record the resource, use and terms reviewed. Treat missing, conflicting or expired evidence as unresolved. An explicit prohibition still applies.
3. Preserve the publisher’s intent. Keep formatting, notes, attribution, reporting and distribution conditions together through the data client, components and any offline copy.
4. Make permissions understandable. Explain the remaining steps and link to the controlling terms. A translation’s `getUsage()` result cannot authorize a recording, and streaming permission cannot authorize downloads.
5. Practice what we teach. Use examples whose use we can substantiate. Exercise the copied example, including credit changes when readers switch resources. Use synthetic fixtures for restricted cases.

## Respect the chain of permission

A copyright notice identifies a claim. A working endpoint establishes access. Neither establishes permission. Preserve credit even when optional, and never infer rights from the wording of an attribution. Consumers, including the CLI, should use the SDK’s decisions before fetching Scripture rather than maintain separate licensing rules.

**Trust is transitive within the scope of a documented agreement.** When a provider explicitly grants a use and communicates resource-level conditions, honor that grant and preserve those conditions. Do not require independent reconstruction of the underlying license. A streaming agreement can cover an entire catalog of recordings without granting downloads.

Missing optional metadata is not evidence of a restriction. Known contradictory evidence is not permission to proceed. For example, a provider may use one page for both credit and terms. Keep that link, name the edition and source, and display supplied notices and notes. If the publisher requires a specific statement that we cannot supply, withhold that use and explain what is missing. Record the evidence in the provider contract and revisit it when the provider resolves the discrepancy.

The complexity belongs in Bible SDK, not in every developer’s application. Apply shared terms once in the provider adapter. Ask developers only for information or actions specific to their agreement.

## Check the use being performed

**Trust the provider within its documented authority. Honor the resource’s individual conditions. Never require permission for an unrelated use simply because it is technically possible.**

Reading a credited passage does not require permission to train a model, install an offline library or republish the translation. `getUsage()` describes those uses independently. A blanket `display` permission would obscure differences between a terminal, a website and an AI tool. Instead, the adapter checks the provider agreement and edition evidence before a verified request and checks the response before releasing text. A condition matters when it applies to this operation. Meet it or withhold the passage and explain why.

**A condition is an obligation to satisfy.** An explicit permission check succeeds only when the SDK reports `allowed`. The CLI applies this rule to `usage --use` and every use named by `passage --require` before requesting a chapter. A `conditional` decision explains what needs review. It does not establish that the caller has met those conditions. Preserve license notes without interpreting prose or treating every note as a reading prohibition.

Ask for a fact only when it changes the decision. For an otherwise eligible noncommercial excerpt, the SDK asks for the purpose of this request before fetching a chapter. A terminal, a pipe and a cached chapter tell us nothing about that purpose. Never save the declaration or use it to override another condition.

The CLI keeps credit and links with the text in both terminal and JSON output. A terminal cannot establish that only a human will receive the result. If a provider prohibits AI processing, do not fetch that text through an agent-accessible command. An application sending passages to a model must establish permission for that use before retrieval. A successful reading does not authorize subsequent uses.

## What the audio audit established

On 2026-12-24 the three [AO Lab John 3 streams](https://bible.helloao.org/api/BSB/JHN/3.json) shared by BSB and AAB matched the publisher’s original [david](https://openbible.com/audio/david/BSB_43_Jhn_003_D.mp3), [hays](https://openbible.com/audio/hays/BSB_43_Jhn_003_H.mp3) and [souer](https://openbible.com/audio/souer/BSB_43_Jhn_003.mp3) downloads byte for byte. [Berean’s terms](https://berean.bible/terms.htm) put those recordings in the public domain. [AO Lab](https://bible.helloao.org/docs/terms.html) retains individual resource terms. The file comparison alone establishes nothing about replacements or other chapters.

[YouVersion](https://developers.youversion.com/api/audio-bibles) explicitly scopes its audio catalog to recordings the calling app can play. Accept a matching recording and playable chapter from the official API for in-app streaming without another declaration. Respect stricter app policies and [third-party rights](https://platform.youversion.com/terms) even if a notice is missing. [API.Bible audio](https://docs.api.bible/guides/audio-bibles/) requires special licensing. The host must handle [Section 7](https://api.bible/terms-and-conditions), including applicable copyright pages, publisher links and reporting. A component cannot verify a private agreement.

The player checks before loading media, including metadata. [AO Lab’s catalog mapping](https://github.com/HelloAOLab/bible-api/blob/main/packages/helloao-tools/generation/audio-translations.ts) and provider terms cover the hosted BSB readings for BSB and AAB across chapters.

## The provider authorizes the delivery

Resolve access with the recording, never through a second player setting. The adapter applies any narrower app restrictions to the actual chapter or section and returns the decision with that delivery. The shared runtime checks expiry, withdrawal and required credits and reporting. Both players and data clients use the same result. A separate inspection cannot authorize a later request. Unknown access keeps media unloaded without removing Scripture text or preventing recording discovery.

Verse timings guide navigation. Browser audio can continue while JavaScript stalls, so a timer cannot enforce a license boundary. The provider must authorize the entire delivered stream. If permission covers only an excerpt, use a provider-authorized section stream that physically contains only that excerpt. Otherwise withhold playback. Permission to stream does not imply permission to edit or redistribute a recording.
