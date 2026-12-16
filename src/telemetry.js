import { apiRequest } from './api.js';
import { S } from './state.js';

// Пакеты телеметрии и попытки добить очередь при остановке: страница мини-аппа
// живёт после pagehide меньше одного запроса, поэтому retry ограничен сверху.
const TELEMETRY_BATCH_LIMIT = 40;
const TELEMETRY_QUEUE_FLUSH_SIZE = 20;
const TELEMETRY_STOP_FLUSH_RETRIES = 3;
// Очередь растёт с частотой pointermove, а при недоступном эндпоинте устаревшие
// пакеты уже не нужны: держим свежий хвост, он решает корреляцию тапов.
const TELEMETRY_QUEUE_LIMIT = 400;
// Сколько ждать незакрытый запрос на остановке: висеть до бесконечности нельзя,
// за этим await стоит отправка результатов боя.
const TELEMETRY_STOP_WAIT_MS = 1200;

function untilSettled(promise, ms) {
  return Promise.race([
    promise.then(() => true, () => true),
    new Promise(resolve => setTimeout(() => resolve(false), ms))
  ]);
}

export const telemetry = {
  queue: [], seq: 0, flushTimer: null, lastMoveAt: 0, lastMoveX: null, lastMoveY: null,
  inInputZone: false, active: false, stopped: false, listenersBound: false, lastInput: null, flushInFlight: null,
};

function telemetryId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function telemetryRecord(kind, e = null, extra = {}) {
  if (!telemetry.active || telemetry.stopped) return;
  const now = Date.now();
  const item = {
    id: telemetryId(), seq: ++telemetry.seq, kind, client_ts: now, x: null, y: null,
    pointer_type: null, pressure: null, buttons: null, key: null, extra,
  };

  if (e) {
    item.pointer_type = e.pointerType || null;
    item.pressure = typeof e.pressure === "number" ? e.pressure : null;
    item.buttons = typeof e.buttons === "number" ? e.buttons : null;
    item.key = e.code || null;
    item.extra = { ...extra, trusted: e.isTrusted !== false };
    const rect = e.currentTarget?.getBoundingClientRect?.() || document.getElementById("input-zone")?.getBoundingClientRect?.();
    if (rect && typeof e.clientX === "number") {
      item.x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      item.y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    }
  }
  telemetry.queue.push(item);
  if (telemetry.queue.length > TELEMETRY_QUEUE_LIMIT) {
    telemetry.queue.splice(0, telemetry.queue.length - TELEMETRY_QUEUE_LIMIT);
  }
  if (kind === "pointerdown" || kind === "keydown") {
    telemetry.lastInput = { seq: item.seq, kind, ts: now, trusted: e ? e.isTrusted !== false : null, pointer_type: item.pointer_type };
  }
  if (telemetry.queue.length >= TELEMETRY_QUEUE_FLUSH_SIZE) void flushTelemetry(false);
  return item.seq;
}

async function flushTelemetry(force = false) {
  // Флаг in-flight не даёт уходить двум запросам сразу, но финальный сброс обязан
  // дождаться текущего и отправить остаток: иначе очередь ниже обнулится вместе с
  // последними вводами боя, а сервер увидит забег без физической подсказки.
  if (telemetry.flushInFlight) {
    if (!force) return telemetry.flushInFlight;
    if (!await untilSettled(telemetry.flushInFlight, TELEMETRY_STOP_WAIT_MS)) return;
  }
  if (!S.apiReady || !S.battle || !telemetry.queue.length) return;
  const batch = telemetry.queue.splice(0, TELEMETRY_BATCH_LIMIT);
  telemetry.flushInFlight = (async () => {
    try {
      await apiRequest("/battle/telemetry", {
        method: "POST",
        body: JSON.stringify({ battle_id: S.battle.id, events: batch })
      });
    } catch (error) {
      // 4xx — пакет отвергнут навсегда, и в начале очереди он заблокировал бы и все
      // следующие события; повторять имеет смысл только сетевые сбои.
      const rejected = error && error.status >= 400 && error.status < 500;
      if (!rejected) telemetry.queue.unshift(...batch);
      if (force) console.warn("[telemetry] send failed", error);
    } finally {
      telemetry.flushInFlight = null;
    }
  })();
  return telemetry.flushInFlight;
}

export async function stopTelemetry() {
  if (telemetry.stopped) return;
  telemetry.stopped = true;
  telemetry.active = false;
  if (telemetry.flushTimer) { clearInterval(telemetry.flushTimer); telemetry.flushTimer = null; }
  // Ошибка возвращает пакет в очередь, так что повтор ограничен сверху: страница
  // мини-аппа умирает быстрее, чем успевает бесконечный retry.
  for (let attempt = 0; attempt < TELEMETRY_STOP_FLUSH_RETRIES && telemetry.queue.length; attempt++) {
    await flushTelemetry(true);
    // Запрос ещё висит: следующие попытки только тянут время до отправки итогов боя.
    if (telemetry.flushInFlight) break;
  }
  telemetry.queue.length = 0;
}

export function startTelemetry() {
  if (telemetry.active && telemetry.flushTimer) return;
  telemetry.active = true;
  telemetry.stopped = false;
  if (telemetry.flushTimer) clearInterval(telemetry.flushTimer);
  telemetry.flushTimer = setInterval(() => {
    if (!telemetry.active || telemetry.stopped) return;
    void flushTelemetry(false);
  }, 300);

  if (!telemetry.listenersBound) {
    telemetry.listenersBound = true;
    document.addEventListener("visibilitychange", () => telemetryRecord(document.hidden ? "visibility_hidden" : "visibility_visible"));
    window.addEventListener("focus", () => telemetryRecord("focus"));
    window.addEventListener("blur", () => telemetryRecord("blur"));
    window.addEventListener("resize", () => telemetryRecord("resize", null, { w: window.innerWidth, h: window.innerHeight }));

    const zone = document.getElementById("input-zone");
    if (zone) {
      zone.addEventListener("pointerdown", e => telemetryRecord("pointerdown", e));
      zone.addEventListener("pointerup", e => telemetryRecord("pointerup", e));
      zone.addEventListener("pointercancel", e => telemetryRecord("pointercancel", e));
      zone.addEventListener("pointermove", e => {
        const now = performance.now();
        if (now - telemetry.lastMoveAt < 50) return;
        telemetry.lastMoveAt = now;
        telemetryRecord("pointermove", e);
      });
    }
    document.addEventListener("keydown", e => {
      if (e.code === "Space") telemetryRecord("keydown", e);
    }, { passive: true });
  }
  telemetryRecord("telemetry_start", null, { ua: navigator.userAgent.slice(0, 120) });
  telemetry.lastInput = null;
}

window.addEventListener("pagehide", () => { void stopTelemetry(); });
