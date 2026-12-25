import { monsterStage } from '../ascii/view.js';
import { gameLog } from '../battlelog.js';
import { DEBUG_MODE } from '../context.js';
import { battleStartOverlay, gameOverOverlay, raidResultOverlay, sliderFx, sliderGame, sliderKnob, sliderTimerFill, sliderTitle, sliderTrack, victoryOverlay } from '../dom.js';
import { MODE } from '../modes/registry.js';
import { damagePlayer } from './hit.js';
import { resetSliderHolds, sliderDifficulty, sliderHoldCredit, sliderTravelTimeMs } from './timing.js';
import { healZonesOn, makeSliderZones, renderSliderZones } from './zones.js';
import { hitSound, wallBounceSound } from '../sound.js';
import { S, state } from '../state.js';
import { startTelemetry } from '../telemetry.js';
import { bounceKnob, showNotification } from '../ui/effects.js';
import { updateCombo, updateEnemyHPDisplay, updateHeartsDisplay } from '../ui/hud.js';

// ==================== GAMEPLAY ====================
// showDossier=false, когда досье игрок уже видел: рейдовая попытка регистрируется
// прямо с него и сразу уходит в бой.
export function startGame(showDossier = true) {
  if (!S.sliderConfig || !S.sliderConfig.round_time_base_ms) {
    console.error("[game] Slider config not loaded, cannot start");
    return;
  }

  startTelemetry();
  state.finished = false; state.finishingPromise = null;
  state.terminalLogged = false; state.terminalResult = null; state.rescueSent = false;
  S.dossierRegistersBattle = false;
  MODE.resetBattle();
  state.log = []; state.nextSeq = 1; state.roundIndex = 0;
  state.pendingBody = null; state.pendingJson = null; state.pendingBlob = null;

  const rewardDefaults = [
    { id: "reward-main", icon: "💰", text: "Основная награда" },
    { id: "reward-combo", icon: "🔗", text: "Бонус за комбо" },
    { id: "reward-crit", icon: "💥", text: "Бонус за криты" },
    { id: "reward-no-damage", icon: "🛡️", text: "Бонус без урона" },
    { id: "reward-items", icon: "📦", text: "Добыча не найдена" },
  ];

  rewardDefaults.forEach(r => {
    const el = document.getElementById(r.id);
    if (!el) return;
    el.classList.add("locked");
    el.classList.remove("reward-appear");
    const iconEl = el.querySelector(".coin-icon");
    const textEl = el.querySelector(".reward-text");
    if (iconEl) iconEl.textContent = r.icon;
    if (textEl) textEl.textContent = r.text;
  });
  // === КОНЕЦ СБРОСА ===

  if (S.tg_data) {
    const mName = S.tg_data.monster_name || "[ДАННЫЕ УДАЛЕНЫ]";
    const nameEl = document.getElementById("dossier-name");
    const descEl = document.getElementById("dossier-desc");
    const bossEl = document.getElementById("dossier-boss");

    if (nameEl) nameEl.textContent = mName;
    if (descEl) descEl.textContent = '';
    // Подпись босса берётся по режиму, а не по флагу босса: у рейда она своя на любом экране.
    const bossLabelEl = document.getElementById("dossier-boss-label");
    if (bossLabelEl) bossLabelEl.textContent = MODE.bossLabel;
    if (bossEl) bossEl.classList.toggle("visible", !!S.tg_data.is_boss);
  }

  MODE.refreshDossier();

  state.playerHearts = 3;
  state.enemyHP = state.enemyStartHP;
  state.combo = 0; state.bestCombo = 0; state.crit_damage = 0;
  state.speedGain = 0; state.slider.bonusMs = 0;
  resetSliderHolds();
  state.playerDamageTaken = 0;
  state.isGameOver = false; state.isVictory = false;
  state.slider.active = false; state.slider.zones = [];
  updateHeartsDisplay(); updateEnemyHPDisplay(); updateCombo();
  stopSliderRound();
  gameOverOverlay.classList.remove("show");
  victoryOverlay.classList.remove("show");
  if (raidResultOverlay) raidResultOverlay.classList.remove("show");
  battleStartOverlay.classList.toggle("show", showDossier);
  sliderGame.classList.add("visible");
}

export function beginBattle() {
  if (!S.battle || (!S.apiReady && !DEBUG_MODE)) return;
  state.sessionStartedAt = Date.now();
  gameLog("start", { battle_id: S.battle.id, game_mode: "slider", hp: state.enemyMaxHP, heal_zones: healZonesOn() });
  battleStartOverlay.classList.remove("show");

  S.sliderMonster.style.opacity = "0.7";
  S.sliderMonster.classList.remove("death", "hit");

  // каждое начало боя — модель проступает заново и без следов прошлого боя.
  // build(), а не reset(): к этому моменту панель слайдера видна, слот стал
  // ниже, и сетку нужно перепечь под новый размер.
  if (monsterStage.art) monsterStage.build(true);

  state.slider.position = 0;
  state.slider._timeOffset = 0;
  state.slider._prevDirection = 1;
  setSliderPosition(0);

  setTimeout(() => {
    if (state.isGameOver || state.isVictory) return;
    startSliderRound();
  }, 350);
}

function stopSliderRound() {
  state.slider.active = false;
  if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);
  state.slider.rafId = null;
  if (state.slider.nextRoundTimer) {
    clearTimeout(state.slider.nextRoundTimer);
    state.slider.nextRoundTimer = 0;
  }
  state.slider.zones = [];
  state.slider.movementParams = null;
  state.slider._timeOffset = 0;
  state.slider._prevDirection = 1;
  resetSliderHolds();
  sliderTrack.querySelectorAll(":scope > .slider-zone").forEach(el => el.remove());
  if (sliderFx) sliderFx.innerHTML = "";
  if (!sliderKnob.isConnected) sliderTrack.appendChild(sliderKnob);
  sliderTimerFill.style.width = "100%";
  sliderTimerFill.classList.remove("warn");
  sliderTitle.textContent = "";
}

function freezeSliderTimer() {
  if (state.slider.hiddenAtPerf) return;
  state.slider.hiddenAtPerf = performance.now();
  state.slider.hiddenAtUnix = Date.now();
}

function resumeSliderTimer() {
  if (!state.slider.hiddenAtPerf) return;
  const deltaPerf = performance.now() - state.slider.hiddenAtPerf;
  const deltaUnix = Date.now() - state.slider.hiddenAtUnix;
  state.slider.hiddenAtPerf = 0;
  state.slider.hiddenAtUnix = 0;
  if (!state.slider.active) return;

  state.slider.roundStartPerf += deltaPerf;
  state.slider.roundStartUnix += deltaUnix;

  if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);
  state.slider.rafId = null;
  runSliderRound();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) freezeSliderTimer();
  else resumeSliderTimer();
});

export function scheduleNextRound(delayMs) {
  if (state.slider.nextRoundTimer) clearTimeout(state.slider.nextRoundTimer);
  state.slider.nextRoundTimer = setTimeout(() => {
    state.slider.nextRoundTimer = 0;
    if (!state.isGameOver && !state.isVictory) startSliderRound();
  }, Math.max(0, delayMs));
}

export function startSliderRound() {
  if (state.isGameOver || state.isVictory) return;
  if (state.slider.nextRoundTimer) {
    clearTimeout(state.slider.nextRoundTimer);
    state.slider.nextRoundTimer = 0;
  }
  state.roundIndex++;
  state.slider.zones = makeSliderZones();
  const roundStartUnix = Date.now();
  state.slider.hiddenAtPerf = 0;
  state.slider.hiddenAtUnix = 0;
  state.slider.bonusMs = 0;
  resetSliderHolds();

  gameLog("round", {
    round: state.roundIndex,
    zones: state.slider.zones.map(z => ({ left: z.left, right: z.right, critical: z.critical, required: z.required, heal: z.heal })),
    difficulty: state.difficulty,
    round_start: roundStartUnix,
  });

  const currentPos = state.slider.position;
  const currentDirection = state.slider._prevDirection || 1;

  const travelTime = sliderTravelTimeMs();

  const offset = currentDirection === 1
    ? currentPos * travelTime
    : (2 - currentPos) * travelTime;

  state.slider.position = currentPos;
  state.slider.roundStartUnix = roundStartUnix;
  state.slider.roundStartPerf = performance.now();
  state.slider._prevDirection = currentDirection;
  state.slider._timeOffset = offset;
  state.slider.active = true;

  renderSliderZones();

  sliderTimerFill.style.width = "100%";
  sliderTimerFill.classList.remove("warn");

  runSliderRound();
}

export function runSliderRound() {
  const roundStartPerf = state.slider.roundStartPerf;
  const roundStartUnix = state.slider.roundStartUnix;

  const diff = sliderDifficulty();
  const total = diff.time;
  const timeOffset = state.slider._timeOffset || 0;

  function frame(now) {
    if (!state.slider.active || state.isGameOver || state.isVictory || roundStartPerf !== state.slider.roundStartPerf) return;

    if (document.hidden) {
      state.slider.rafId = requestAnimationFrame(frame);
      return;
    }

    const elapsedPerf = Math.max(0, now - roundStartPerf - sliderHoldCredit(true, now));
    const left = Math.max(0, total - elapsedPerf + state.slider.bonusMs);
    const ratio = Math.min(1, left / total);

    const travelTime = sliderTravelTimeMs();

    const totalCycle = travelTime * 2;
    const elapsedWithOffset = elapsedPerf + timeOffset;
    const cyclePhase = (elapsedWithOffset % totalCycle) / travelTime;
    const pos = cyclePhase <= 1 ? cyclePhase : 2 - cyclePhase;
    const direction = cyclePhase <= 1 ? 1 : -1;

    setSliderPosition(pos);

    if (state.slider._prevDirection && state.slider._prevDirection !== direction) {
      bounceKnob();
      wallBounceSound();
    }
    state.slider._prevDirection = direction;

    sliderTimerFill.style.width = (ratio * 100) + "%";
    sliderTimerFill.classList.toggle("warn", ratio < .28);

    state.slider.zones.forEach(z => {
      const inside = !z.hit && state.slider.position >= z.left && state.slider.position <= z.right;
      z.el?.classList.toggle("active", inside);
    });

    if (left <= 0) {
      state.slider.active = false;
      state.slider.rafId = null;
      sliderTimerFill.style.width = "0%";
      gameLog("damage", { reason: "timeout" });
      state.combo = 0; updateCombo();
      showNotification("ОПОЗДАЛ!", "#ff3344", 0);
      damagePlayer();
      hitSound(false, 0);
      if (!state.isGameOver && !state.isVictory) requestAnimationFrame(startSliderRound);
      return;
    }
    state.slider.rafId = requestAnimationFrame(frame);
  }
  state.slider.rafId = requestAnimationFrame(frame);
}

function setSliderPosition(pos) {
  state.slider.position = Math.max(0, Math.min(1, pos));
  sliderKnob.style.left = (state.slider.position * 100) + "%";
}
