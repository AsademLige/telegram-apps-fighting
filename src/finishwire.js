/*
 * Кодек wire-формата v2: каноническое событие журнала/телеметрии -> компактный
 * пакет. Модуль без DOM и сетевых импортов — его можно проверять изолированно.
 */

export const ACTION_CODES = { start: "S", round: "R", tap: "T", damage: "D", victory: "V", death: "X" };
export const KIND_CODES = { pointerdown: "pd", pointermove: "pm", pointerup: "pu", pointercancel: "pc", keydown: "kd" };
export const ZONE_BITS = [["critical", 1], ["required", 2], ["heal", 4], ["hit", 8]];

export function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Координаты сжимаем до тысячных: серверные эвристики сравнивают round(x, 3).
// left/right зон и time_offset НЕ трогаем — реплей сверяет их до 1e-7, округление
// на границе зоны превратил бы честное попадание в «промах».
export function roundCoord(value) {
  return Math.round(num(value) * 1000) / 1000;
}

export function compactEntry(entry) {
  const x = entry.extra || {};
  const out = { s: entry.seq, t: entry.ts, a: ACTION_CODES[entry.action] };
  let cx;
  if (entry.action === "start") {
    cx = { b: num(x.battle_id), hz: x.heal_zones ? 1 : 0 };
  } else if (entry.action === "round") {
    cx = { r: num(x.round, 1), d: num(x.difficulty, 1), rs: num(x.round_start) };
    if (x.timer_reset) cx.tr = 1;
    cx.z = (x.zones || []).map(z => {
      let bits = 0;
      for (const [name, bit] of ZONE_BITS) if (z[name]) bits |= bit;
      return [z.left, z.right, bits];
    });
  } else if (entry.action === "tap") {
    cx = { to: num(x.time_offset) };
    if (x.input_seq != null) cx.iq = num(x.input_seq);
  } else if (entry.action === "damage") {
    if (x.reason) cx = { r: x.reason };
  } else {
    cx = { dd: num(x.dealt_damage) };
  }
  if (cx) out.x = cx;
  return out;
}

export function compactInput(e) {
  const out = { k: KIND_CODES[e.kind] || e.kind, t: e.client_ts, q: e.seq };
  if (Number.isFinite(e.x)) out.x = roundCoord(e.x);
  if (Number.isFinite(e.y)) out.y = roundCoord(e.y);
  // u ставим только для нетрестового ввода: сервер трактует отсутствие как доверие.
  if (e.trusted === false) out.u = 1;
  return out;
}
