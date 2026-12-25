/*
 * Поток вводов живёт в памяти и уходит на сервер одним gzip-телом в /finish
 * (см. battlelog.js). Серверу нужен физический след: pointerdown/keydown против
 * тапов. Буфер ограничен сверху: pointermove на длинном бою растёт быстрее
 * журнала, а для эвристик серверу достаточно свежего хвоста.
 */
const INPUT_KINDS = new Set(["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown"]);
const INPUTS_BUFFER_LIMIT = 4000;
const POINTERMOVE_THROTTLE_MS = 100;

export const telemetry = {
  events: [], seq: 0, lastMoveAt: 0,
  active: false, stopped: false, listenersBound: false, lastInput: null,
};

export function telemetryRecord(kind, e = null) {
  if (!telemetry.active || telemetry.stopped || !INPUT_KINDS.has(kind)) return;
  const now = Date.now();
  const item = { kind, seq: ++telemetry.seq, client_ts: now, x: null, y: null, trusted: true };

  if (e) {
    item.trusted = e.isTrusted !== false;
    const rect = e.currentTarget?.getBoundingClientRect?.() || document.getElementById("input-zone")?.getBoundingClientRect?.();
    if (rect && typeof e.clientX === "number") {
      item.x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      item.y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    }
  }
  telemetry.events.push(item);
  if (telemetry.events.length > INPUTS_BUFFER_LIMIT) {
    telemetry.events.splice(0, telemetry.events.length - INPUTS_BUFFER_LIMIT);
  }
  if (kind === "pointerdown" || kind === "keydown") {
    telemetry.lastInput = { seq: item.seq, kind, ts: now, trusted: item.trusted };
  }
  return item.seq;
}

export function takeTelemetryEvents() {
  return telemetry.events;
}

export function resetTelemetry() {
  telemetry.events.length = 0;
  telemetry.seq = 0;
  telemetry.lastInput = null;
  telemetry.stopped = false;
}

export function stopTelemetry() {
  telemetry.stopped = true;
  telemetry.active = false;
}

export function startTelemetry() {
  if (telemetry.active && !telemetry.stopped) return;
  resetTelemetry();
  telemetry.active = true;

  if (!telemetry.listenersBound) {
    telemetry.listenersBound = true;
    const zone = document.getElementById("input-zone");
    if (zone) {
      zone.addEventListener("pointerdown", e => telemetryRecord("pointerdown", e));
      zone.addEventListener("pointerup", e => telemetryRecord("pointerup", e));
      zone.addEventListener("pointercancel", e => telemetryRecord("pointercancel", e));
      zone.addEventListener("pointermove", e => {
        const now = performance.now();
        if (now - telemetry.lastMoveAt < POINTERMOVE_THROTTLE_MS) return;
        telemetry.lastMoveAt = now;
        telemetryRecord("pointermove", e);
      });
    }
    document.addEventListener("keydown", e => {
      if (e.code === "Space") telemetryRecord("keydown", e);
    }, { passive: true });
  }
}
