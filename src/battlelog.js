import { apiRequest } from './api.js';
import { compactEntry, compactInput, num } from './finishwire.js';
import { MODE } from './modes/registry.js';
import { S, state } from './state.js';
import { stopTelemetry, takeTelemetryEvents } from './telemetry.js';
import { updateEnergyState } from './ui/hud.js';

/*
 * Транспорт v2: журнал и поток вводов живут в памяти до конца боя и уходят одним
 * финальным запросом — компактные ключи, gzip-тело (CompressionStream с откатом
 * на plain JSON). Целый журнал сервер проверяет реплеем, неполный засчитывает
 * льготной веткой (grace) по заявленному итогу.
 * От /battle/log осталась единственная пинг-отправка на старте: она переводит
 * battle prepared -> started и сообщает боту о начале боя.
 */
const START_PING_TIMEOUT_MS = 8000;
const FINISH_TIMEOUT_MS = 30000;
const FINISH_ATTEMPTS = 3;
const FINISH_BACKOFF_MS = [900, 2600];
// Компактный журнал gzip-ится в единицы КБ, поэтому keepalive-спасение уносит его целиком.
const PAGEHIDE_FINISH_TIMEOUT_MS = 4500;
const PENDING_KEY = "fighting_pending_finish";
const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Повторяем только транспортные сбои: 409/400/404 — это отказ по содержимому, он
// не станет другим при второй отправке тех же событий.
function isRetryable(error) {
  if (!error) return false;
  if (error.timeout || !error.status) return true;
  return error.status === 408 || error.status === 429 || error.status >= 500;
}

export function gameLog(action, extra = {}, ts = Date.now()) {
  state.log.push({ seq: state.nextSeq++, ts, action, extra });
  if (action === "start") void startPing();
}

async function startPing() {
  if (!S.apiReady || !S.battle) return;
  try {
    await apiRequest("/battle/log",
      { method: "POST", body: JSON.stringify({ logs: [state.log[0]] }) }, START_PING_TIMEOUT_MS);
  } catch (error) {
    console.warn("[battle-log] start ping failed", error);
  }
}

export function buildFinishBody(result) {
  const body = {
    v: 2,
    result,
    logs: state.log.map(compactEntry),
    inputs: takeTelemetryEvents().map(compactInput)
  };
  const battleStarted = num(S.battle && S.battle.started_timestamp);
  // bt привязывает финиш к конкретной жизни боя: /battle/restart меняет
  // started_timestamp, и отложенный финал прошлой попытки не должен закрыть
  // начатую заново попытку.
  if (battleStarted) body.bt = battleStarted;
  return body;
}

async function gzipText(text) {
  if (typeof CompressionStream !== "function") return null;
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return await new Response(stream).blob();
  } catch (error) {
    console.warn("[battle] gzip failed", error);
    return null;
  }
}

function finishRequestInit(body, keepalive) {
  const init = { method: "POST", body };
  if (body instanceof Blob) {
    // Content-Encoding — forbidden header для fetch, поэтому флаг сжатия едет
    // своим заголовком, который сервер читает в read_finish_payload.
    init.headers = { "Content-Type": "application/gzip", "X-Encoding": "gzip" };
  }
  if (keepalive) init.keepalive = true;
  return init;
}

async function postFinish(path, body, opts = {}) {
  const { keepalive = false, timeoutMs = FINISH_TIMEOUT_MS, attempts } = opts;
  const maxAttempts = attempts || (keepalive ? 1 : FINISH_ATTEMPTS);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await apiRequest(path, finishRequestInit(body, keepalive), timeoutMs);
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryable(error)) throw error;
      console.warn(`[battle] finish attempt ${attempt} failed`, error);
      await sleep(FINISH_BACKOFF_MS[attempt - 1] || FINISH_BACKOFF_MS[0]);
    }
  }
  return null;
}

function savePending(bodyObj) {
  if (!S.battle) return false;
  let payload = bodyObj;
  // Квота localStorage на мобильных WebView кончается раньше, чем кажется:
  // при переполнении пробуем ещё раз без потока вводов — журнал дороже.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify({
        api: MODE.api.finish, battleId: S.battle.id, at: Date.now(), payload
      }));
      return true;
    } catch (error) {
      payload = { ...payload, inputs: [] };
    }
  }
  return false;
}

function clearPending() {
  try { localStorage.removeItem(PENDING_KEY); } catch (error) { /* приватный режим */ }
}

async function prepareFinishBody() {
  if (!state.pendingBody) state.pendingBody = buildFinishBody(state.terminalResult);
  if (!state.pendingJson) state.pendingJson = JSON.stringify(state.pendingBody);
  if (state.pendingBlob === null || state.pendingBlob === undefined) {
    state.pendingBlob = await gzipText(state.pendingJson);
  }
  return state.pendingBody;
}

export async function finishBattle(result, opts = {}) {
  if (state.finishingPromise) return state.finishingPromise;
  if (!S.apiReady || !S.battle) return false;
  // Повтор после сбоя разрешён, но по тому же итогу: терминальное событие в журнале одно.
  if (state.finished || (state.terminalLogged && state.terminalResult !== result)) return false;
  state.finishingPromise = (async () => {
    try {
      stopTelemetry();
      if (!state.terminalLogged) {
        state.terminalResult = result;
        gameLog(result === "death" ? "death" : "victory",
          { dealt_damage: Math.max(0, num(state.enemyStartHP) - num(state.enemyHP)) });
        state.terminalLogged = true;
      }
      await prepareFinishBody();
      savePending(state.pendingBody);
      const payload = await postFinish(MODE.api.finish, state.pendingBlob || state.pendingJson, opts);
      if (!payload) return false;
      state.finished = true;
      clearPending();
      MODE.onFinishResult(payload);
      console.info("[battle] server validation:", payload.validation ?? payload.attempt,
        payload.grace ? "grace" : "");
      return Boolean(payload.reward_allowed || (payload.validation && payload.validation.valid));
    } catch (error) {
      console.error("[battle] finish failed", error);
      MODE.onFinishError(error);
      return false;
    } finally {
      state.finishingPromise = null;
      updateEnergyState();
    }
  })();
  updateEnergyState();
  return state.finishingPromise;
}

/*
 * Спасательный финиш: keepalive-запрос, независимый от in-flight промиса и от
 * жизни страницы. Тело (pendingBlob) собрано и сжато ещё на старте финиша,
 * поэтому навигация не застигает клиента в момент сборки журнала.
 */
const RESCUE_HIDE_DELAY_MS = 5000;
let rescueTimer = null;

export function rescueFinish(force = false) {
  if (!S.apiReady || !S.battle) return false;
  if (!state.terminalLogged || state.finished || state.rescueSent) return false;
  // Без force не мешаем живому финишу: страница ещё работает, он может успеть сам.
  if (state.finishingPromise && !force) return false;
  state.rescueSent = true;
  const body = state.pendingBlob || state.pendingJson ||
    JSON.stringify(buildFinishBody(state.terminalResult));
  postFinish(MODE.api.finish, body, { keepalive: true, timeoutMs: PAGEHIDE_FINISH_TIMEOUT_MS })
    .catch(() => {});
  return true;
}

/*
 * Восстановление после смерти страницы: финал прошлой попытки лежит в
 * localStorage, бой на сервере всё ещё активен. Отправляем его до входа в
 * интерфейс; после успеха страницу перезагружаем, чтобы состояние боя
 * соответствовало серверу.
 */
export async function retryPendingFinish() {
  let raw = null;
  try { raw = localStorage.getItem(PENDING_KEY); } catch (error) { return false; }
  if (!raw) return false;

  let pending;
  try { pending = JSON.parse(raw); } catch (error) { clearPending(); return false; }
  const sameBattle = S.battle && String(S.battle.id) === String(pending.battleId);
  if (!sameBattle || !pending.payload || Date.now() - num(pending.at) > PENDING_TTL_MS) {
    clearPending();
    return false;
  }

  const json = JSON.stringify(pending.payload);
  const blob = await gzipText(json);
  try {
    // Одна попытка с коротким потолком: задерживать вход в мини-апп ради
    // прошлого боя нельзя; при сетевом сбое pending доживёт до следующего запуска.
    await postFinish(pending.api || MODE.api.finish, blob || json,
      { timeoutMs: 12000, attempts: 1 });
    clearPending();
    return true;
  } catch (error) {
    if (error && Number.isFinite(error.status) && error.status >= 400 && error.status < 500) {
      clearPending();
    }
    return false;
  }
}

window.addEventListener("pagehide", () => {
  if (!S.apiReady || !S.battle) return;
  rescueFinish(true);
});

// Фон без pagehide: мобильное вебвью ОС может убить молча, а возврат во вкладку
// перезагружает страницу (boot.js) — оба момента страхуем тем же финишем.
window.addEventListener("visibilitychange", () => {
  if (!S.apiReady || !S.battle) return;
  if (document.visibilityState === "hidden") {
    rescueFinish(false);
    if (state.terminalLogged && !state.finished && !state.rescueSent) {
      clearTimeout(rescueTimer);
      rescueTimer = setTimeout(() => rescueFinish(true), RESCUE_HIDE_DELAY_MS);
    }
  } else {
    clearTimeout(rescueTimer);
  }
});
