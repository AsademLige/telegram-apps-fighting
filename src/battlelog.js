import { apiRequest } from './api.js';
import { MODE } from './modes/registry.js';
import { S, state } from './state.js';
import { stopTelemetry, telemetryRecord } from './telemetry.js';
import { updateEnergyState } from './ui/hud.js';

/*
 * Журнал боя уходит на сервер дельтами, поэтому финальный запрос обязан нести только
 * неотправленный хвост: полный журнал на 300 событий весит ~87 КБ и на слабом канале
 * не докачивается вовсе (nginx 408, бой навсегда остаётся status=started), хотя сервер
 * к моменту финиша почти всё уже получил. Ответ /battle/log приносит точное число
 * сохранённых событий — по нему и решаем, нужно ли вообще что-то класть в тело финиша.
 */
const LOG_FLUSH_THRESHOLD = 10;
const FLUSH_TIMEOUT_MS = 15000;
// Заведомо ниже client_body_timeout nginx (60 с): успеть отвалиться и повториться,
// пока запрос ещё можно спасти, а не ждать смерти соединения на стороне сервера.
const FINISH_TIMEOUT_MS = 30000;
const FINISH_ATTEMPTS = 3;
const FINISH_BACKOFF_MS = [900, 2600];
// На pagehide у запроса одна попытка и несколько секунд жизни страницы; тело крупнее
// 60 КБ браузер с keepalive просто не отправит.
const PAGEHIDE_FINISH_TIMEOUT_MS = 4500;
const PAGEHIDE_BODY_LIMIT = 56000;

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
  const entry = { seq: state.nextSeq++, ts, action, extra };
  state.log.push(entry);
  if (state.log.length - state.logSent >= LOG_FLUSH_THRESHOLD || action === "start") void flushLogs(false);
}

async function flushLogs(force = false, waited = false) {
  if (!S.apiReady || !S.battle) return false;
  if (S.logFlushInFlight) {
    // Занятый флаг больше не означает «пропустить»: принудительный сброс обязан
    // дождаться висит-запроса, иначе хвост журнала не уйдёт никогда.
    if (!force || waited) return false;
    await S.logFlushInFlight.catch(() => {});
    return flushLogs(true, true);
  }
  const start = state.logSent;
  const batch = state.log.slice(start);
  if (!batch.length) return true;
  S.logFlushInFlight = (async () => {
    try {
      const payload = await apiRequest("/battle/log",
        { method: "POST", body: JSON.stringify({ logs: batch }) }, FLUSH_TIMEOUT_MS);
      state.logSent = Math.max(state.logSent, start + batch.length);
      if (Number.isFinite(Number(payload.total))) state.logServerTotal = Number(payload.total);
      return true;
    } catch (error) {
      console.warn("[battle-log] send failed", error);
      return false;
    } finally {
      S.logFlushInFlight = null;
    }
  })();
  return S.logFlushInFlight;
}

/*
 * Что положить в тело /raid|battle/finish. Если дельты подтверждены и сервер знает
 * столько же событий, сколько есть у клиента, журнал в финише не нужен вообще.
 */
function finishLogs(flushed) {
  if (!flushed) return state.log.slice(state.logSent);
  const known = state.logServerTotal;
  if (Number.isFinite(known) && known < state.log.length) return state.log;
  return [];
}

async function postFinish(result, logs, opts = {}) {
  const { timeoutMs, ...fetchOpts } = opts;
  const body = JSON.stringify({ result, logs });
  const attempts = fetchOpts.keepalive ? 1 : FINISH_ATTEMPTS;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await apiRequest(MODE.api.finish, { method: "POST", body, ...fetchOpts },
        timeoutMs || FINISH_TIMEOUT_MS);
    } catch (error) {
      if (attempt >= attempts || !isRetryable(error)) throw error;
      console.warn(`[battle] finish attempt ${attempt} failed`, error);
      await sleep(FINISH_BACKOFF_MS[attempt - 1] || FINISH_BACKOFF_MS[0]);
    }
  }
  return null;
}

export async function finishBattle(result, opts = {}) {
  if (state.finishingPromise) return state.finishingPromise;
  if (!S.apiReady || !S.battle) return false;
  // Повтор после сбоя разрешён, но по тому же итогу: терминальное событие в журнале одно.
  if (state.finished || (state.terminalLogged && state.terminalResult !== result)) return false;
  state.finishingPromise = (async () => {
    try {
      await stopTelemetry();
      if (!state.terminalLogged) {
        state.terminalResult = result;
        gameLog(result === "death" ? "death" : "victory", { enemy_hp: state.enemyHP, max_hp: state.enemyMaxHP });
        state.terminalLogged = true;
      }
      const flushed = await flushLogs(true);
      let logs = finishLogs(flushed);
      if (opts.keepalive && new Blob([JSON.stringify({ result, logs })]).size > PAGEHIDE_BODY_LIMIT) {
        // Целиком журнал через keepalive не пролезет, а пустое тело на pagehide
        // бессмысленно: сервер и так всё знает, дошлём результат при следующем входе.
        if (!logs.length) return false;
        logs = state.log.slice(state.logSent);
      }
      const payload = await postFinish(state.terminalResult, logs, opts);
      if (!payload) return false;
      state.finished = true;
      state.logSent = state.log.length;
      MODE.onFinishResult(payload);
      console.info("[battle] server validation:", payload.validation ?? payload.attempt);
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
 * Спасательный финиш: собственный keepalive-запрос, независимый от in-flight
 * промиса. Навигация (reload при возврате во вкладку, закрытие вебвью) убивает
 * обычные fetch'и вместе со страницей — в логах сервера это выглядит как
 * «OPTIONS /raid/finish 200, а POST нет вовсе». keepalive с закэшированным
 * префлайтом переживает страницу, поэтому итог уносим им и только им.
 */
const RESCUE_SUFFIX_EVENTS = 40;
const RESCUE_HIDE_DELAY_MS = 5000;
let rescueTimer = null;

export function rescueFinish(force = false) {
  if (!S.apiReady || !S.battle) return false;
  if (!state.terminalLogged || state.finished || state.rescueSent) return false;
  // Без force не мешаем живому финишу: страница ещё работает, он может успеть сам.
  if (state.finishingPromise && !force) return false;
  state.rescueSent = true;
  let logs = state.log.slice(state.logSent);
  if (new Blob([JSON.stringify({ result: state.terminalResult, logs })]).size > PAGEHIDE_BODY_LIMIT) {
    // Хвоста с терминальным событием достаточно: сервер мержит события по seq,
    // дубликаты схлопываются, голову он уже получил дельтами.
    logs = state.log.slice(-RESCUE_SUFFIX_EVENTS);
  }
  postFinish(state.terminalResult, logs, { keepalive: true, timeoutMs: PAGEHIDE_FINISH_TIMEOUT_MS })
    .catch(() => {});
  return true;
}

function keepaliveFlushPending() {
  const pending = state.log.slice(state.logSent);
  if (!pending.length) return;
  apiRequest("/battle/log",
    { method: "POST", body: JSON.stringify({ logs: pending }), keepalive: true }, 5000)
    .then(payload => {
      if (Number.isFinite(Number(payload.total))) state.logServerTotal = Number(payload.total);
      state.logSent = Math.max(state.logSent, state.log.length);
    })
    .catch(() => {});
}

/*
 * pagehide — последний шанс что-то отправить: мини-апп на мобильном умирает раньше
 * ответа сервера. Дельту уносим всегда, а итог боя — спасательным финишем: раньше
 * на этом месте висел 87-килобайтный POST, который не досылался никогда.
 */
window.addEventListener("pagehide", () => {
  if (!S.apiReady || !S.battle) return;
  if (!rescueFinish(true)) keepaliveFlushPending();
});

// Фон без pagehide: мобильное вебвью ОС может убить молча, а возврат во вкладку
// перезагружает страницу (boot.js) — оба момента страхуем тем же финишем.
window.addEventListener("visibilitychange", () => {
  if (!S.apiReady || !S.battle) return;
  if (document.visibilityState === "hidden") {
    if (!rescueFinish(false)) keepaliveFlushPending();
    if (state.terminalLogged && !state.finished && !state.rescueSent) {
      clearTimeout(rescueTimer);
      rescueTimer = setTimeout(() => rescueFinish(true), RESCUE_HIDE_DELAY_MS);
    }
  } else {
    clearTimeout(rescueTimer);
  }
});
