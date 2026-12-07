// Общая схема состояния. Зритель НИКОГДА не вставляет данные из базы как HTML:
// всё проходит через sanitizeState(), в DOM попадают только проверенные значения.

export const SECTIONS = [
  { id: "hero", ru: "Старт", kk: "Басты бет" },
  { id: "intro", ru: "Мир технологий", kk: "Технологиялар әлемі" },
  { id: "directions", ru: "Направления", kk: "Бағыттар" },
  { id: "works", ru: "Работы", kk: "Жұмыстар" },
  { id: "create", ru: "QR-код", kk: "QR-код" },
  { id: "future", ru: "Будущее", kk: "Болашақ" }
];

export const ACCENTS = [
  { value: "#00afca", ru: "Бирюзовый" },
  { value: "#a259ff", ru: "Фиолетовый" },
  { value: "#0acf83", ru: "Зелёный" },
  { value: "#3b82f6", ru: "Синий" },
  { value: "#ff6b57", ru: "Коралловый" },
  { value: "#ec4899", ru: "Розовый" }
];

export const ACCENTS_2 = [
  { value: "#f2c14e", ru: "Золотой" },
  { value: "#ff8a3d", ru: "Оранжевый" },
  { value: "#5eead4", ru: "Мятный" },
  { value: "#f472b6", ru: "Розовый" },
  { value: "#a3e635", ru: "Лайм" }
];

export const FONTS = [
  { key: "", ru: "Как на сайте" },
  { key: "system", ru: "Системный" },
  { key: "serif", ru: "С засечками" },
  { key: "mono", ru: "Код" },
  { key: "rounded", ru: "Округлый" }
];

export const TONES = ["info", "gold", "alert"];
export const LANGS = ["ru", "kk"];
export const THEMES = ["light", "dark"];

const HEX = /^#[0-9a-f]{6}$/i;
const KEY = /^[a-z0-9_-]{1,16}$/i;
const ID = /^[a-z0-9_-]{1,32}$/i;

const text = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
const int = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0);
const pick = (value, list) => (list.includes(value) ? value : "");

// Firebase хранит массивы как объекты {"0":…,"1":…}, поэтому принимаем оба вида.
const asList = (value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    return Object.keys(value).sort((a, b) => Number(a) - Number(b)).map((key) => value[key]);
  }
  return [];
};

export function sanitizePoll(raw) {
  const poll = raw && typeof raw === "object" ? raw : {};
  const id = ID.test(poll.id) ? poll.id : "";
  const options = asList(poll.options)
    .map((option) => ({
      key: KEY.test(option?.key) ? option.key : "",
      label: text(option?.label, 40),
      value: text(option?.value, 30)
    }))
    .filter((option) => option.key && option.label)
    .slice(0, 6);
  return {
    id,
    open: poll.open === true && !!id && options.length >= 2,
    kind: pick(poll.kind, ["accent", "accent2", "font", "theme", "idea"]),
    title: text(poll.title, 80),
    options
  };
}

export function sanitizeState(raw) {
  const state = raw && typeof raw === "object" ? raw : {};
  const scale = Number(state.scale);
  const banner = state.banner && typeof state.banner === "object" ? state.banner : {};
  const follow = state.follow && typeof state.follow === "object" ? state.follow : {};
  const burst = state.burst && typeof state.burst === "object" ? state.burst : {};
  return {
    live: state.live === true,
    theme: pick(state.theme, THEMES),
    accent: HEX.test(state.accent) ? state.accent.toLowerCase() : "",
    accent2: HEX.test(state.accent2) ? state.accent2.toLowerCase() : "",
    font: pick(state.font, FONTS.map((font) => font.key).filter(Boolean)),
    scale: Number.isFinite(scale) ? Math.min(1.25, Math.max(0.9, scale)) : 1,
    lang: pick(state.lang, LANGS),
    banner: {
      on: banner.on === true && text(banner.text, 140).length > 0,
      text: text(banner.text, 140),
      tone: TONES.includes(banner.tone) ? banner.tone : "info"
    },
    follow: {
      section: pick(follow.section, SECTIONS.map((section) => section.id)),
      seq: int(follow.seq)
    },
    burst: {
      seq: int(burst.seq),
      kind: burst.kind === "impulse" ? "impulse" : "confetti"
    },
    poll: sanitizePoll(state.poll)
  };
}

export function countVotes(votesNode, poll) {
  const counts = Object.fromEntries(poll.options.map((option) => [option.key, 0]));
  const byClient = votesNode && typeof votesNode === "object" ? votesNode[poll.id] : null;
  if (byClient && typeof byClient === "object") {
    Object.values(byClient).forEach((choice) => {
      if (typeof choice === "string" && choice in counts) counts[choice] += 1;
    });
  }
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return { counts, total };
}
