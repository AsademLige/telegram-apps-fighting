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

export async function apiRequest(path, options = {}) {
  if (DEBUG_MODE) throw new Error("API is disabled in debug mode");
  if (!initData) throw new Error("Telegram initData is unavailable");
  const response = await fetch(`${window.BATTLE_API_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", "X-Init-Data": initData, ...(options.headers || {}) }
  });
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
