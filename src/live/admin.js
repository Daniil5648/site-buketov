// Пульт ведущего: меняет состояние в Firebase, зрители видят изменения сразу.
import { LIVE } from "./config.js";
import { subscribe, write, signIn, signOut, restoreSession, needsLogin, isSignedIn, isConfigured } from "./firebase.js";
import { ACCENTS, ACCENTS_2, FONTS, SECTIONS, TONES, countVotes, sanitizeState } from "./schema.js";

const $ = (selector) => document.querySelector(selector);
const STATE_PATH = `${LIVE.path}/state`;

const POLLS = {
  accent: {
    label: "Цвет сайта",
    title: "Какой цвет выберем для сайта?",
    options: [
      { label: "Бирюзовый", value: "#00afca" },
      { label: "Фиолетовый", value: "#a259ff" },
      { label: "Зелёный", value: "#0acf83" },
      { label: "Коралловый", value: "#ff6b57" }
    ]
  },
  font: {
    label: "Шрифт",
    title: "Какой шрифт лучше?",
    options: [
      { label: "Системный", value: "system" },
      { label: "С засечками", value: "serif" },
      { label: "Как в коде", value: "mono" },
      { label: "Округлый", value: "rounded" }
    ]
  },
  theme: {
    label: "Тема",
    title: "Светлая или тёмная тема?",
    options: [
      { label: "Светлая", value: "light" },
      { label: "Тёмная", value: "dark" }
    ]
  },
  idea: {
    label: "Идея проекта",
    title: "Что создаём?",
    options: [
      { label: "Сайт", value: "" },
      { label: "Лендинг", value: "" },
      { label: "Игра", value: "" },
      { label: "Чат-бот", value: "" }
    ]
  }
};

const SCENARIO = [
  { title: "1 · Исходный вид", note: "светлая тема, цвета сайта", patch: { live: true, theme: "light", accent: "", accent2: "", font: "", scale: 1 } },
  { title: "2 · Тёмная тема", note: "ночной режим + золото", patch: { live: true, theme: "dark", accent: "", accent2: "#f2c14e" } },
  { title: "3 · Свой стиль", note: "фиолетовый + шрифт кода", patch: { live: true, accent: "#a259ff", accent2: "#ff8a3d", font: "mono" } },
  { title: "4 · Выбор зала", note: "запустить голосование за цвет", poll: "accent" }
];

let state = sanitizeState(null);
let votes = null;
let hasData = false;
const seq = { follow: 0, burst: 0 };
let tone = "info";
let pollKind = "accent";
let queue = {};
let flushTimer = 0;
let toastTimer = 0;

/* ---------- утилиты ---------- */

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 6000);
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

// Пустые строки в базе не храним: null удаляет ключ.
const clean = (value) => (value === "" ? null : value);
const cleanPatch = (patch) => Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, clean(value)]));

async function send(patch) {
  try {
    await write(STATE_PATH, cleanPatch(patch), "PATCH");
  } catch (error) {
    toast(error.message);
  }
}

// Быстрые события (ползунок, цвет) копим и отправляем одним пакетом.
function patch(partial, { now = false } = {}) {
  Object.assign(queue, partial);
  clearTimeout(flushTimer);
  const flush = () => {
    const batch = queue;
    queue = {};
    send(batch);
  };
  if (now) flush();
  else flushTimer = setTimeout(flush, 140);
}

function segmented(container, options, onPick) {
  container.replaceChildren(...options.map((option) => {
    const button = el("button", { type: "button", "aria-pressed": "false", "data-value": option.value, text: option.label });
    button.addEventListener("click", () => onPick(option.value));
    return button;
  }));
}

function markSegmented(container, value) {
  container.querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.value === value));
  });
}

function swatches(container, palette, key) {
  const auto = el("button", { class: "swatch swatch--auto", type: "button", "aria-label": "Как на сайте", title: "Как на сайте", "aria-pressed": "false", "data-value": "" });
  auto.addEventListener("click", () => patch({ [key]: "" }, { now: true }));
  const custom = el("input", { type: "color", "aria-label": "Свой цвет", value: "#00afca" });
  custom.addEventListener("input", () => patch({ [key]: custom.value }));
  container.replaceChildren(auto, ...palette.map((color) => {
    const button = el("button", { class: "swatch", type: "button", "aria-label": color.ru, title: color.ru, "aria-pressed": "false", "data-value": color.value });
    button.style.background = color.value;
    button.addEventListener("click", () => patch({ [key]: color.value }, { now: true }));
    return button;
  }), custom);
}

function markSwatches(container, value) {
  container.querySelectorAll(".swatch").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.value === value));
  });
  const custom = container.querySelector('input[type="color"]');
  if (custom && value && document.activeElement !== custom) custom.value = value;
}

/* ---------- построение интерфейса ---------- */

function buildControls() {
  segmented($("#segTheme"), [{ value: "", label: "Авто" }, { value: "light", label: "Светлая" }, { value: "dark", label: "Тёмная" }],
    (value) => patch({ theme: value }, { now: true }));
  segmented($("#segFont"), FONTS.map((font) => ({ value: font.key, label: font.ru })),
    (value) => patch({ font: value }, { now: true }));
  segmented($("#segLang"), [{ value: "", label: "Как выбрал зритель" }, { value: "ru", label: "Русский" }, { value: "kk", label: "Қазақша" }],
    (value) => patch({ lang: value }, { now: true }));
  segmented($("#segTone"), [{ value: "info", label: "Бирюзовый" }, { value: "gold", label: "Золотой" }, { value: "alert", label: "Красный" }],
    (value) => { tone = TONES.includes(value) ? value : "info"; markSegmented($("#segTone"), tone); });
  markSegmented($("#segTone"), tone);

  swatches($("#swAccent"), ACCENTS, "accent");
  swatches($("#swAccent2"), ACCENTS_2, "accent2");

  const scale = $("#scale");
  scale.addEventListener("input", () => {
    $("#scaleOut").textContent = `${scale.value}%`;
    patch({ scale: Number(scale.value) / 100 });
  });

  $("#scenario").replaceChildren(...SCENARIO.map((step) => {
    const button = el("button", { class: "step", type: "button" }, [step.title, el("small", { text: step.note })]);
    button.addEventListener("click", () => (step.poll ? startPoll(step.poll) : patch(step.patch, { now: true })));
    return button;
  }));

  $("#sections").replaceChildren(...SECTIONS.map((section) => {
    const button = el("button", { class: "ghost", type: "button", text: section.ru });
    button.addEventListener("click", () => {
      seq.follow += 1;
      patch({ follow: { section: section.id, seq: seq.follow } }, { now: true });
    });
    return button;
  }));

  segmented($("#segPoll"), Object.entries(POLLS).map(([value, poll]) => ({ value, label: poll.label })),
    (value) => { pollKind = value; markSegmented($("#segPoll"), value); });
  markSegmented($("#segPoll"), pollKind);

  $("#master").addEventListener("click", () => patch({ live: !state.live }, { now: true }));

  $("#bannerShow").addEventListener("click", () => {
    const text = $("#bannerText").value.trim();
    if (!text) { toast("Впиши текст баннера"); return; }
    patch({ banner: { on: true, text, tone } }, { now: true });
  });
  $("#bannerHide").addEventListener("click", () => patch({ banner: { on: false, text: state.banner.text, tone: state.banner.tone } }, { now: true }));

  const burst = (kind) => () => {
    seq.burst += 1;
    patch({ burst: { seq: seq.burst, kind } }, { now: true });
  };
  $("#fxConfetti").addEventListener("click", burst("confetti"));
  $("#fxImpulse").addEventListener("click", burst("impulse"));

  $("#pollStart").addEventListener("click", () => startPoll(pollKind));
  $("#pollClose").addEventListener("click", closePoll);
  $("#pollApply").addEventListener("click", applyWinner);
  $("#pollReset").addEventListener("click", resetVotes);

  $("#resetAll").addEventListener("click", async () => {
    if (!confirm("Выключить мастер-класс и сбросить все настройки и голоса?")) return;
    try {
      await write(LIVE.path, { state: { live: false } }, "PUT");
    } catch (error) {
      toast(error.message);
    }
  });

  $("#reloadPreview").addEventListener("click", () => { $("#previewFrame").src = "/"; });
}

/* ---------- голосование ---------- */

function startPoll(kind) {
  const preset = POLLS[kind];
  if (!preset) return;
  pollKind = kind;
  markSegmented($("#segPoll"), kind);
  const id = `p${Date.now().toString(36)}`;
  patch({
    live: true,
    poll: {
      id,
      open: true,
      kind,
      title: preset.title,
      options: preset.options.map((option, index) => ({ key: `o${index + 1}`, label: option.label, value: option.value }))
    }
  }, { now: true });
}

async function closePoll() {
  try {
    await write(`${STATE_PATH}/poll`, { open: false }, "PATCH");
  } catch (error) {
    toast(error.message);
  }
}

async function resetVotes() {
  try {
    await write(`${LIVE.path}/votes`, null, "DELETE");
  } catch (error) {
    toast(error.message);
  }
}

function leader() {
  const poll = state.poll;
  if (!poll.options.length) return null;
  const { counts, total } = countVotes(votes, poll);
  if (!total) return null;
  const sorted = [...poll.options].sort((a, b) => counts[b.key] - counts[a.key]);
  if (sorted.length > 1 && counts[sorted[0].key] === counts[sorted[1].key]) return null; // ничья
  return sorted[0];
}

function applyWinner() {
  const winner = leader();
  if (!winner) { toast("Пока нет явного победителя"); return; }
  const poll = state.poll;
  const update = { poll: { id: poll.id, open: false, kind: poll.kind, title: poll.title, options: poll.options } };
  if (poll.kind === "accent") update.accent = winner.value;
  else if (poll.kind === "accent2") update.accent2 = winner.value;
  else if (poll.kind === "font") update.font = winner.value;
  else if (poll.kind === "theme") update.theme = winner.value;
  else update.banner = { on: true, text: `Выбор зала: ${winner.label}`, tone: "gold" };
  seq.burst += 1;
  update.burst = { seq: seq.burst, kind: "confetti" };
  patch(update, { now: true });
}

/* ---------- отрисовка ---------- */

function renderResults() {
  const poll = state.poll;
  const box = $("#results");
  if (!poll.options.length) { box.replaceChildren(); return; }
  const { counts, total } = countVotes(votes, poll);
  const top = leader();
  box.replaceChildren(
    ...poll.options.map((option) => {
      const share = total ? Math.round((counts[option.key] / total) * 100) : 0;
      const row = el("div", { class: "result", "data-leader": String(top?.key === option.key) }, [
        el("span", { text: option.label }),
        el("span", { text: `${counts[option.key]} · ${share}%` })
      ]);
      row.style.setProperty("--share", `${share}%`);
      return row;
    }),
    el("div", { class: "results__total", text: `${poll.open ? "Голосование идёт" : "Голосование закрыто"} · всего голосов: ${total}` })
  );
  $("#pollApply").disabled = !top;
}

function render() {
  const master = $("#master");
  master.setAttribute("aria-checked", String(state.live));
  $("#masterHint").textContent = state.live
    ? "Идёт: зрители видят изменения на телефонах."
    : "Выключено: у зрителей сайт выглядит как обычно.";

  markSegmented($("#segTheme"), state.theme);
  markSegmented($("#segFont"), state.font);
  markSegmented($("#segLang"), state.lang);
  markSwatches($("#swAccent"), state.accent);
  markSwatches($("#swAccent2"), state.accent2);

  const scale = $("#scale");
  if (document.activeElement !== scale) {
    scale.value = String(Math.round(state.scale * 100));
    $("#scaleOut").textContent = `${scale.value}%`;
  }
  const bannerText = $("#bannerText");
  if (document.activeElement !== bannerText && state.banner.text) bannerText.value = state.banner.text;

  seq.follow = Math.max(seq.follow, state.follow.seq);
  seq.burst = Math.max(seq.burst, state.burst.seq);

  $("#pollClose").disabled = !state.poll.open;
  $("#pollStart").textContent = state.poll.open ? "Запустить новое" : "Запустить";
  renderResults();
}

/* ---------- вход и запуск ---------- */

function showPanel(signedIn) {
  $("#login").hidden = signedIn || !needsLogin();
  $("#panel").hidden = needsLogin() && !signedIn;
  $("#logout").hidden = !needsLogin() || !signedIn;
  $("#openWarn").hidden = needsLogin();
}

async function start() {
  if (!isConfigured()) {
    toast("В src/live/config.js не указан databaseURL");
    return;
  }

  buildControls();
  render();

  const signedIn = (await restoreSession()) !== "" || isSignedIn();
  showPanel(signedIn);

  $("#loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const error = $("#loginError");
    error.hidden = true;
    try {
      await signIn($("#email").value.trim(), $("#password").value);
      $("#password").value = "";
      showPanel(true);
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    }
  });

  $("#logout").addEventListener("click", () => {
    signOut();
    showPanel(false);
  });

  subscribe(
    LIVE.path,
    (tree) => {
      hasData = true;
      state = sanitizeState(tree?.state);
      votes = tree?.votes && typeof tree.votes === "object" ? tree.votes : null;
      render();
    },
    (status) => {
      $("#conn").dataset.state = status;
      $("#connText").textContent = status === "online" ? "На связи" : status === "offline" ? "Нет связи" : "Подключение…";
      if (status === "online" && !hasData) render();
    }
  );
}

start();
