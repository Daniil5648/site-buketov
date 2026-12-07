// Экран зрителя: слушает состояние мастер-класса и применяет его к сайту.
// Пока ведущий не включил «Мастер-класс идёт» — сайт выглядит и работает как обычно.
import { LIVE } from "./config.js";
import { subscribe, write, isConfigured } from "./firebase.js";
import { sanitizeState, countVotes } from "./schema.js";

const STRINGS = {
  ru: {
    live: "LIVE",
    follow: "Следовать за ведущим",
    offline: "Нет связи с ведущим",
    vote: "Голосовать",
    pollFallback: "Голосование",
    close: "Закрыть",
    hint: "Выберите вариант — результат увидит весь зал.",
    voted: "Голос принят. Выбор можно изменить.",
    votes: "гол.",
    error: "Не удалось отправить голос. Попробуйте ещё раз."
  },
  kk: {
    live: "LIVE",
    follow: "Жүргізушіні қадағалау",
    offline: "Жүргізушімен байланыс жоқ",
    vote: "Дауыс беру",
    pollFallback: "Дауыс беру",
    close: "Жабу",
    hint: "Нұсқаны таңдаңыз — нәтижені бүкіл зал көреді.",
    voted: "Дауыс қабылданды. Таңдауды өзгертуге болады.",
    votes: "дауыс",
    error: "Дауыс жіберілмеді. Қайталап көріңіз."
  }
};

const HEX = /^#[0-9a-f]{6}$/i;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch (error) { /* хранилище заблокировано */ }
  return null;
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  });
  node.append(...[].concat(children));
  return node;
}

function clientId() {
  let id = store("po-client");
  if (!id) {
    id = (crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, "").slice(0, 24);
    store("po-client", id);
  }
  return id;
}

export function initLive(api) {
  if (!isConfigured() || new URLSearchParams(location.search).has("nolive")) return;

  const root = document.documentElement;
  const text = (key) => STRINGS[api.getLocale()]?.[key] ?? STRINGS.ru[key];

  /* ---------- интерфейс ---------- */

  const banner = el("div", { class: "live-banner", role: "status", "aria-live": "polite", hidden: "" });
  const dot = el("span", { class: "live-dot", "aria-hidden": "true" });
  const liveLabel = el("span", { class: "live-pill__label" });
  const followButton = el("button", { class: "live-follow", type: "button", role: "switch" });
  const voteButton = el("button", { class: "live-vote-open", type: "button", hidden: "" });
  const pill = el("div", { class: "live-pill", hidden: "" }, [dot, liveLabel, followButton, voteButton]);

  const sheetTitle = el("h2", { class: "live-sheet__title", id: "live-poll-title" });
  const sheetClose = el("button", { class: "live-sheet__close", type: "button", text: "×" });
  const optionsList = el("ul", { class: "live-options" });
  const sheetNote = el("p", { class: "live-sheet__note" });
  const sheet = el("section", { class: "live-sheet", role: "dialog", "aria-labelledby": "live-poll-title", hidden: "" }, [
    el("header", { class: "live-sheet__head" }, [sheetTitle, sheetClose]),
    optionsList,
    sheetNote
  ]);

  const ui = el("div", { class: "live-ui" }, [banner, pill, sheet]);
  document.body.append(ui);

  /* ---------- состояние ---------- */

  let state = sanitizeState(null);
  let votes = null;
  let prev = null;
  let connection = "connecting";
  let firstSnapshot = true;
  let lastFollowSeq = 0;
  let lastBurstSeq = 0;
  let followOn = store("po-follow") !== "off";
  const saved = { theme: null, lang: null };
  const dismissed = new Set();
  const myVotes = (() => {
    try { return JSON.parse(store("po-votes") || "{}") || {}; } catch (error) { return {}; }
  })();
  let voteError = false;

  /* ---------- применение ---------- */

  function setAccent() {
    const { accent, accent2 } = state;
    if (accent) root.style.setProperty("--live-accent", accent);
    else root.style.removeProperty("--live-accent");
    if (accent2) root.style.setProperty("--live-accent2", accent2);
    else root.style.removeProperty("--live-accent2");
    if (accent) root.dataset.liveAccent = "on"; else delete root.dataset.liveAccent;
    if (accent2) root.dataset.liveAccent2 = "on"; else delete root.dataset.liveAccent2;
    document.dispatchEvent(new CustomEvent("po:accentchange"));
  }

  function setFont() {
    if (state.font) root.dataset.liveFont = state.font; else delete root.dataset.liveFont;
  }

  function setScale() {
    if (state.scale !== 1) root.style.setProperty("--live-scale", String(state.scale));
    else root.style.removeProperty("--live-scale");
  }

  function setTheme() {
    if (state.theme) {
      if (saved.theme === null) saved.theme = api.getTheme();
      if (api.getTheme() !== state.theme || prev?.theme !== state.theme) api.applyTheme(state.theme);
    } else if (saved.theme !== null) {
      api.applyTheme(saved.theme);
      saved.theme = null;
    }
  }

  function setLang() {
    if (state.lang) {
      if (saved.lang === null) saved.lang = api.getLocale();
      if (api.getLocale() !== state.lang) api.applyLanguage(state.lang);
    } else if (saved.lang !== null) {
      api.applyLanguage(saved.lang);
      saved.lang = null;
    }
  }

  function setBanner() {
    banner.hidden = !state.banner.on;
    banner.textContent = state.banner.text;
    banner.dataset.tone = state.banner.tone;
  }

  function goTo(id) {
    const section = document.getElementById(id);
    if (!section) return;
    section.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
    section.classList.remove("live-spot");
    void section.offsetWidth;
    section.classList.add("live-spot");
    setTimeout(() => section.classList.remove("live-spot"), 1800);
  }

  function afterLoad(callback) {
    const run = () => setTimeout(callback, 700);
    if (document.readyState === "complete") run();
    else window.addEventListener("load", run, { once: true });
  }

  function confetti() {
    if (reducedMotion.matches) return;
    const css = getComputedStyle(root);
    const palette = [css.getPropertyValue("--cyan").trim(), css.getPropertyValue("--gold").trim(), "#a259ff", "#0acf83", "#ff6b57"]
      .filter((color) => HEX.test(color));
    const layer = el("div", { class: "live-confetti", "aria-hidden": "true" });
    const pieces = Array.from({ length: 48 }, (_, index) => {
      const piece = el("span", { class: "live-confetti__piece" });
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = palette[index % palette.length] || "#f2c14e";
      piece.style.width = `${6 + Math.random() * 6}px`;
      piece.style.height = `${10 + Math.random() * 8}px`;
      return piece;
    });
    layer.append(...pieces);
    document.body.append(layer);
    let finished = 0;
    pieces.forEach((piece) => {
      const drift = (Math.random() - 0.5) * 240;
      const animation = piece.animate([
        { transform: "translate3d(0,-8vh,0) rotate(0deg)", opacity: 1 },
        { transform: `translate3d(${drift}px,110vh,0) rotate(${360 + Math.random() * 540}deg)`, opacity: 0.9 }
      ], { duration: 1800 + Math.random() * 1600, delay: Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" });
      animation.onfinish = () => { finished += 1; if (finished === pieces.length) layer.remove(); };
    });
  }

  function runBurst() {
    if (state.burst.kind === "impulse") {
      api.impulse();
      if (!reducedMotion.matches) {
        document.body.classList.add("live-flash");
        setTimeout(() => document.body.classList.remove("live-flash"), 900);
      }
    }
    confetti();
  }

  /* ---------- подписи и контролы ---------- */

  function renderLabels() {
    liveLabel.textContent = connection === "offline" ? text("offline") : text("live");
    followButton.textContent = text("follow");
    followButton.setAttribute("aria-checked", String(followOn));
    voteButton.textContent = text("vote");
    sheetClose.setAttribute("aria-label", text("close"));
    pill.dataset.state = connection;
  }

  /* ---------- голосование ---------- */

  function submitVote(key) {
    const poll = state.poll;
    myVotes[poll.id] = key;
    store("po-votes", JSON.stringify(myVotes));
    voteError = false;
    // Сразу показываем свой голос, не дожидаясь ответа сервера.
    votes = { ...(votes || {}), [poll.id]: { ...((votes || {})[poll.id] || {}), [clientId()]: key } };
    renderPoll();
    write(`${LIVE.path}/votes/${poll.id}/${clientId()}`, key, "PUT", { signed: false }).catch(() => {
      delete myVotes[poll.id];
      store("po-votes", JSON.stringify(myVotes));
      voteError = true;
      renderPoll();
    });
  }

  function renderPoll() {
    const poll = state.poll;
    const visible = state.live && poll.open && !dismissed.has(poll.id);
    voteButton.hidden = !(state.live && poll.open && dismissed.has(poll.id));
    sheet.hidden = !visible;
    if (!visible) return;

    const mine = myVotes[poll.id];
    const { counts, total } = countVotes(votes, poll);
    sheetTitle.textContent = poll.title || text("pollFallback");
    sheetNote.textContent = voteError ? text("error") : mine ? text("voted") : text("hint");
    sheetNote.dataset.error = String(voteError);

    optionsList.replaceChildren(...poll.options.map((option) => {
      const share = total ? Math.round((counts[option.key] / total) * 100) : 0;
      const swatch = el("span", { class: "live-option__swatch", "aria-hidden": "true" });
      if (HEX.test(option.value)) swatch.style.background = option.value;
      else if (option.value === "dark") swatch.style.background = "#04101d";
      else if (option.value === "light") swatch.style.background = "#f6efe1";
      else swatch.hidden = true;
      const button = el("button", { class: "live-option", type: "button", "aria-pressed": String(mine === option.key) }, [
        swatch,
        el("span", { class: "live-option__label", text: option.label }),
        mine ? el("span", { class: "live-option__count", text: `${counts[option.key]} ${text("votes")}` }) : "",
        mine ? el("span", { class: "live-option__bar", "aria-hidden": "true" }) : ""
      ]);
      button.style.setProperty("--share", `${share}%`);
      button.addEventListener("click", () => submitVote(option.key));
      return el("li", {}, button);
    }));
  }

  sheetClose.addEventListener("click", () => { dismissed.add(state.poll.id); renderPoll(); });
  voteButton.addEventListener("click", () => { dismissed.delete(state.poll.id); renderPoll(); });
  followButton.addEventListener("click", () => {
    followOn = !followOn;
    store("po-follow", followOn ? "on" : "off");
    renderLabels();
    if (followOn && state.follow.section) goTo(state.follow.section);
  });
  document.addEventListener("po:languagechange", () => { renderLabels(); renderPoll(); });

  /* ---------- главный цикл ---------- */

  function deactivate() {
    delete root.dataset.liveAccent;
    delete root.dataset.liveAccent2;
    delete root.dataset.liveFont;
    root.style.removeProperty("--live-accent");
    root.style.removeProperty("--live-accent2");
    root.style.removeProperty("--live-scale");
    document.dispatchEvent(new CustomEvent("po:accentchange"));
    if (saved.theme !== null) { api.applyTheme(saved.theme); saved.theme = null; }
    if (saved.lang !== null) { api.applyLanguage(saved.lang); saved.lang = null; }
    banner.hidden = true;
    pill.hidden = true;
    sheet.hidden = true;
  }

  function render() {
    if (!state.live) {
      if (prev?.live) deactivate();
      pill.hidden = true;
      sheet.hidden = true;
      voteButton.hidden = true;
      banner.hidden = true;
      prev = state;
      firstSnapshot = false;
      lastFollowSeq = state.follow.seq;
      lastBurstSeq = state.burst.seq;
      return;
    }

    const changed = (key) => !prev || !prev.live || JSON.stringify(prev[key]) !== JSON.stringify(state[key]);

    pill.hidden = false;
    renderLabels();

    if (changed("accent") || changed("accent2")) setAccent();
    if (changed("font")) setFont();
    if (changed("scale")) setScale();
    if (changed("theme")) setTheme();
    if (changed("lang")) setLang();
    if (changed("banner")) setBanner();

    if (firstSnapshot || !prev?.live) {
      if (followOn && state.follow.section) afterLoad(() => goTo(state.follow.section));
    } else if (state.follow.seq > lastFollowSeq && state.follow.section && followOn) {
      goTo(state.follow.section);
    }
    if (!firstSnapshot && prev?.live && state.burst.seq > lastBurstSeq) runBurst();

    lastFollowSeq = state.follow.seq;
    lastBurstSeq = state.burst.seq;
    prev = state;
    firstSnapshot = false;
    renderPoll();
  }

  subscribe(
    LIVE.path,
    (tree) => {
      state = sanitizeState(tree?.state);
      votes = tree?.votes && typeof tree.votes === "object" ? tree.votes : null;
      render();
    },
    (status) => {
      connection = status;
      renderLabels();
    }
  );
}
