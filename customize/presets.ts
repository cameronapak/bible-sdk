export const presets = {
  Paper: {
    page: "#f3ecdc", background: "#fffbf2", text: "#37281b", muted: "#70583f", border: "#d9c9ad", link: "#805124",
    radius: 10, shadow: "0 10px 30px #70583f20", width: 380, size: 19, font: "Georgia, serif", line: "dotted",
  },
  Journal: {
    page: "#f7f8fa", background: "#ffffff", text: "#152e3d", muted: "#516572", border: "#9fb4bf", link: "#00635d",
    radius: 3, shadow: "none", width: 420, size: 17, font: "Arial, sans-serif", line: "solid",
  },
  Night: {
    page: "#101824", background: "#1c2a40", text: "#f5f8ff", muted: "#b3c7e2", border: "#3b506e", link: "#8fe7d3",
    radius: 22, shadow: "0 12px 40px #0004", width: 400, size: 20, font: "Georgia, serif", line: "solid",
  },
  Shadcn: {
    page: "#fafafa", background: "#ffffff", text: "#09090b", muted: "#71717a", border: "#e4e4e7", link: "#18181b",
    radius: 12, shadow: "0 1px 3px #0000001a, 0 1px 2px -1px #0000001a", width: 360, size: 16, font: "system-ui, sans-serif", line: "solid",
  },
};

export type Preset = keyof typeof presets;

export function presetButtons(onSelect: (name: Preset) => void) {
  const group = document.getElementById("presets")!;
  const buttons = (Object.keys(presets) as Preset[]).map(name => {
    const style = presets[name];
    const button = document.createElement("button");
    button.type = "button";
    button.value = name;
    const sample = document.createElement("span");
    sample.ariaHidden = "true";
    sample.textContent = "Aa";
    Object.assign(sample.style, { background: style.page, color: style.link, fontFamily: style.font });
    button.append(sample, name === "Shadcn" ? "shadcn" : name);
    button.onclick = () => onSelect(name);
    return button;
  });
  group.replaceChildren(...buttons);
  return (name: Preset) => {
    for (const button of buttons) button.ariaPressed = String(button.value === name);
  };
}

export function cardCss(value: (key: keyof typeof presets.Paper) => string | number, decoration = "currentColor", thickness = "1.5", offset = "0.2") {
  return `:root {
  --bible-sdk-link-color: ${value("link")};
  --bible-sdk-link-decoration-style: ${value("line")};
  --bible-sdk-link-decoration-color: ${decoration};
  --bible-sdk-link-decoration-thickness: ${thickness}px;
  --bible-sdk-link-underline-offset: ${offset}em;
  --bible-sdk-card-background: ${value("background")};
  --bible-sdk-card-color: ${value("text")};
  --bible-sdk-card-muted-color: ${value("muted")};
  --bible-sdk-card-border-color: ${value("border")};
  --bible-sdk-card-radius: ${value("radius")}px;
  --bible-sdk-card-shadow: ${value("shadow")};
  --bible-sdk-card-width: ${value("width")}px;
}
scripture-card {
  --bible-sdk-passage-font-family: ${value("font")};
  --bible-sdk-passage-font-size: ${value("size")}px;
}`;
}
