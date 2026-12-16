/*
 * Рейд: тот же бой, но босс общий на чат, платим часовым кулдауном, а результат
 * уходит в общую полосу здоровья. Отдельного входа нет — режим приходит префиксом
 * стартового параметра ("raid_<chat_id>"), поэтому BotFather не меняется.
 */
import { BOSS_LABEL_RAID, RAID_START_PREFIX } from '../config.js';
import { startParamRaw } from '../context.js';
import { beginBattle, startGame } from '../slider/round.js';
import { S } from '../state.js';
import { setLoadingProgress } from '../ui/loader.js';
import { setPlayerInfo } from '../ui/hud.js';
import { paintRaidDossier, raidCooldownLeft, showRaidDossier, showRaidResult } from '../ui/raid.js';
import { formatHHMM, startBodyFromParam } from '../utils.js';

export const raidMode = {
  id: "raid",
  startPrefix: RAID_START_PREFIX,
  // Лог боя и телеметрия общие с охотой, различаются только точки входа.
  api: { state: "/raid", start: "/raid/start", finish: "/raid/finish", restart: "/battle/restart" },
  bossLabel: BOSS_LABEL_RAID,

  startBody() {
    return startBodyFromParam(startParamRaw, this.startPrefix);
  },

  // Знаменатель — полный запас общего босса, а monster_hp (pool) — только то,
  // сколько игрок способен съесть за одну попытку.
  enemyMaxHP(pool) {
    const raidMax = Number(S.tg_data.raid_max_hp);
    return (Number.isFinite(raidMax) && raidMax > 0) ? raidMax : pool;
  },

  // Рейд стоит не энергию, а часовой кулдаун, поэтому в шапке вместо ⚡ таймер.
  energy() {
    const cooldown = raidCooldownLeft();
    return {
      blocked: cooldown > 0,
      text: cooldown > 0 ? formatHHMM(cooldown) : "готов",
      warning: cooldown > 0 ? "КУЛДАУН" : "",
      icon: "cooldown",
    };
  },

  // Новый бой начинается с чистого итога: иначе экран показывал бы вклад прошлой попытки.
  resetBattle() {
    S.raidAttempt = null;
  },

  onState(payload) {
    S.raidView = payload.raid || null;
  },

  onStart(payload) {
    S.raidView = payload.raid || S.raidView;
  },

  applyChrome() {
    document.querySelectorAll(".mode-title").forEach(el => { el.textContent = "РЕЙД"; });
    document.querySelectorAll(".mode-subtitle").forEach(el => el.remove());
    document.getElementById("dossier-name-label").textContent = "[НАЗВАНИЕ]:";
    const startBtn = document.getElementById("start-battle-btn");
    if (startBtn) startBtn.textContent = "В АТАКУ!";
  },

  // Досье пересобирается под новый бой, поэтому и рейдовые цифры берём заново.
  refreshDossier() {
    paintRaidDossier();
  },

  showNoBattle() {
    showRaidDossier();
  },

  // Досье игрок видел до удара, поэтому второй раз его не показываем.
  async enterBattle() {
    startGame(false);
    beginBattle();
  },

  // Кулдаун и «рейда нет» — штатные ответы, а не ошибка: показываем их в досье.
  onStartError(error) {
    const detail = error.detail || {};
    if (detail.code === "cooldown" && Number.isFinite(Number(detail.cooldown_seconds))) {
      S.raidView = { ...(S.raidView || {}), cooldown_seconds: Number(detail.cooldown_seconds) };
    } else if (detail.code === "no_active_raid") {
      S.raidView = { ...(S.raidView || {}), run: null };
    }
    setPlayerInfo();
    setLoadingProgress(100);
    document.getElementById("battle-loading-screen").classList.add("hidden");
    showRaidDossier();
    return true;
  },

  // Рейд не показывает ни «Победу», ни dossier с наградой: монеты и предмет
  // придут в чат всем участникам после добития босса, а не за одну попытку.
  showVictory() {
    showRaidResult();
  },

  showDefeat() {
    showRaidResult();
  },

  onFinishResult(payload) {
    S.raidAttempt = payload.attempt || null;
    if (payload.raid) S.raidView = payload.raid;
    showRaidResult();
  },

  onFinishError() {
    document.getElementById("raid-result-verdict").textContent = "Не удалось подтвердить результат. Показан урон по данным боя.";
  },
};
