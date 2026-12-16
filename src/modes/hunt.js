/*
 * Охота — базовый режим: бой с личным монстром за энергию, награда на экране.
 * Всё, что здесь сделано, режим-агностичный код вызывает через MODE, поэтому
 * новый режим (дуэль) получает своё поведение, не трогая общие слои.
 */
import { BOSS_LABEL_HUNT } from '../config.js';
import { startParamRaw } from '../context.js';
import { gameOverOverlay, gameoverResult, victoryOverlay } from '../dom.js';
import { startGame } from '../slider/round.js';
import { coinSound, victorySound } from '../sound.js';
import { S, state } from '../state.js';
import { showNotification } from '../ui/effects.js';
import { startDescriptionTypewriter } from '../ui/typewriter.js';
import { startBodyFromParam } from '../utils.js';

const NO_ENERGY_TEXT = "НЕТ ЭНЕРГИИ";

export const huntMode = {
  id: "hunt",
  startPrefix: "",
  api: { state: "/battle", start: "/battle/new", finish: "/battle/finish", restart: "/battle/restart" },
  bossLabel: BOSS_LABEL_HUNT,

  startBody() {
    return startBodyFromParam(startParamRaw, this.startPrefix);
  },

  // Платим энергией: её же и показываем в шапке. Старт блокируем и когда энергия
  // кончилась, и когда она не пришла вовсе — но предупреждение выводим только при настоящей нулевой энергии.
  energy() {
    const energyNum = Number(S.tg_data.user?.energy);
    const empty = !Number.isFinite(energyNum) || energyNum <= 0;
    return {
      blocked: empty,
      text: Number.isFinite(energyNum) ? String(energyNum) : "—",
      warning: Number.isFinite(energyNum) && energyNum <= 0 ? NO_ENERGY_TEXT : "",
      icon: "energy",
    };
  },

  enemyMaxHP(pool) {
    return pool;
  },

  applyChrome() {},

  // Личный монстр живёт только в state/S.tg_data — режиму сбрасывать нечего.
  resetBattle() {},

  refreshDossier() {},

  onState() {},

  onStart() {},

  showNoBattle() {
    document.getElementById("game").classList.add("hidden");
    document.getElementById("battle-start").classList.remove("show");
    document.getElementById("no-battle").classList.add("show");
    document.getElementById("battle-loading-screen").classList.add("hidden");
  },

  // Досье с набором текста показываем один раз, перед первым ударом.
  async enterBattle() {
    startGame();
    await startDescriptionTypewriter();
  },

  // Недостаток энергии — штатный ответ сервера, а не поломка боя.
  onStartError(error) {
    const errorMsg = error.message || "";
    if (errorMsg.includes("Not enough energy") || errorMsg.includes("energy") || errorMsg.includes("409")) {
      showNotification("НЕДОСТАТОЧНО ЭНЕРГИИ", "#e95732", 0);
    } else {
      showNotification("НЕ УДАЛОСЬ НАЧАТЬ", "#ff3344", 0);
    }
    if (S.battle && !state.isVictory && !state.isGameOver) {
      document.getElementById("victory").classList.add("show");
    } else if (!S.battle) {
      document.getElementById("no-battle").classList.add("show");
    }
    return false;
  },

  showVictory() {
    victoryOverlay.classList.add("show");

    const victoryTitle = victoryOverlay.querySelector("h1");
    if (victoryTitle) {
      victoryTitle.classList.remove("celebrate");
      void victoryTitle.offsetWidth;
      victoryTitle.classList.add("celebrate");
    }
    victorySound();

    const mainMoney = (S.tg_data && Number(S.tg_data.money_drop)) || 0;
    // Бонусы считаем по серверному slider_config: свои константы здесь разъехались
    // с выплатой, и экран награды обещал больше, чем приходило на счёт.
    const rewardCfg = S.sliderConfig || {};
    const comboDivisor = Math.max(1, Number(rewardCfg.reward_combo_divisor) || 10);
    const critMultiplier = Number.isFinite(Number(rewardCfg.reward_crit_multiplier))
      ? Number(rewardCfg.reward_crit_multiplier) : 0.5;
    const noDamageReward = Number.isFinite(Number(rewardCfg.reward_no_damage))
      ? Number(rewardCfg.reward_no_damage) : 2;
    const comboBonus = Math.trunc(state.bestCombo / comboDivisor);
    const critBonus = Math.trunc(state.crit_damage * critMultiplier);
    const noDamageBonus = (state.playerDamageTaken === 0) ? noDamageReward : 0;
    // Сколько критов нужно, чтобы дробный множитель дал первую монету.
    const critsForCoin = critMultiplier > 0 ? Math.max(1, Math.ceil(1 / critMultiplier)) : 1;
    const items = (S.tg_data && Array.isArray(S.tg_data.items_drop)) ? S.tg_data.items_drop : [];

    const rewardMain = document.getElementById("reward-main");
    const rewardCombo = document.getElementById("reward-combo");
    const rewardCrit = document.getElementById("reward-crit");
    const rewardNoDamage = document.getElementById("reward-no-damage");
    const rewardItems = document.getElementById("reward-items");

    function unlock(el, text, icon, isMain = false) {
      const iconEl = el.querySelector(".coin-icon");
      const textEl = el.querySelector(".reward-text");
      if (iconEl) iconEl.textContent = icon;
      if (textEl) textEl.textContent = text;
      el.classList.remove("locked");
      el.classList.add("reward-appear");
      coinSound(isMain);
    }

    function keepLocked(el, text, icon) {
      const iconEl = el.querySelector(".coin-icon");
      const textEl = el.querySelector(".reward-text");
      if (iconEl) iconEl.textContent = icon;
      if (textEl) textEl.textContent = text;
    }

    setTimeout(() => {
      setTimeout(() => unlock(rewardMain, `+${mainMoney}`, "💰", true), 0);

      setTimeout(() => {
        if (comboBonus > 0) unlock(rewardCombo, `+${comboBonus} комбо ×${state.bestCombo}`, "💰", false);
        else keepLocked(rewardCombo, `Нужно комбо ×${comboDivisor}`, "🔗");
      }, 280);

      setTimeout(() => {
        if (critBonus > 0) unlock(rewardCrit, `+${critBonus} криты ×${state.crit_damage}`, "💰", false);
        else keepLocked(rewardCrit, state.crit_damage ? `Нужно критов ${critsForCoin}` : "Крит. ударов: 0", "💥");
      }, 560);

      setTimeout(() => {
        if (noDamageBonus > 0) unlock(rewardNoDamage, `+${noDamageBonus} без урона`, "💰", false);
        else keepLocked(rewardNoDamage, "Не получать урон", "🛡️");
      }, 840);

      setTimeout(() => {
        if (items.length > 0) unlock(rewardItems, items.join(", "), "📦", false);
        else keepLocked(rewardItems, "Добыча не найдена", "📦");
      }, 1120);
    }, 400);
  },

  showDefeat() {
    gameoverResult.textContent = "ПОДРАНОК СБЕЖАЛ";
    gameOverOverlay.classList.add("show");
  },

  // Награда охоты приходит в ответе /battle/finish в полях payload, и экран победы
  // уже нарисован до запроса — дописывать после сервера нечего.
  onFinishResult() {},

  onFinishError() {},
};
