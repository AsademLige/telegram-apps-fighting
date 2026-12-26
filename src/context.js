export const DEBUG_MODE = Boolean(window.FIGHTING_DEBUG_BOOT);

export const tg = DEBUG_MODE ? null : (window.Telegram?.WebApp || null);

export const startParamRaw = tg?.initDataUnsafe?.start_param || "";

if (!DEBUG_MODE && tg) { tg.ready(); tg.expand(); }

window.BATTLE_API_URL = window.BATTLE_API_URL || "https://jesterapi.duckdns.org";

export const initData = DEBUG_MODE ? "" : (tg?.initData || "");
