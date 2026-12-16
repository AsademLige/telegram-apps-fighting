// ?debug=1: автономный запуск без Telegram и без API — сразу бой с подставным
// противником, чтобы смотреть спрайты, урон и кровь.
export const DEBUG_MODE = Boolean(window.FIGHTING_DEBUG_BOOT);

export const tg = DEBUG_MODE ? null : (window.Telegram?.WebApp || null);

// Какой это бой — охота, рейд или дуэль — решает стартовый параметр Telegram.
// Разбирает его реестр режимов (modes/registry.js), здесь остаётся сырое значение.
export const startParamRaw = tg?.initDataUnsafe?.start_param || "";

if (!DEBUG_MODE && tg) { tg.ready(); tg.expand(); }

window.BATTLE_API_URL = window.BATTLE_API_URL || "https://jesterapi.duckdns.org";

export const initData = DEBUG_MODE ? "" : (tg?.initData || "");
