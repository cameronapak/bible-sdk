# Bible SDK site design

Let people read a passage, try a control and copy a working example. Keep the **site shell** recognizable while they experiment. The header, navigation, settings, notices and code toolbar belong to Bible SDK. Only the embedded example and the code that reproduces it take on the visitor’s choices.

## Start with the closest working example

- [Home](https://bible-sdk.com/) sets the identity: the open book, warm neutrals, tight Geist headings and generous space around Scripture. The sunrise belongs to the homepage. Keep the translation and provider credit below the passage wherever it appears. [Markup](index.html) · [Styles](src/home.css)
- [Bible references](https://bible-sdk.com/docs/references/) shows how to teach a feature. Put a short instruction next to a working example, group its controls on one surface and follow it with copyable code. Use the docs sidebar for navigation. [Markup](docs/index.html) · [Styles](src/demo.css)
- [Explorer](https://bible-sdk.com/playground/#components) shows how to fit more controls beside a preview. Its compact header and separate Inspect pane keep the example in reach. Use that density for tools, not as the default for reading. [Markup](playground/index.html) · [Styles](playground/style.css) · [Preview and exported HTML](playground/components.ts)

## Link Scripture through route.bible

In editorial prose, write Bible references as plain text and scope `scriptureInline()` to the article, as on [Why](why/index.html). It opens Scripture cards and generates route.bible links. For hand-written passage links, use `https://route.bible/` with a lowercase passage ID, such as `https://route.bible/eph.4.12-13`. Keep translation and provider credits linked to their own sources.

## Use Hugeicons Free for interface icons

- Use [Hugeicons Free](https://github.com/hugeicons/hugeicons) for new interface icons. Keep the Bible SDK book mark and original editorial illustrations distinct from UI icons.
- Reuse `arrow-up-right-01` for links that open in a new tab. Follow the [homepage footer](index.html): use inline SVG with `currentColor`, hide the icon from assistive technology and announce the new tab in the link’s accessible name.
- Keep the Hugeicons MIT notice in [third-party notices](THIRD_PARTY_NOTICES.md).

## Editorial illustrations look like one-color engravings

Give each story its own subject. On [Home](index.html), the winding path echoes Psalm 119:105. In the [translation permissions guide](permissions/index.html), a branch grows from an open book. The hills and the pages use the same sweeping lines. Save this treatment for a page opening where the picture helps tell the story. In docs and tools, give that space to the working example.

- Draw with the page’s ink and paper. Use `currentColor` for strokes and solid shapes, and `var(--background)` for cutouts. Let the page show through instead of adding a panel, gradient or shadow.
- Start with one silhouette people can recognize at phone size. Repeat curved contours to suggest depth, using fine, light lines in the distance and heavier lines up front. Leave room between them. A small solid shape, like the sun or leaves, gives the eye somewhere to land.
- Set the drawing beside a tight Geist heading on wide screens and below the introduction on phones. Keep the composition wide, roughly 2:1, with breathing room around it. Keep words and credits in HTML.
- Use an inline SVG with a `viewBox` so the artwork follows the theme. Mark decorative art `aria-hidden="true"`. For repeated lines, see `Hills` and `Pages` in [the site renderer](scripts/site.ts). Both draw the contours at build time.

Compare the illustration with Home at 390px and desktop width in both themes. Can you still distinguish the fine lines, the open space and the subject? If lines merge into a gray patch, simplify the drawing before making it larger.

## Reuse the shell before styling a page

1. Start with native HTML and the [Sensible UI](https://sensibleui.com/) imports in the closest example. Check `node_modules/@faith-tools/sensible-ui/skills/using-sensible-ui/SKILL.md` after `pnpm install` for the installed version’s variants. The online gallery can be ahead of the package here.
2. Import [site.css](src/site.css) after the library. It owns Geist, light and `.dark` colors, button motion and code toolbar overrides. Use `--background` and `--foreground` for the page, `--sheet` for a raised surface, `--sub` for supporting text and `--tint` for quiet emphasis. Give the group one edge or shadow; avoid a card around every field.
3. Reuse labeled fields, pill actions and the ghost theme button. For related choices, see [segmented.css](src/segmented.css) in docs and Explorer. Preserve `aria-pressed` for toggle buttons and `aria-selected` plus keyboard navigation for tabs. Styling alone supplies neither behavior.
4. Keep a one-page exception in its page stylesheet. When another page needs it, check the installed library again before sharing local CSS. Record the task that needs the exception and link its working example here if it becomes a precedent.

Scope preview colors and `--bible-sdk-*` properties to the sample, including any legacy `--scripture-*` fallbacks. A visitor choosing Paper should still recognize the controls in dark mode. Published components must work on someone else’s page without Sensible UI or our site styles.

## Check a new page against its example

Run `pnpm check`. The [site checks](scripts/check-tree-shaking.mjs) look for the shared sheet color and a labeled theme button on each built sitemap page. They cannot tell whether a page overrides the theme or whether its controls work.

- Compare the same task with the closest example at desktop width and 390px in light and dark modes. Check `document.documentElement.scrollWidth === window.innerWidth`, including with the longest option selected.
- Tab through the controls. Check visible focus and selection, open and dismiss any menu, and confirm focus returns to the trigger. Try reduced motion. For requests, check loading, failure and retry without losing the selection or moving the controls.
- For a preview, change **Colors** from Page to Paper and **Size** from 20px to 28px in Explorer or make equivalent changes on the new page. Check the passage and copied HTML both change. Compare the header, fields and Copy button before and after: their type, colors and focus treatment should stay the same.
- In review, name the example you followed, show the changed states and explain any intentional difference.
