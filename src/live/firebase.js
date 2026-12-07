// Минимальный клиент Firebase Realtime Database поверх REST + Server-Sent Events.
// Без SDK и без зависимостей: чтение — EventSource, запись — fetch, вход — Identity Toolkit REST.
import { LIVE } from "./config.js";

const BASE = LIVE.databaseURL.replace(/\/+$/, "");
const SESSION_KEY = "po-live-session";

export const isConfigured = () => /^https?:\/\/.+/.test(BASE);
export const needsLogin = () => Boolean(LIVE.apiKey);

/* ---------- локальное дерево (put / patch события Firebase) ---------- */

function setPath(tree, keys, value) {
  if (!keys.length) return value ?? null;
  const [head, ...rest] = keys;
  const node = tree && typeof tree === "object" ? { ...tree } : {};
  const next = setPath(node[head], rest, value);
  if (next === null || next === undefined) delete node[head];
  else node[head] = next;
  return Object.keys(node).length ? node : null;
}

export function applyEvent(tree, path, data, merge) {
  const base = String(path || "/").split("/").filter(Boolean);
  if (!merge) return setPath(tree, base, data);
  let next = tree;
  Object.entries(data || {}).forEach(([key, value]) => {
    next = setPath(next, base.concat(key.split("/").filter(Boolean)), value);
  });
  return next;
}

/* ---------- чтение в реальном времени ---------- */

export function subscribe(path, onData, onStatus = () => {}) {
  let source = null;
  let tree = null;
  let retryTimer = 0;
  let retries = 0;
  let lastBeat = Date.now();
  let stopped = false;

  const connect = () => {
    if (stopped) return;
    source?.close();
    tree = null;
    onStatus("connecting");
    source = new EventSource(`${BASE}/${path}.json`);

    source.addEventListener("open", () => {
      retries = 0;
      lastBeat = Date.now();
      onStatus("online");
    });

    const handler = (merge) => (event) => {
      lastBeat = Date.now();
      try {
        const message = JSON.parse(event.data);
        tree = applyEvent(tree, message.path, message.data, merge);
        onData(tree);
      } catch (error) {
        console.warn("[live] bad event", error);
      }
    };
    source.addEventListener("put", handler(false));
    source.addEventListener("patch", handler(true));
    source.addEventListener("keep-alive", () => { lastBeat = Date.now(); });
    source.addEventListener("cancel", () => schedule());
    source.addEventListener("auth_revoked", () => schedule());
    source.addEventListener("error", () => {
      onStatus("offline");
      if (source.readyState === EventSource.CLOSED) schedule();
    });
  };

  const schedule = () => {
    source?.close();
    clearTimeout(retryTimer);
    retries += 1;
    retryTimer = setTimeout(connect, Math.min(15000, 1000 * 2 ** Math.min(retries, 4)));
  };

  // Firebase шлёт keep-alive каждые ~30 с. Тишина дольше 75 с — соединение «зависло».
  const watchdog = setInterval(() => {
    if (!stopped && Date.now() - lastBeat > 75000) schedule();
  }, 15000);

  // Телефон в кармане усыпляет вкладку — при возврате пересобираем соединение.
  const onVisible = () => { if (!document.hidden && !stopped) connect(); };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", connect);

  connect();

  return () => {
    stopped = true;
    clearInterval(watchdog);
    clearTimeout(retryTimer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", connect);
    source?.close();
  };
}

/* ---------- вход (только если указан apiKey) ---------- */

let session = null; // { idToken, refreshToken, expiresAt, email }

function saveSession() {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ refreshToken: session.refreshToken, email: session.email }));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch (error) { /* хранилище недоступно */ }
}

const AUTH_ERRORS = {
  EMAIL_NOT_FOUND: "Такого пользователя нет",
  INVALID_PASSWORD: "Неверный пароль",
  INVALID_LOGIN_CREDENTIALS: "Неверная почта или пароль",
  USER_DISABLED: "Пользователь отключён",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Слишком много попыток, подожди пару минут",
  OPERATION_NOT_ALLOWED: "В Firebase не включён вход по Email/Password",
  API_KEY_INVALID: "Неверный apiKey в config.js",
  INVALID_EMAIL: "Некорректная почта"
};

function authError(code) {
  const key = String(code || "").split(" ")[0];
  return new Error(AUTH_ERRORS[key] || `Ошибка входа: ${code || "нет связи"}`);
}

export async function signIn(email, password) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(LIVE.apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw authError(body?.error?.message);
  session = {
    idToken: body.idToken,
    refreshToken: body.refreshToken,
    expiresAt: Date.now() + Number(body.expiresIn || 3600) * 1000,
    email: body.email || email
  };
  saveSession();
  return session.email;
}

async function refresh(refreshToken) {
  const response = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(LIVE.apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw authError(body?.error?.message);
  session = {
    idToken: body.id_token,
    refreshToken: body.refresh_token,
    expiresAt: Date.now() + Number(body.expires_in || 3600) * 1000,
    email: session?.email || ""
  };
  saveSession();
}

export async function restoreSession() {
  if (!needsLogin()) return "";
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    if (!saved?.refreshToken) return "";
    session = { email: saved.email || "" };
    await refresh(saved.refreshToken);
    return session.email;
  } catch (error) {
    session = null;
    return "";
  }
}

export function signOut() {
  session = null;
  saveSession();
}

export const isSignedIn = () => Boolean(session?.idToken);

async function token() {
  if (!needsLogin()) return "";
  if (!session) throw new Error("Сначала войди в пульт");
  if (Date.now() > session.expiresAt - 5 * 60 * 1000) await refresh(session.refreshToken);
  return session.idToken;
}

/* ---------- запись ---------- */

export async function write(path, data, method = "PUT", { signed = true } = {}) {
  const idToken = signed ? await token() : "";
  const query = idToken ? `?auth=${encodeURIComponent(idToken)}` : "";
  let response;
  try {
    response = await fetch(`${BASE}/${path}.json${query}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : JSON.stringify(data)
    });
  } catch (error) {
    throw new Error("Нет связи с базой");
  }
  if (!response.ok) {
    const error = new Error(response.status === 401 ? "База отклонила запись: нет прав (проверь правила Firebase)" : `Ошибка записи (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return response.json().catch(() => null);
}
