import { linkReferences, wrapReferences } from "@faith-tools/bible-sdk";

wrapReferences(document.body);
window.finder = linkReferences();
