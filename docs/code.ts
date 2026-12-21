// <sensible-code> highlights its source once, so a new one replaces it each time.
export function showCode(target: string, language: string, lines: string[]) {
  const container = document.getElementById(target)!;
  const code = document.createElement("sensible-code");
  code.setAttribute("language", language);
  code.dataset.wrap = "true";
  if (container.dataset.toolbar) code.dataset.toolbar = container.dataset.toolbar;
  const source = document.createElement("textarea");
  source.readOnly = true;
  source.textContent = lines.join("\n");
  code.append(source);
  container.replaceChildren(code);
}
