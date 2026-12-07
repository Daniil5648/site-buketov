import { copy, sectionIds } from "./data.js";
import { qrSvg } from "./qr.js";
import { initLive } from "./live/viewer.js";

const root = document.documentElement;
const body = document.body;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const languageButtons = [...document.querySelectorAll("[data-language]")];
const themeButtons = [...document.querySelectorAll("[data-theme-toggle]")];
const sceneToggleButtons = [...document.querySelectorAll("[data-scene-toggle]")];
const menuButton = document.querySelector("[data-menu-toggle]");
const mainNav = document.querySelector("#mainnav");
const topbar = document.querySelector("#topbar");
const progress = document.querySelector("#scrollProgress");
const networkScenes = [];
let heroSceneRef = null;

function readAccent(name, fallback) {
  const value = getComputedStyle(root).getPropertyValue(name).trim();
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) return fallback;
  const number = parseInt(match[1], 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

const rgba = ([r, g, b], alpha) => `rgba(${r},${g},${b},${alpha})`;
const lighten = ([r, g, b], amount) => [r, g, b].map((channel) => Math.round(channel + (255 - channel) * amount));

let scenePaused = reducedMotion.matches;

function readPreference(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch (error) {
    return fallback;
  }
}

function savePreference(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    return;
  }
}

let locale = readPreference("po-language", "ru");
if (!copy[locale]) locale = "ru";

function currentText(key) {
  return copy[locale]?.[key] ?? copy.ru[key] ?? key;
}

function renderHeroTitle() {
  const title = document.querySelector(".hero-title");
  if (!title) return;

  const labels = [];
  title.querySelectorAll("[data-hero-line]").forEach((line) => {
    const text = currentText(line.dataset.i18n);
    labels.push(text);
    line.textContent = text;
    line.removeAttribute("aria-hidden");
  });
  title.setAttribute("aria-label", labels.join(" "));
}

function updateControlLabels() {
  const isDark = root.dataset.theme === "dark";
  themeButtons.forEach((button) => {
    button.setAttribute("aria-label", currentText(isDark ? "themeLight" : "themeDark"));
    button.setAttribute("aria-pressed", String(isDark));
  });

  if (menuButton) {
    const isOpen = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-label", currentText(isOpen ? "menuClose" : "menuOpen"));
    const label = menuButton.querySelector(".menu-toggle__text");
    if (label) label.textContent = currentText("menuLabel");
  }

  sceneToggleButtons.forEach((button) => {
    const label = currentText(scenePaused ? "scenePlay" : "scenePause");
    button.textContent = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(scenePaused));
  });

}

function applyLanguage(nextLocale) {
  locale = copy[nextLocale] ? nextLocale : "ru";
  root.lang = locale;
  root.dataset.locale = locale;

  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = currentText(element.dataset.i18n);
  });

  document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
    element.setAttribute("aria-label", currentText(element.dataset.i18nAria));
  });

  languageButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.language === locale));
  });

  document.title = currentText(body.dataset.page === "speech" ? "speechDocumentTitle" : "documentTitle");
  renderHeroTitle();
  updateControlLabels();
  savePreference("po-language", locale);
  document.dispatchEvent(new CustomEvent("po:languagechange"));
}

languageButtons.forEach((button) => {
  button.addEventListener("click", () => applyLanguage(button.dataset.language));
});

function applyTheme(theme, shouldSave = true) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  root.dataset.theme = nextTheme;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    const isSpeech = body.dataset.page === "speech";
    themeMeta.content = nextTheme === "dark" ? "#04101d" : isSpeech ? "#f6efe1" : "#04101d";
  }
  updateControlLabels();
  if (shouldSave) savePreference("po-theme", nextTheme);
  document.dispatchEvent(new CustomEvent("po:themechange"));
}

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    applyTheme(root.dataset.theme === "dark" ? "light" : "dark");
  });
});

function setMenu(open, returnFocus = false) {
  if (!menuButton || !topbar) return;
  menuButton.setAttribute("aria-expanded", String(open));
  topbar.classList.toggle("menu-open", open);
  body.classList.toggle("menu-locked", open);
  updateControlLabels();
  if (returnFocus) menuButton.focus();
}

if (menuButton && mainNav) {
  menuButton.addEventListener("click", () => {
    setMenu(menuButton.getAttribute("aria-expanded") !== "true");
  });

  mainNav.addEventListener("click", (event) => {
    if (event.target.closest("a")) setMenu(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
      setMenu(false, true);
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (menuButton.getAttribute("aria-expanded") === "true" && !topbar.contains(event.target)) {
      setMenu(false);
    }
  });

  const desktopQuery = window.matchMedia("(min-width: 1241px)");
  desktopQuery.addEventListener("change", (event) => {
    if (event.matches) setMenu(false);
  });
}

let scrollFrame = 0;
let pageSections = [];

function updateScrollState() {
  scrollFrame = 0;
  const y = window.scrollY;
  if (topbar && topbar.classList.contains("topbar--overlay")) {
    topbar.classList.toggle("is-scrolled", y > 40);
  }

  if (progress) {
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    progress.style.transform = `scaleX(${Math.min(1, y / scrollable)})`;
  }
  updateActiveSection(y);
}

window.addEventListener("scroll", () => {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollState);
}, { passive: true });

updateScrollState();

function setActiveSection(id) {
  document.querySelectorAll("[data-section-link]").forEach((link) => {
    const active = link.getAttribute("href") === `#${id}`;
    if (active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}

function updateActiveSection(scrollY = window.scrollY) {
  if (!pageSections.length) return;
  const marker = scrollY + (topbar?.offsetHeight || 0) + Math.min(window.innerHeight * 0.25, 220);
  let current = pageSections[0];
  pageSections.forEach((section) => {
    if (section.offsetTop <= marker) current = section;
  });
  setActiveSection(current.id);
}

pageSections = sectionIds
  .map((id) => document.getElementById(id))
  .filter(Boolean);

if (pageSections.length) {
  updateActiveSection();
}

function initLoader() {
  const loader = document.querySelector("#loader");
  if (!loader) return;

  let hidden = false;
  const hide = () => {
    if (hidden) return;
    hidden = true;
    loader.classList.add("is-hidden");
    loader.setAttribute("aria-hidden", "true");
  };

  if (reducedMotion.matches) {
    hide();
    return;
  }

  if (document.readyState === "complete") requestAnimationFrame(hide);
  else window.addEventListener("load", () => requestAnimationFrame(hide), { once: true });
  window.setTimeout(hide, 3500);
}

function initReveals() {
  const revealItems = [...document.querySelectorAll("[data-reveal]")];
  if (!revealItems.length) return;

  if (reducedMotion.matches || !("IntersectionObserver" in window)) {
    revealItems.forEach((item) => item.classList.add("is-visible"));
    return;
  }

  root.classList.add("reveal-ready");
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    });
  }, {
    rootMargin: "0px 0px -10% 0px",
    threshold: 0.12
  });

  revealItems.forEach((item) => revealObserver.observe(item));
}

const QR_STUB_URL = "https://example.com/po-site";

function siteQrTarget() {
  try {
    const url = new URL(window.location.href);
    url.hash = "";
    url.search = "";
    const local = url.protocol === "file:" || ["localhost", "127.0.0.1"].includes(url.hostname);
    return local ? QR_STUB_URL : url.href;
  } catch (error) {
    return QR_STUB_URL;
  }
}

function initSiteQr() {
  const holder = document.querySelector("[data-site-qr]");
  if (!holder) return;

  const address = document.querySelector("[data-site-qr-address]");
  const target = siteQrTarget();
  const shownAddress = target.replace(/^https?:\/\//, "").replace(/\/$/, "");

  const render = () => {
    holder.innerHTML = qrSvg(target, currentText("qrAlt"));
    if (address) address.textContent = shownAddress;
  };

  render();
  document.addEventListener("po:languagechange", render);
}

function initTechCards() {
  document.querySelectorAll("[data-tech-card]").forEach((card) => {
    card.addEventListener("click", () => {
      const pressed = card.getAttribute("aria-pressed") === "true";
      card.setAttribute("aria-pressed", String(!pressed));
    });

    card.addEventListener("pointermove", (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${((event.clientX - rect.left) / rect.width) * 100}%`);
      card.style.setProperty("--my", `${((event.clientY - rect.top) / rect.height) * 100}%`);
    }, { passive: true });
  });
}

function initWorkFilters() {
  const filterButtons = [...document.querySelectorAll("[data-work-filter]")];
  const cards = [...document.querySelectorAll("[data-work-card]")];
  if (!filterButtons.length || !cards.length) return;

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const filter = button.dataset.workFilter;
      filterButtons.forEach((item) => {
        item.setAttribute("aria-pressed", String(item === button));
      });
      cards.forEach((card) => {
        card.hidden = filter !== "all" && card.dataset.workType !== filter;
      });
    });
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function initPageBuilder() {
  const form = document.querySelector("#pageBuilder");
  const preview = document.querySelector("#builderPreview");
  const nameInput = document.querySelector("#builderName");
  const status = document.querySelector("#builderStatus");
  const summary = document.querySelector("#builderSummary");
  const copyButton = document.querySelector("[data-builder-copy]");
  const doneButton = document.querySelector("[data-builder-done]");
  if (!form || !preview || !nameInput || !status || !summary || !copyButton || !doneButton) return;

  const ideas = {
    site: { label: "ideaSite", subtitle: "previewSubtitleSite", cta: "previewCtaSite" },
    landing: { label: "ideaLanding", subtitle: "previewSubtitleLanding", cta: "previewCtaLanding" },
    game: { label: "ideaGame", subtitle: "previewSubtitleGame", cta: "previewCtaGame" },
    chatbot: { label: "ideaChatbot", subtitle: "previewSubtitleChatbot", cta: "previewCtaChatbot" }
  };

  const accents = {
    cyan: { color: "#00afca", label: "accentCyan" },
    gold: { color: "#f2c14e", label: "accentGold" },
    purple: { color: "#a259ff", label: "accentPurple" },
    green: { color: "#0acf83", label: "accentGreen" }
  };

  const fonts = {
    sans: { css: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", label: "fontSans" },
    serif: { css: "Georgia, 'Times New Roman', serif", label: "fontSerif" }
  };

  const themes = {
    light: { background: "#f6efe1", surface: "#ffffff", text: "#0e2238", muted: "#4c5f72", label: "builderThemeLight" },
    dark: { background: "#04101d", surface: "#0d2640", text: "#f4eddf", muted: "#afbfce", label: "builderThemeDark" }
  };

  let generatedHtml = "";
  let previewQueued = false;

  function selectedState() {
    const values = new FormData(form);
    const idea = ideas[values.get("idea")] ? values.get("idea") : "site";
    const theme = themes[values.get("theme")] ? values.get("theme") : "light";
    const accent = accents[values.get("accent")] ? values.get("accent") : "cyan";
    const font = fonts[values.get("font")] ? values.get("font") : "sans";
    const projectName = nameInput.value.trim() || currentText("builderNameFallback");
    return { idea, theme, accent, font, projectName };
  }

  function buildHtml(state) {
    const idea = ideas[state.idea];
    const theme = themes[state.theme];
    const accent = accents[state.accent];
    const font = fonts[state.font];
    const projectName = escapeHtml(state.projectName);
    const ideaLabel = escapeHtml(currentText(idea.label));
    const subtitle = escapeHtml(currentText(idea.subtitle));
    const cta = escapeHtml(currentText(idea.cta));
    const ctaMessage = escapeHtml(currentText("previewCtaMessage"));
    const blockOneTitle = escapeHtml(currentText("previewBlockOneTitle"));
    const blockOneText = escapeHtml(currentText("previewBlockOneText"));
    const blockTwoTitle = escapeHtml(currentText("previewBlockTwoTitle"));
    const blockTwoText = escapeHtml(currentText("previewBlockTwoText"));
    const blockThreeTitle = escapeHtml(currentText("previewBlockThreeTitle"));
    const blockThreeText = escapeHtml(currentText("previewBlockThreeText"));
    const documentLanguage = locale === "kk" ? "kk" : "ru";

    return `<!doctype html>
<html lang="${documentLanguage}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>${projectName}</title>
  <style>
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;min-height:100vh;padding:clamp(24px,6vw,72px);background:${theme.background};color:${theme.text};font-family:${font.css};line-height:1.55}.page{width:min(920px,100%);margin:0 auto}.kicker{margin:0 0 14px;color:${accent.color};font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}h1{max-width:760px;margin:0;font-size:clamp(38px,8vw,82px);line-height:.98;letter-spacing:-.045em}.lead{max-width:640px;margin:24px 0 0;color:${theme.muted};font-size:clamp(16px,2.2vw,20px)}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:40px}.card{min-height:170px;padding:22px;border:1px solid color-mix(in srgb,${theme.text} 14%,transparent);border-radius:18px;background:${theme.surface}}.card b{display:block;margin-bottom:12px;color:${accent.color};font-size:18px}.card p{margin:0;color:${theme.muted}}.action{margin-top:28px}.cta{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 22px;border-radius:999px;background:${accent.color};color:#04101d;font-weight:800;list-style:none;cursor:pointer}.cta::-webkit-details-marker{display:none}.cta:focus-visible{outline:3px solid ${theme.text};outline-offset:4px}.action-note{max-width:560px;margin:12px 0 0;padding:12px 16px;border-radius:12px;background:${theme.surface};color:${theme.muted}}@media(max-width:620px){body{padding:24px}.grid{grid-template-columns:1fr}h1{font-size:42px}}
  </style>
</head>
<body>
  <main class="page">
    <p class="kicker">${ideaLabel}</p>
    <h1>${projectName}</h1>
    <p class="lead">${subtitle}</p>
    <div class="grid" id="content">
      <section class="card"><b>${blockOneTitle}</b><p>${blockOneText}</p></section>
      <section class="card"><b>${blockTwoTitle}</b><p>${blockTwoText}</p></section>
      <section class="card"><b>${blockThreeTitle}</b><p>${blockThreeText}</p></section>
    </div>
    <details class="action"><summary class="cta">${cta}</summary><p class="action-note">${ctaMessage}</p></details>
  </main>
</body>
</html>`;
  }

  function summaryText(state) {
    const idea = currentText(ideas[state.idea].label).toLowerCase();
    const theme = currentText(themes[state.theme].label).toLowerCase();
    const accent = currentText(accents[state.accent].label).toLowerCase();
    const font = currentText(fonts[state.font].label).toLowerCase();
    if (locale === "kk") {
      return `${currentText("builderSummaryPrefix")} ${idea} «${state.projectName}», ${theme} тақырып, ${accent} акцент, ${font} қаріп.`;
    }
    return `${currentText("builderSummaryPrefix")} ${idea} «${state.projectName}», ${theme} тема, ${accent} акцент, шрифт ${font}.`;
  }

  function updatePreview() {
    const state = selectedState();
    generatedHtml = buildHtml(state);
    preview.srcdoc = generatedHtml;
    status.textContent = "";
    if (!summary.hidden) summary.textContent = summaryText(state);
  }

  function schedulePreview() {
    if (previewQueued) return;
    previewQueued = true;
    queueMicrotask(() => {
      if (!previewQueued) return;
      previewQueued = false;
      updatePreview();
    });
  }

  function flushPreview() {
    if (!previewQueued) return;
    previewQueued = false;
    updatePreview();
  }

  function fallbackCopy(text) {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.readOnly = true;
      textarea.style.position = "fixed";
      textarea.style.inset = "-1000px auto auto -1000px";
      body.append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      return copied;
    } catch (error) {
      return false;
    }
  }

  async function copyHtml() {
    flushPreview();
    let copied = false;
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(generatedHtml);
        copied = true;
      } else {
        copied = fallbackCopy(generatedHtml);
      }
    } catch (error) {
      copied = fallbackCopy(generatedHtml);
    }
    status.textContent = currentText(copied ? "builderCopySuccess" : "builderCopyError");
  }

  form.addEventListener("input", (event) => {
    if (event.target === nameInput) nameInput.dataset.edited = "true";
    schedulePreview();
  });
  form.addEventListener("reset", (event) => {
    event.preventDefault();
    previewQueued = false;
    form.elements.idea.value = "site";
    form.elements.theme.value = "light";
    form.elements.accent.value = "cyan";
    form.elements.font.value = "sans";
    nameInput.value = currentText("builderNameDefault");
    delete nameInput.dataset.edited;
    summary.hidden = true;
    updatePreview();
  });
  copyButton.addEventListener("click", copyHtml);
  doneButton.addEventListener("click", () => {
    summary.textContent = summaryText(selectedState());
    summary.hidden = false;
  });
  document.addEventListener("po:languagechange", () => {
    previewQueued = false;
    if (!nameInput.dataset.edited) nameInput.value = currentText("builderNameDefault");
    updatePreview();
  });

  nameInput.value = currentText("builderNameDefault");
  updatePreview();
}

function initFigmaCanvasPointCloud() {
  const stage = document.querySelector("#figmaStage");
  const canvas = document.querySelector("#figmaPointCloud");
  const scanButton = document.querySelector("[data-figma-scan]");
  const modeButtons = [...document.querySelectorAll("[data-figma-mode]")];
  const counter = document.querySelector("#figmaPointCount");
  const visualStatus = document.querySelector("#figmaVisualStatus");
  const liveStatus = document.querySelector("#figmaLiveStatus");
  const context = canvas?.getContext("2d", { alpha: true });
  if (!stage || !canvas || !scanButton || !modeButtons.length || !counter || !visualStatus || !liveStatus || !context) return;

  const tiles = [
    { x: 0, y: 0, radius: 0.5, color: [242, 78, 30] },
    { x: 1, y: 0, radius: 0.26, color: [255, 114, 98] },
    { x: 0, y: 1, radius: 0.3, color: [162, 89, 255] },
    { x: 1, y: 1, radius: 0.5, color: [26, 188, 254] },
    { x: 0, y: 2, radius: 0.46, color: [10, 207, 131] }
  ];
  const gap = 0.08;
  const depth = 0.55;
  const totalPoints = window.innerWidth < 600 ? 1600 : window.innerWidth < 1100 ? 4000 : 8000;
  const seeded = (value) => {
    const result = Math.sin(value * 92.7 + 17.8) * 43758.5453;
    return result - Math.floor(result);
  };

  function insideTile(u, v, radius) {
    const dx = Math.max(Math.abs(u) - (0.5 - radius), 0);
    const dy = Math.max(Math.abs(v) - (0.5 - radius), 0);
    return dx * dx + dy * dy <= radius * radius;
  }

  function nearEdge(u, v, radius) {
    const edge = 0.055;
    return !insideTile(u + edge, v, radius)
      || !insideTile(u - edge, v, radius)
      || !insideTile(u, v + edge, radius)
      || !insideTile(u, v - edge, radius);
  }

  function tileBoundary(radius, steps = 6) {
    const center = 0.5 - radius;
    const corners = [
      { x: -center, y: -center, from: Math.PI, to: Math.PI * 1.5 },
      { x: center, y: -center, from: Math.PI * 1.5, to: Math.PI * 2 },
      { x: center, y: center, from: 0, to: Math.PI / 2 },
      { x: -center, y: center, from: Math.PI / 2, to: Math.PI }
    ];
    const result = [];
    corners.forEach((corner) => {
      for (let step = 0; step < steps; step += 1) {
        const angle = corner.from + (corner.to - corner.from) * step / steps;
        result.push([
          corner.x + Math.cos(angle) * radius,
          corner.y + Math.sin(angle) * radius
        ]);
      }
    });
    return result;
  }

  function shaded(color, shade) {
    return `rgb(${Math.round(color[0] * shade)},${Math.round(color[1] * shade)},${Math.round(color[2] * shade)})`;
  }

  const px = new Float32Array(totalPoints);
  const py = new Float32Array(totalPoints);
  const pz = new Float32Array(totalPoints);
  const modelColors = new Array(totalPoints);
  const screenX = new Float32Array(totalPoints);
  const screenY = new Float32Array(totalPoints);
  const screenZ = new Float32Array(totalPoints);
  const bucketNext = new Int32Array(totalPoints);
  const bucketCount = 24;
  const bucketHead = new Int32Array(bucketCount);

  for (let index = 0; index < totalPoints; index += 1) {
    const tile = tiles[index % tiles.length];
    const surface = index % 10 < 7 ? (index % 2 === 0 ? 0 : 1) : 2;
    let u = 0;
    let v = 0;
    for (let attempt = 0; attempt < 24; attempt += 1) {
      u = seeded(index + attempt * 31 + 3) - 0.5;
      v = seeded(index + attempt * 47 + 71) - 0.5;
      if (!insideTile(u, v, tile.radius)) continue;
      if (surface === 2 && !nearEdge(u, v, tile.radius)) continue;
      break;
    }
    px[index] = (tile.x - 0.5) * (1 + gap) + u;
    py[index] = (tile.y - 1) * (1 + gap) + v;
    pz[index] = surface === 0
      ? depth / 2
      : surface === 1
        ? -depth / 2
        : (seeded(index + 141) - 0.5) * depth;
    const shade = surface === 0 ? 1 : surface === 1 ? 0.46 : 0.7;
    const accent = seeded(index + 289);
    let red = Math.round(tile.color[0] * shade);
    let green = Math.round(tile.color[1] * shade);
    let blue = Math.round(tile.color[2] * shade);
    if (accent < 0.14) {
      red = 111; green = 220; blue = 236;
    } else if (accent < 0.2) {
      red = 242; green = 193; blue = 78;
    }
    modelColors[index] = `rgb(${red},${green},${blue})`;
  }

  const faces = [];
  tiles.forEach((tile) => {
    const boundary = tileBoundary(tile.radius);
    const front = boundary.map(([u, v]) => ({
      x: (tile.x - 0.5) * (1 + gap) + u,
      y: (tile.y - 1) * (1 + gap) + v,
      z: depth / 2
    }));
    const back = boundary.map(([u, v]) => ({
      x: (tile.x - 0.5) * (1 + gap) + u,
      y: (tile.y - 1) * (1 + gap) + v,
      z: -depth / 2
    }));

    faces.push({
      vertices: front,
      fill: shaded(tile.color, 1),
      stroke: "rgba(255,255,255,0.16)"
    });
    faces.push({
      vertices: [...back].reverse(),
      fill: shaded(tile.color, 0.38),
      stroke: "rgba(255,255,255,0.05)"
    });

    for (let index = 0; index < boundary.length; index += 1) {
      const nextIndex = (index + 1) % boundary.length;
      const normalX = (boundary[index][0] + boundary[nextIndex][0]) / 2;
      const normalY = (boundary[index][1] + boundary[nextIndex][1]) / 2;
      const shade = Math.max(0.36, Math.min(0.82, 0.58 - normalY * 0.22 - normalX * 0.1));
      faces.push({
        vertices: [front[index], front[nextIndex], back[nextIndex], back[index]],
        fill: shaded(tile.color, shade),
        stroke: "rgba(255,255,255,0.05)"
      });
    }
  });

  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let scale = 1;
  let centerX = 0;
  let centerY = 0;
  let phase = "empty";
  let frame = 0;
  let drawFrame = 0;
  let fallbackTimer = 0;
  let started = 0;
  let mode = "model";
  let rotateX = -16;
  let rotateY = 28;
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let progress = 1;

  function setStatus(key) {
    const text = currentText(key);
    visualStatus.textContent = text;
    liveStatus.textContent = text;
  }

  function setCount(value) {
    counter.textContent = `${Math.max(0, Math.min(totalPoints, value))} / ${totalPoints}`;
  }

  function projected(point) {
    const cosY = Math.cos(rotateY * Math.PI / 180);
    const sinY = Math.sin(rotateY * Math.PI / 180);
    const cosX = Math.cos(rotateX * Math.PI / 180);
    const sinX = Math.sin(rotateX * Math.PI / 180);
    const rotatedX = point.x * cosY + point.z * sinY;
    const rotatedZ = -point.x * sinY + point.z * cosY;
    const rotatedY = point.y * cosX - rotatedZ * sinX;
    const depthZ = point.y * sinX + rotatedZ * cosX;
    const perspective = 1 / (1 - depthZ * 0.16);
    return {
      x: centerX + rotatedX * scale * perspective,
      y: centerY + rotatedY * scale * perspective,
      depth: depthZ
    };
  }

  function drawCloud(revealLine) {
    const cosY = Math.cos(rotateY * Math.PI / 180);
    const sinY = Math.sin(rotateY * Math.PI / 180);
    const cosX = Math.cos(rotateX * Math.PI / 180);
    const sinX = Math.sin(rotateX * Math.PI / 180);
    bucketHead.fill(-1);

    for (let index = 0; index < totalPoints; index += 1) {
      const rotatedX = px[index] * cosY + pz[index] * sinY;
      const rotatedZ = -px[index] * sinY + pz[index] * cosY;
      const rotatedY = py[index] * cosX - rotatedZ * sinX;
      const depthZ = py[index] * sinX + rotatedZ * cosX;
      const perspective = 1 / (1 - depthZ * 0.16);
      screenX[index] = centerX + rotatedX * scale * perspective;
      screenY[index] = centerY + rotatedY * scale * perspective;
      screenZ[index] = depthZ;
      const bucket = Math.max(0, Math.min(bucketCount - 1, Math.floor((depthZ + 2) / 4 * bucketCount)));
      bucketNext[index] = bucketHead[bucket];
      bucketHead[bucket] = index;
    }

    context.globalCompositeOperation = "lighter";
    for (let bucket = 0; bucket < bucketCount; bucket += 1) {
      let index = bucketHead[bucket];
      if (index === -1) continue;
      context.globalAlpha = 0.55 + bucket / (bucketCount - 1) * 0.44;
      while (index !== -1) {
        if (py[index] <= revealLine) {
          const nearBeam = phase === "scanning" && Math.abs(py[index] - revealLine) < 0.09;
          context.fillStyle = nearBeam ? "rgb(180,255,255)" : modelColors[index];
          const perspective = 1 / (1 - screenZ[index] * 0.16);
          const size = Math.max(1, 2 * perspective);
          context.fillRect(screenX[index], screenY[index], size, size);
        }
        index = bucketNext[index];
      }
    }
    context.globalCompositeOperation = "source-over";
  }

  function drawModel() {
    const drawable = faces.map((face) => {
      const vertices = face.vertices.map(projected);
      const depth = vertices.reduce((sum, vertex) => sum + vertex.depth, 0) / vertices.length;
      return { face, vertices, depth };
    }).sort((first, second) => first.depth - second.depth);

    drawable.forEach(({ face, vertices }) => {
      context.beginPath();
      vertices.forEach((vertex, index) => {
        if (index === 0) context.moveTo(vertex.x, vertex.y);
        else context.lineTo(vertex.x, vertex.y);
      });
      context.closePath();
      context.globalAlpha = 1;
      context.fillStyle = face.fill;
      context.fill();
      context.strokeStyle = face.stroke;
      context.lineWidth = 1;
      context.stroke();
    });
  }

  function drawBeam(revealLine) {
    const beamY = centerY + revealLine * scale;
    const beam = context.createLinearGradient(centerX - scale * 1.2, 0, centerX + scale * 1.2, 0);
    beam.addColorStop(0, "rgba(0,175,202,0)");
    beam.addColorStop(0.5, "rgba(180,255,255,0.9)");
    beam.addColorStop(1, "rgba(0,175,202,0)");
    context.globalAlpha = 0.85;
    context.fillStyle = beam;
    context.fillRect(centerX - scale * 1.2, beamY - 1, scale * 2.4, 2);
    context.globalAlpha = 1;
  }

  function draw() {
    if (!width || !height) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (phase === "empty") return;

    const revealLine = -1.7 + progress * 3.4;
    if (mode === "cloud") {
      drawCloud(revealLine);
    } else {
      context.save();
      if (phase !== "complete") {
        context.beginPath();
        context.rect(0, 0, width, Math.max(0, centerY + revealLine * scale));
        context.clip();
      }
      drawModel();
      context.restore();
      if (phase === "points" || phase === "scanning") drawCloud(revealLine);
    }

    if (phase === "points" || phase === "scanning") drawBeam(revealLine);
  }

  function scheduleDraw() {
    if (drawFrame) return;
    drawFrame = requestAnimationFrame(() => {
      drawFrame = 0;
      draw();
    });
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    pixelRatio = Math.min(window.devicePixelRatio || 1, width < 600 ? 1 : 1.25);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    scale = Math.min(width / 3.1, height / 4) * 0.82;
    centerX = width / 2;
    centerY = height * 0.52;
    draw();
  }

  function setRotation(x, y) {
    rotateX = x;
    rotateY = y;
    scheduleDraw();
  }

  function setMode(nextMode) {
    mode = nextMode === "cloud" ? "cloud" : "model";
    stage.dataset.mode = mode;
    modeButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.figmaMode === mode));
    });
    draw();
  }

  function completeScan() {
    window.clearTimeout(fallbackTimer);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    phase = "complete";
    progress = 1;
    stage.classList.remove("phase-points", "phase-scanning", "is-empty");
    stage.classList.add("is-complete");
    scanButton.disabled = true;
    modeButtons.forEach((button) => { button.disabled = false; });
    setCount(totalPoints);
    setStatus("figmaStatusReady");
    draw();
  }

  function animateScan(time) {
    frame = 0;
    if (phase !== "points" && phase !== "scanning") return;
    const elapsed = time - started;
    if (elapsed < 900) {
      if (phase !== "points") {
        phase = "points";
        stage.classList.add("phase-points");
        setStatus("figmaStatusPoints");
      }
      progress = elapsed / 900 * 0.36;
      draw();
      setCount(Math.floor(totalPoints * (0.15 + 0.35 * elapsed / 900)));
      frame = requestAnimationFrame(animateScan);
      return;
    }

    if (elapsed < 2500) {
      if (phase !== "scanning") {
        phase = "scanning";
        stage.classList.remove("phase-points");
        stage.classList.add("phase-scanning");
        setStatus("figmaStatusScanning");
      }
      progress = 0.36 + (elapsed - 900) / 1600 * 0.64;
      draw();
      setCount(Math.floor(totalPoints * progress));
      frame = requestAnimationFrame(animateScan);
      return;
    }

    completeScan();
  }

  function startScan() {
    if (phase === "points" || phase === "scanning" || phase === "complete") return;
    if (frame) cancelAnimationFrame(frame);
    if (drawFrame) cancelAnimationFrame(drawFrame);
    drawFrame = 0;
    phase = "points";
    mode = "model";
    progress = 0;
    stage.dataset.mode = mode;
    stage.classList.remove("phase-scanning", "is-complete", "is-empty");
    stage.classList.add("phase-points");
    scanButton.disabled = true;
    modeButtons.forEach((button) => {
      button.disabled = true;
      button.setAttribute("aria-pressed", String(button.dataset.figmaMode === "model"));
    });
    setCount(0);
    setStatus("figmaStatusPoints");
    started = performance.now();
    fallbackTimer = window.setTimeout(completeScan, 2800);
    if (reducedMotion.matches) completeScan();
    else frame = requestAnimationFrame(animateScan);
  }

  scanButton.addEventListener("click", startScan);
  modeButtons.forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.figmaMode));
  });

  stage.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) return;
    dragging = true;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    stage.setPointerCapture?.(event.pointerId);
  });
  stage.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const deltaX = event.clientX - lastPointerX;
    const deltaY = event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    setRotation(rotateX - deltaY * 0.5, rotateY + deltaX * 0.8);
  }, { passive: true });
  stage.addEventListener("pointerup", (event) => {
    dragging = false;
    stage.releasePointerCapture?.(event.pointerId);
  });
  stage.addEventListener("pointercancel", () => { dragging = false; });
  stage.addEventListener("keydown", (event) => {
    const amount = event.shiftKey ? 45 : 15;
    if (event.key === "ArrowLeft") setRotation(rotateX, rotateY - amount);
    else if (event.key === "ArrowRight") setRotation(rotateX, rotateY + amount);
    else if (event.key === "ArrowUp") setRotation(rotateX - amount, rotateY);
    else if (event.key === "ArrowDown") setRotation(rotateX + amount, rotateY);
    else return;
    event.preventDefault();
  });

  document.addEventListener("po:languagechange", () => {
    const statusKeys = {
      empty: "figmaStatusEmpty",
      points: "figmaStatusPoints",
      scanning: "figmaStatusScanning",
      complete: "figmaStatusReady"
    };
    setStatus(statusKeys[phase]);
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (phase === "points" || phase === "scanning") && !frame) {
      frame = requestAnimationFrame(animateScan);
    }
  });

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  stage.tabIndex = 0;
  stage.dataset.mode = "model";
  setCount(0);
  setStatus("figmaStatusEmpty");
  resize();
}

function createNetworkScene(canvas, host, interactive = true) {
  const context = canvas.getContext("2d", { alpha: false });
  const backgroundCanvas = document.createElement("canvas");
  const backgroundContext = backgroundCanvas.getContext("2d", { alpha: false });
  if (!context || !backgroundContext) return null;

  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let nodes = [];
  let links = [];
  let particles = [];
  let waves = [];
  let frame = 0;
  let lastFrameTime = 0;
  let visible = true;
  let frozenAt = performance.now();
  const pointer = { x: 0, y: 0, strength: 0, lastMove: 0 };
  let palette = readPalette();

  function readPalette() {
    const cyan = readAccent("--cyan", [0, 175, 202]);
    const gold = readAccent("--gold", [242, 193, 78]);
    return { cyan, gold, cyanSoft: lighten(cyan, 0.45) };
  }

  const seeded = (value) => {
    const result = Math.sin(value * 127.1 + 311.7) * 43758.5453;
    return result - Math.floor(result);
  };

  function rebuild() {
    const nodeCount = width < 600 ? 20 : width < 1050 ? 28 : 40;
    const particleCount = width < 600 ? 24 : width < 1050 ? 38 : 56;

    nodes = Array.from({ length: nodeCount }, (_, index) => ({
      baseX: seeded(index + 3.7) * width,
      baseY: seeded(index + 51.2) * height,
      radius: 1.8 + seeded(index + 12) * 2.8,
      phase: seeded(index + 90) * Math.PI * 2,
      speed: 0.00018 + seeded(index + 25) * 0.00028,
      amplitude: 5 + seeded(index + 61) * 16,
      x: 0,
      y: 0
    }));

    const linkSet = new Set();
    links = [];
    nodes.forEach((node, index) => {
      const nearest = nodes
        .map((other, otherIndex) => ({
          otherIndex,
          distance: otherIndex === index ? Infinity : Math.hypot(node.baseX - other.baseX, node.baseY - other.baseY)
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2);
      nearest.forEach(({ otherIndex }) => {
        const pair = [index, otherIndex].sort((a, b) => a - b);
        const key = pair.join(":");
        if (linkSet.has(key)) return;
        linkSet.add(key);
        links.push(pair);
      });
    });

    particles = Array.from({ length: particleCount }, (_, index) => ({
      x: seeded(index + 133) * width,
      y: seeded(index + 187) * height,
      speed: 8 + seeded(index + 209) * 18,
      drift: (seeded(index + 233) - 0.5) * 14,
      size: 0.7 + seeded(index + 250) * 1.4,
      phase: seeded(index + 266) * Math.PI * 2
    }));
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    pixelRatio = Math.min(window.devicePixelRatio || 1, width < 760 ? 1 : 1.25);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    backgroundCanvas.width = canvas.width;
    backgroundCanvas.height = canvas.height;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    backgroundContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    rebuild();
    renderBackground();
    draw(scenePaused ? frozenAt : performance.now());
  }

  function renderBackground() {
    const gradient = backgroundContext.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#04101d");
    gradient.addColorStop(0.55, "#071d33");
    gradient.addColorStop(1, "#06172a");
    backgroundContext.fillStyle = gradient;
    backgroundContext.fillRect(0, 0, width, height);

    const cyanGlow = backgroundContext.createRadialGradient(width * 0.18, height * 0.3, 0, width * 0.18, height * 0.3, Math.max(width, height) * 0.5);
    cyanGlow.addColorStop(0, rgba(palette.cyan, 0.18));
    cyanGlow.addColorStop(1, rgba(palette.cyan, 0));
    backgroundContext.fillStyle = cyanGlow;
    backgroundContext.fillRect(0, 0, width, height);

    const goldGlow = backgroundContext.createRadialGradient(width * 0.82, height * 0.72, 0, width * 0.82, height * 0.72, Math.max(width, height) * 0.42);
    goldGlow.addColorStop(0, rgba(palette.gold, 0.13));
    goldGlow.addColorStop(1, rgba(palette.gold, 0));
    backgroundContext.fillStyle = goldGlow;
    backgroundContext.fillRect(0, 0, width, height);

    backgroundContext.strokeStyle = rgba(palette.cyanSoft, 0.035);
    backgroundContext.lineWidth = 1;
    for (let x = 0; x < width; x += 80) {
      backgroundContext.beginPath();
      backgroundContext.moveTo(x, 0);
      backgroundContext.lineTo(x, height);
      backgroundContext.stroke();
    }
    for (let y = 0; y < height; y += 80) {
      backgroundContext.beginPath();
      backgroundContext.moveTo(0, y);
      backgroundContext.lineTo(width, y);
      backgroundContext.stroke();
    }
  }

  function updateNodes(time) {
    const pointerFade = pointer.strength;
    nodes.forEach((node) => {
      let x = node.baseX + Math.sin(time * node.speed + node.phase) * node.amplitude;
      let y = node.baseY + Math.cos(time * node.speed * 0.8 + node.phase) * node.amplitude * 0.58;
      const distance = Math.hypot(pointer.x - x, pointer.y - y);
      if (distance < 140 && pointerFade > 0) {
        const force = (1 - distance / 140) * pointerFade;
        x += (pointer.x - x) * force * 0.34;
        y += (pointer.y - y) * force * 0.34;
      }

      waves.forEach((wave) => {
        const age = (time - wave.started) / 1000;
        const radius = age * Math.max(width, height) * 0.28;
        const distanceFromWave = Math.hypot(x - wave.x, y - wave.y);
        const band = Math.exp(-Math.pow(distanceFromWave - radius, 2) / 620);
        const fade = Math.max(0, 1 - age / 6);
        const directionX = (x - wave.x) / Math.max(1, distanceFromWave);
        const directionY = (y - wave.y) / Math.max(1, distanceFromWave);
        x += directionX * band * fade * 20;
        y += directionY * band * fade * 20;
      });
      node.x = x;
      node.y = y;
    });
  }

  function drawLinks() {
    links.forEach(([firstIndex, secondIndex]) => {
      const first = nodes[firstIndex];
      const second = nodes[secondIndex];
      const distanceToPointer = Math.min(
        Math.hypot(pointer.x - first.x, pointer.y - first.y),
        Math.hypot(pointer.x - second.x, pointer.y - second.y)
      );
      const active = distanceToPointer < 150 && pointer.strength > 0.05;
      context.strokeStyle = active ? rgba(palette.cyan, 0.58) : rgba(palette.cyanSoft, 0.14);
      context.lineWidth = active ? 1.4 : 0.8;
      context.beginPath();
      context.moveTo(first.x, first.y);
      context.lineTo(second.x, second.y);
      context.stroke();
    });
  }

  function drawNodes() {
    nodes.forEach((node) => {
      const distance = Math.hypot(pointer.x - node.x, pointer.y - node.y);
      const active = distance < 140 && pointer.strength > 0.05;
      context.fillStyle = active ? rgba(palette.cyanSoft, 1) : "rgba(216,239,244,0.72)";
      context.beginPath();
      context.arc(node.x, node.y, active ? node.radius + 1.7 : node.radius, 0, Math.PI * 2);
      context.fill();
      if (active) {
        context.strokeStyle = rgba(palette.cyan, 0.35);
        context.lineWidth = 6;
        context.stroke();
      }
    });
  }

  function drawParticles(time) {
    const seconds = time / 1000;
    particles.forEach((particle) => {
      let x = (particle.x + seconds * particle.speed) % (width + 20) - 10;
      let y = particle.y + Math.sin(seconds * 0.7 + particle.phase) * particle.drift;
      const distance = Math.hypot(pointer.x - x, pointer.y - y);
      if (distance < 110 && pointer.strength > 0.05) {
        const force = (1 - distance / 110) * 24;
        x -= ((pointer.x - x) / Math.max(1, distance)) * force;
        y -= ((pointer.y - y) / Math.max(1, distance)) * force;
      }
      context.fillStyle = "rgba(216,239,244,0.42)";
      context.beginPath();
      context.arc(x, y, particle.size, 0, Math.PI * 2);
      context.fill();
    });
  }

  function drawWaves(time) {
    waves.forEach((wave) => {
      const age = (time - wave.started) / 1000;
      const radius = age * Math.max(width, height) * 0.28;
      const alpha = Math.max(0, 1 - age / 6);
      context.strokeStyle = rgba(palette.gold, alpha * 0.48);
      context.lineWidth = 2;
      context.beginPath();
      context.arc(wave.x, wave.y, radius, 0, Math.PI * 2);
      context.stroke();
    });
  }

  function draw(time) {
    if (!width || !height) return;
    if (!scenePaused && pointer.strength > 0) {
      pointer.strength = Math.max(0, 1 - (time - pointer.lastMove) / 2500);
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(backgroundCanvas, 0, 0);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    updateNodes(time);
    drawLinks();
    drawParticles(time);
    drawNodes();
    drawWaves(time);
  }

  function tick(time) {
    frame = 0;
    if (!visible || document.hidden || scenePaused) return;
    const frameInterval = width < 760 ? 1000 / 24 : 1000 / 30;
    if (time - lastFrameTime < frameInterval) {
      requestFrame();
      return;
    }
    lastFrameTime = time;
    waves = waves.filter((wave) => time - wave.started < 6000);
    draw(time);
    requestFrame();
  }

  function requestFrame() {
    if (!frame && visible && !document.hidden && !scenePaused) frame = requestAnimationFrame(tick);
  }

  function localPoint(clientX, clientY) {
    const rect = host.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(width, clientX - rect.left)),
      y: Math.max(0, Math.min(height, clientY - rect.top))
    };
  }

  function impulse(x = width * 0.5, y = height * 0.5) {
    if (scenePaused) {
      waves = [{ x, y, started: frozenAt - 900 }];
      draw(frozenAt);
      return;
    }
    waves.push({ x, y, started: performance.now() });
    if (waves.length > 3) waves.shift();
    requestFrame();
  }

  function setPaused(paused) {
    if (paused) {
      frozenAt = performance.now();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      draw(frozenAt);
    } else {
      requestFrame();
    }
  }

  if (interactive) {
    host.addEventListener("pointermove", (event) => {
      if (event.target.closest("a, button")) return;
      const point = localPoint(event.clientX, event.clientY);
      pointer.x = point.x;
      pointer.y = point.y;
      pointer.strength = 1;
      pointer.lastMove = scenePaused ? frozenAt : performance.now();
      if (scenePaused) draw(frozenAt);
      else requestFrame();
    }, { passive: true });

    host.addEventListener("pointerleave", () => {
      pointer.strength = 0;
      if (scenePaused) draw(frozenAt);
    }, { passive: true });

    host.addEventListener("pointerdown", (event) => {
      if (event.target.closest("a, button")) return;
      const point = localPoint(event.clientX, event.clientY);
      impulse(point.x, point.y);
    });
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);

  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      draw(scenePaused ? frozenAt : performance.now());
      requestFrame();
    } else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }, { threshold: 0.01 });
  visibilityObserver.observe(host);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      draw(scenePaused ? frozenAt : performance.now());
      requestFrame();
    }
  });

  document.addEventListener("po:themechange", () => draw(scenePaused ? frozenAt : performance.now()));
  document.addEventListener("po:accentchange", () => {
    palette = readPalette();
    renderBackground();
    draw(scenePaused ? frozenAt : performance.now());
  });
  resize();
  if (!scenePaused) requestFrame();

  return { impulse, setPaused };
}

function initNetworkScenes() {
  const heroCanvas = document.querySelector("#techCanvas");
  const hero = document.querySelector("#hero");
  const futureCanvas = document.querySelector("#futureCanvas");
  const future = document.querySelector("#future");

  const heroScene = heroCanvas && hero ? createNetworkScene(heroCanvas, hero, true) : null;
  const futureScene = futureCanvas && future ? createNetworkScene(futureCanvas, future, true) : null;
  heroSceneRef = heroScene;
  if (heroScene) networkScenes.push(heroScene);
  if (futureScene) networkScenes.push(futureScene);

  document.querySelectorAll("[data-scene-impulse]").forEach((button) => {
    button.addEventListener("click", () => heroScene?.impulse());
  });

  sceneToggleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      scenePaused = !scenePaused;
      networkScenes.forEach((scene) => scene.setPaused(scenePaused));
      updateControlLabels();
    });
  });
}

reducedMotion.addEventListener("change", (event) => {
  if (event.matches) scenePaused = true;
  networkScenes.forEach((scene) => scene.setPaused(scenePaused));
  updateControlLabels();
});

applyLanguage(locale);
applyTheme(root.dataset.theme, false);
if (location.hash && document.querySelector(location.hash)) {
  window.addEventListener("load", () => {
    requestAnimationFrame(() => {
      document.querySelector(location.hash)?.scrollIntoView({ block: "start" });
    });
  }, { once: true });
}
initLoader();
initReveals();
initSiteQr();
initTechCards();
initWorkFilters();
initPageBuilder();
initFigmaCanvasPointCloud();
initNetworkScenes();

if (body.dataset.page !== "speech") {
  initLive({
    applyTheme: (theme) => applyTheme(theme, false),
    applyLanguage,
    getTheme: () => root.dataset.theme,
    getLocale: () => locale,
    impulse: () => heroSceneRef?.impulse()
  });
}
