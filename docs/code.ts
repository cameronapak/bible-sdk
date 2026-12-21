// <sensible-code> highlights its source once, so a new one replaces it each time.
export function showCode(target: string, language: string, lines: string[]) {
  const code = document.createElement("sensible-code");
  code.setAttribute("language", language);
  code.dataset.wrap = "true";
  const source = document.createElement("textarea");
  source.readOnly = true;
  source.textContent = lines.join("\n");
  code.append(source);
  document.getElementById(target)!.replaceChildren(code);
}
