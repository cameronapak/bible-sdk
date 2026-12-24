import { Schema as S } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { mountView } from "./views";

type Row = { label: string; detail: string };

function option<M>(h: Html.H<M>, { label, detail }: Row, id: string, i: number, passage: boolean, selected: boolean) {
  return h.li.attrs({ role: "option", part: "option", id: `${id}-${i}`, "data-index": String(i), "aria-selected": selected ? "true" : "false" })
    .children(passage ? h.bdi(label) : label, !detail ? null : passage
      ? h.span.class("si-passage-count").attr("part", "count").children(detail)
      : h.span.class("language-name").children(detail));
}

const Options = Html.component({
  name: "Options", model: S.Number, message: S.Literals(["ArrowDown", "ArrowUp"]),
  props: S.Struct({ id: S.String, passage: S.Boolean, empty: S.String, start: S.Number,
    rows: S.Array(S.Struct({ label: S.String, detail: S.String })) }),
}).make({
  init: $ => $.props.start,
  update: ($, key) => {
    const count = $.props.rows.length;
    const next = $.model + (key === "ArrowDown" ? 1 : -1);
    if (!$.props.passage) return Math.max(0, Math.min(count - 1, next));
    return next >= count ? -1 : next < -1 ? count - 1 : next;
  },
  view: (h, active) => {
    const { id, passage, rows, empty } = h.props;
    return h.ul.attr("role", "presentation").style({ display: "contents" }).children(
      ...rows.map((row, i) => h.lazy(option, row, id, i, passage, i === active)),
      !rows.length && empty ? h.li.attrs({ role: "option", part: "option", "aria-disabled": "true" }).children(empty) : null);
  },
});

export function options(list: HTMLElement, passage: boolean, rows: Row[], empty = "", start = -1) {
  const { root, close } = mountView(BrowserHost.mountEffect(Options, { id: list.id, rows, passage, empty, start }, list, { head: false }));
  const items = list.firstElementChild!.children;
  return {
    close,
    items,
    get active() { return root.model() ?? -1; },
    move(key: "ArrowDown" | "ArrowUp") {
      const previous = root.model()!;
      root.send(key);
      const index = root.model()!;
      // ARIA and Enter must see the same option before the microtask render.
      items[previous]?.setAttribute("aria-selected", "false");
      items[index]?.setAttribute("aria-selected", "true");
      return index;
    },
  };
}
