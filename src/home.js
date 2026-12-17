import "@faith-tools/sensible-ui/code";

// The old single-page manual was linked directly from bookmarks and README examples.
function followHash() {
  const id = location.hash.slice(1);
  if (id && !document.getElementById(id) && id !== "top") {
    location.replace(`/docs/${location.search}${location.hash}`);
  }
  if (id === "agents") document.querySelector("#agents").open = true;
}
followHash();
window.addEventListener("hashchange", followHash);
document.querySelector('a[href="#agents"]').onclick = () => (document.querySelector("#agents").open = true);

const scheme = matchMedia("(prefers-color-scheme: dark)");
scheme.onchange = () => document.documentElement.classList.toggle("dark", scheme.matches);
document.querySelector("#theme").onclick = () => document.documentElement.classList.toggle("dark");

// Draw the engraved landscape with the current theme's ink and paper colors.
let drawing = '<circle cx="310" cy="80" r="33" fill="currentColor"/>';
for (let i = 0; i < 72; i++) {
  const length = i % 2 ? 57 : 48;
  drawing += `<path d="M349 80h${length}" transform="rotate(${i * 5} 310 80)" stroke="currentColor" opacity=".48" stroke-width=".65"/>`;
}
for (let j = 0; j < 4; j++) {
  const hills = [
    "M0 120 Q70 40 155 85 T330 102 T510 60",
    "M0 92 Q84 67 186 111 T384 105 T510 92",
    "M0 166 Q110 92 264 132 T510 105",
    "M0 127 Q100 132 200 164 T510 139",
  ][j];
  drawing += `<path d="${hills}V250H0Z" fill="var(--background)"/>`;
  for (let k = 0; k < 38; k++)
    drawing += `<path d="${hills}" transform="translate(0 ${k * 3.35})" stroke="currentColor" stroke-width="${0.6 + j * 0.32}" opacity="${0.44 + j * 0.17}"/>`;
}
document.querySelector("#hills").innerHTML =
  drawing + '<path fill="var(--background)" d="M292 123C160 164 424 140 215 225H305C440 135 200 159 292 123Z"/>';

for (const group of document.querySelectorAll(".choices")) {
  for (const [value, label] of [
    ["ao-lab", "AO Lab"],
    ["bible-api", "bible-api.com"],
  ]) {
    const button = document.createElement("button");
    button.textContent = label;
    button.value = value;
    button.dataset.variant = "ghost";
    button.ariaPressed = String(value === "ao-lab");
    button.onclick = () => {
      for (const control of document.querySelectorAll(".choices button"))
        control.ariaPressed = String(control.value === value);
      for (const sample of document.querySelectorAll("[data-sample]"))
        sample.hidden = sample.dataset.sample !== value;
    };
    group.append(button);
  }
}

const filters = document.querySelectorAll("[data-filter]");
for (const button of filters) {
  button.dataset.variant = "ghost";
  button.onclick = () => {
    const filter = button.dataset.filter;
    for (const control of filters) control.ariaPressed = String(control === button);
    for (const row of document.querySelectorAll("#comparison .grid")) {
      const offline = row.querySelector('[data-key="Offline"]');
      row.hidden = filter === "offline" ? !offline : filter === "keyless" && !row.hasAttribute("data-keyless");
      if (offline) {
        offline.hidden = filter !== "offline";
        row.querySelector('[data-key="Storage"]').hidden = !offline.hidden;
      }
    }
    document.querySelector("#caveat").textContent =
      filter === "offline"
        ? "Offline permission depends on the edition. A self-hosted server must still be reachable. Privacy notes cover hosted services."
        : "Hosted providers see network details such as IP addresses. Offline reading requires local data and edition permission.";
  };
}

const message = document.querySelector("output");
let timer;
for (const button of document.querySelectorAll("[data-copy]")) {
  button.onclick = async () => {
    const source = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.innerText);
      message.textContent = "Copied";
    } catch {
      window.getSelection().selectAllChildren(source);
      message.textContent = "Selected. Copy manually.";
    }
    clearTimeout(timer);
    timer = setTimeout(() => (message.textContent = ""), 2000);
  };
}
