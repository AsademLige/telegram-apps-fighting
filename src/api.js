import { DEBUG_MODE, initData } from './context.js';

export async function loadEnvConfig() {
  try {
    const response = await fetch('/.env');
    if (response.ok) {
      const text = await response.text();
      const lines = text.split('\n');
      for (const line of lines) {
        const match = line.match(/^\s*BATTLE_API_URL\s*=\s*(.+?)\s*$/);
        if (match) {
          window.BATTLE_API_URL = match[1].replace(/^["']|["']$/g, '');
          console.log("✅ BATTLE_API_URL загружен из .env:", window.BATTLE_API_URL);
          break;
        }
      }
    }
  } catch (error) {
    console.warn("⚠️ Файл .env не найден. Используется значение по умолчанию.");
  } finally {
    window.BATTLE_API_URL = window.BATTLE_API_URL.replace(/\/$/, "");
  }
}

/*
 * Запрос без потолка ожидания висит до тех пор, пока соединение не умрёт само: на
 * славом канале это минуты, и in-flight флаг журнала занимает навсегда. Значение
 * заведомо больше nginx client_body_timeout (60 с), поэтому мы отменяем только
 * действительно зависнувшие запросы, а не медленные.
 */
const DEFAULT_API_TIMEOUT_MS = 20000;

export async function apiRequest(path, options = {}, timeoutMs = DEFAULT_API_TIMEOUT_MS) {
  if (DEBUG_MODE) throw new Error("API is disabled in debug mode");
  if (!initData) throw new Error("Telegram initData is unavailable");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${window.BATTLE_API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "X-Init-Data": initData, ...(options.headers || {}) }
    });
  } catch (error) {
    if (error && error.name === "AbortError") {
      const timeout = new Error(`Request timed out after ${timeoutMs}ms`);
      timeout.timeout = true;
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.detail;
    const message = (detail && typeof detail === "object")
      ? (detail.message || detail.code || `HTTP ${response.status}`)
      : (detail || `HTTP ${response.status}`);
    const error = new Error(message);
    error.detail = detail;
    error.status = response.status;
    throw error;
  }
  return payload;
}
