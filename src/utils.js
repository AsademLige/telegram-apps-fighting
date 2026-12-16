
export function formatHHMM(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatNumber(value) {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function parseBattleData(data) {
  if (data == null) return {};
  if (typeof data === "object") return data;
  try { return JSON.parse(data); } catch (_) { return {}; }
}

export function pluralRu(value, one, few, many) {
  const n = Math.abs(Math.floor(Number(value) || 0));
  const tail = n % 10, dozen = n % 100;
  if (tail === 1 && dozen !== 11) return one;
  if (tail >= 2 && tail <= 4 && (dozen < 10 || dozen >= 20)) return few;
  return many;
}

// Чат, в который ложится результат, приходит стартовым параметром: у охоты это
// просто "<chat_id>", у рейда — с префиксом режима.
export function startBodyFromParam(raw, prefix = "") {
  const parsed = Number.parseInt(String(raw || "").slice(prefix.length), 10);
  return Number.isSafeInteger(parsed) ? { chat_id: parsed } : {};
}
