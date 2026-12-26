# 0006. Make responsible Scripture usage the easiest path

Status: accepted principle for text, audio and future Scripture resources.

## Credit and permission answer different questions

Readers should know who made a resource available. Developers should know what use the evidence supports, what remains unknown and which responsibilities belong to their app.

1. Always give credit, even when optional. Keep the publisher’s notice and links intact. When the notice is absent, credit the known resource and source without claiming ownership.
2. Never assume permission. Record the resource, use and terms reviewed. Treat missing, conflicting or expired evidence as unresolved. An explicit prohibition still applies.
3. Preserve the publisher’s intent. Keep formatting, notes, attribution, reporting and distribution conditions together through the data client, components and any offline copy.
4. Make permissions understandable. Explain the remaining steps and link to the controlling terms. A translation’s `getUsage()` result cannot authorize a recording, and streaming permission cannot authorize downloads.
5. Practice what we teach. Use examples whose use we can substantiate. Exercise the copied example, including credit changes when readers switch resources. Use synthetic fixtures for restricted cases.

## Respect the chain of permission

**Bible SDK should communicate the permissions a provider establishes, preserve the conditions that accompany them, and make uncertainty explicit. It shouldn't attempt to become a licensing authority itself.**

A copyright notice identifies a claim. A working endpoint establishes access. Neither establishes permission. Preserve credit even when optional, and never infer rights from the wording of an attribution. Consumers, including a future CLI, should use the SDK’s decisions before fetching Scripture rather than maintain separate licensing rules.

A valid provider agreement can establish permission for an entire catalog. If it covers the app and the intended use, honor its conditions and exclusions without requiring separate publisher approval for every recording. If it covers text alone, audio rights remain unresolved. Access to a catalog alone establishes neither right.

The complexity belongs in Bible SDK, not in every developer’s application. Apply shared terms once in the provider adapter. Ask developers only for information or actions specific to their agreement.

## What the audio audit established

On 2026-12-24 the three [AO Lab John 3 streams](https://bible.helloao.org/api/BSB/JHN/3.json) shared by BSB and AAB matched the publisher’s original [david](https://openbible.com/audio/david/BSB_43_Jhn_003_D.mp3), [hays](https://openbible.com/audio/hays/BSB_43_Jhn_003_H.mp3) and [souer](https://openbible.com/audio/souer/BSB_43_Jhn_003.mp3) downloads byte for byte. [Berean’s terms](https://berean.bible/terms.htm) put those recordings in the public domain. [AO Lab](https://bible.helloao.org/docs/terms.html) retains individual resource terms. The file comparison alone establishes nothing about replacements or other chapters.

[YouVersion](https://developers.youversion.com/api/audio-bibles) explicitly scopes its audio catalog to recordings the calling app can play. Accept a matching recording and playable chapter from the official API for in-app streaming without another declaration. Respect stricter app policies and [third-party rights](https://platform.youversion.com/terms) even if a notice is missing. [API.Bible audio](https://docs.api.bible/guides/audio-bibles/) requires special licensing. The host must handle [Section 7](https://api.bible/terms-and-conditions), including applicable copyright pages, publisher links and reporting. A component cannot verify a private agreement.

The player checks before loading media, including metadata. [AO Lab’s catalog mapping](https://github.com/HelloAOLab/bible-api/blob/main/packages/helloao-tools/generation/audio-translations.ts) and provider terms cover the hosted BSB readings for BSB and AAB across chapters.

## The provider authorizes the delivery

Resolve access with the recording, never through a second player setting. The adapter applies any narrower app restrictions to the actual chapter or section and returns the decision with that delivery. The shared runtime checks expiry, withdrawal and required credits and reporting. Both players and data clients use the same result. A separate inspection cannot authorize a later request. Unknown access keeps media unloaded without removing Scripture text or preventing recording discovery.

Verse timings guide navigation. Browser audio can continue while JavaScript stalls, so a timer cannot enforce a license boundary. The provider must authorize the entire delivered stream. If permission covers only an excerpt, use a provider-authorized section stream that physically contains only that excerpt. Otherwise withhold playback. Permission to stream does not imply permission to edit or redistribute a recording.
