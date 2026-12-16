import { apiRequest } from './api.js';
import { battleStartOverlay, gameOverOverlay } from './dom.js';
import { MODE } from './modes/registry.js';
import { beginBattle, startGame } from './slider/round.js';
import { S, state } from './state.js';
import { showNotification } from './ui/effects.js';
import { applyEnemyHP, setPlayerInfo, updateEnergyState } from './ui/hud.js';
import { loaderState, setLoadingProgress } from './ui/loader.js';
import { showMonsterAscii } from './ui/monster.js';
import { parseBattleData } from './utils.js';

export async function loadBattle() {
  try {
    setLoadingProgress(8);
    await new Promise(r => setTimeout(r, 50));

    const payload = await apiRequest(MODE.api.state);
    setLoadingProgress(42);

    MODE.onState(payload);

    S.battle = payload.battle;
    const userData = payload.user;
    S.tg_data.user = userData;
    setPlayerInfo()

    if (!S.battle) {
      setLoadingProgress(100);
      MODE.showNoBattle();
      return false;
    } else {
      S.tg_data = parseBattleData(S.battle.data);
      S.tg_data.user = userData;
    }

    setLoadingProgress(58);

    if (S.battle.slider_config) {
      S.sliderConfig = { ...S.battle.slider_config };
    }

    setLoadingProgress(68);

    setLoadingProgress(78);

    S.tg_data.money_drop = S.tg_data.money_drop ?? 0;
    S.tg_data.items_drop = Array.isArray(S.tg_data.items_drop) ? S.tg_data.items_drop : [];

    applyEnemyHP();

    document.getElementById("enemy-label").innerText = S.tg_data.monster_name || "Противник";

    await showMonsterAscii(S.tg_data);

    setLoadingProgress(90);
    S.battleSeed = Number(payload.battle.seed || 0) >>> 0;
    S.apiReady = true;
    setLoadingProgress(100);

    return true;

  } catch (error) {
    console.error("[battle] load failed", error);
    setLoadingProgress(100);
    MODE.showNoBattle();
    return false;
  }
}

/* ========================= НОВАЯ ПОПЫТКА =========================
   Бой регистрирует сервер: клиент только отправляет свой лог и получает валидацию. */

export async function startNewBattle(sourceBtn = null) {
  if (sourceBtn) {
    sourceBtn.disabled = true;
    sourceBtn.dataset.processing = "true";
  }

  try {
    document.getElementById("no-battle").classList.remove("show");
    document.getElementById("victory").classList.remove("show");
    document.getElementById("game-over").classList.remove("show");
    battleStartOverlay.classList.remove("show");

    const loadingScreen = document.getElementById("battle-loading-screen");
    loadingScreen.classList.remove("hidden");
    loadingScreen.classList.add("show");
    loaderState.current = 0;
    loaderState.target = 0;
    setLoadingProgress(10);

    const payload = await apiRequest(MODE.api.start, {
      method: "POST",
      body: JSON.stringify(MODE.startBody())
    });
    if (!payload.battle) throw new Error("No battle returned from API");

    setLoadingProgress(40);

    MODE.onStart(payload);

    S.battle = payload.battle;
    if (S.battle && "data" in S.battle) {
      S.tg_data = parseBattleData(S.battle.data);
    }
    S.tg_data.user = payload.user;
    setPlayerInfo();

    setLoadingProgress(60);

    S.tg_data.money_drop = S.tg_data.money_drop ?? 0;
    S.tg_data.items_drop = Array.isArray(S.tg_data.items_drop) ? S.tg_data.items_drop : [];

    applyEnemyHP();
    state.crit_damage = 0;
    state.playerDamageTaken = 0;
    S.battleSeed = Number(S.battle.seed || 0) >>> 0;
    S.apiReady = true;

    document.getElementById("enemy-label").innerText = S.tg_data.monster_name || "Противник";

    await showMonsterAscii(S.tg_data);

    if (S.battle.slider_config) {
      S.sliderConfig = { ...S.battle.slider_config };
    }

    setLoadingProgress(85);

    document.getElementById("game").classList.remove("hidden");
    document.getElementById("game").classList.remove("battle-awaiting");
    document.getElementById("game").classList.add("battle-ready");

    setLoadingProgress(100);

    await new Promise(r => setTimeout(r, 300));

    loadingScreen.classList.remove("show");

    await new Promise(r => setTimeout(r, 250));

    // Режим решает, показывать ли досье второй раз: рейдовая попытка
    // регистрируется прямо с него и сразу уходит в бой.
    await MODE.enterBattle();

  } catch (error) {
    console.error("[battle] start new battle failed:", error);

    const loadingScreen = document.getElementById("battle-loading-screen");
    loadingScreen.classList.remove("show");

    // true — режим сам привёл экран в порядок (кулдаун, «рейда нет»).
    if (MODE.onStartError(error)) return;
  } finally {
    if (sourceBtn) {
      sourceBtn.dataset.processing = "false";
    }
    updateEnergyState();
  }
}

export async function restartBattle() {
  const retryBtn = document.getElementById("retry-btn");
  if (!retryBtn || retryBtn.disabled || !S.battle) return;

  retryBtn.disabled = true;
  retryBtn.dataset.processing = "true";

  try {
    const payload = await apiRequest(MODE.api.restart, {
      method: "POST", body: JSON.stringify({ battle_id: S.battle.id })
    });
    if (!payload.battle) throw new Error("Battle restart returned no battle");

    S.battle = payload.battle;
    if (S.battle && "data" in S.battle) {
      S.tg_data = parseBattleData(S.battle.data);
    }
    S.tg_data.user = payload.user;
    setPlayerInfo();

    applyEnemyHP();
    state.crit_damage = 0;
    state.playerDamageTaken = 0;
    S.battleSeed = Number(S.battle.seed || 0) >>> 0;
    S.apiReady = true;

    document.getElementById("enemy-label").innerText = S.tg_data.monster_name || "Противник";

    await showMonsterAscii(S.tg_data);

    gameOverOverlay.classList.remove("show");

    startGame();

    battleStartOverlay.classList.remove("show");
    beginBattle();

  } catch (error) {
    console.error("[battle] restart failed:", error);
    const errorMsg = error.message || "";
    if (errorMsg.includes("Not enough energy") || errorMsg.includes("energy") || errorMsg.includes("409")) {
      showNotification("НЕДОСТАТОЧНО ЭНЕРГИИ", "#e95732", 0);
    } else {
      showNotification("НЕ УДАЛОСЬ НАЧАТЬ", "#ff3344", 0);
    }
  } finally {
    if (retryBtn) {
      retryBtn.dataset.processing = "false";
    }
    updateEnergyState();
  }
}
