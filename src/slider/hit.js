import { monsterStage } from '../ascii/view.js';
import { gameLog } from '../battlelog.js';
import { heartsSection, sliderTimerFill, sliderTrack } from '../dom.js';
import { gameOver, victory } from '../endgame.js';
import { runSliderRound, scheduleNextRound, startSliderRound } from './round.js';
import { damageMultiplier, resetSliderHolds, sliderDifficulty, sliderHoldCredit, sliderHoldMs, sliderTravelTimeMs, startSliderHold } from './timing.js';
import { maxHearts } from './zones.js';
import { healSound, hitSound, hurtSound } from '../sound.js';
import { S, state } from '../state.js';
import { telemetry } from '../telemetry.js';
import { bounceKnob, flashScreen, shakeScreen, showNotification } from '../ui/effects.js';
import { updateCombo, updateEnemyHPDisplay, updateHeartsDisplay } from '../ui/hud.js';
import { shatterZone } from '../ui/sparks.js';

export function resolveSliderHit(sourceEvent = null) {
  if (!state.slider.active || state.isGameOver || state.isVictory) return;

  const input = sourceEvent ? telemetry.lastInput : null;
  const tapInputAge = input ? Math.max(0, Date.now() - input.ts) : null;
  const inputSeq = input && tapInputAge <= 1500 ? input.seq : null;
  const inputKind = input && tapInputAge <= 1500 ? input.kind : null;
  const inputTrusted = input && tapInputAge <= 1500 ? input.trusted : null;

  const nowUnix = Date.now();
  const elapsedUnix = Math.max(0, nowUnix - state.slider.roundStartUnix - sliderHoldCredit(false, nowUnix));
  const timeOffset = state.slider._timeOffset || 0;

  const travelTime = sliderTravelTimeMs();

  const totalCycle = travelTime * 2;
  const elapsedWithOffset = elapsedUnix + timeOffset;
  const cyclePhase = (elapsedWithOffset % totalCycle) / travelTime;
  const pos = cyclePhase <= 1 ? cyclePhase : 2 - cyclePhase;

  const toleranceRatio = S.sliderConfig.hit_tolerance;

  const zoneIndex = state.slider.zones.findIndex(z =>
    !z.hit &&
    pos >= (z.left - toleranceRatio) &&
    pos <= (z.right + toleranceRatio)
  );

  gameLog("tap", {
    input_seq: inputSeq, input_kind: inputKind, input_age_ms: tapInputAge, input_trusted: inputTrusted,
    source: sourceEvent ? (sourceEvent.code === "Space" ? "keyboard" : "pointer") : "programmatic",
    time_offset: state.slider._timeOffset || 0
  }, nowUnix);

  if (zoneIndex < 0) {
    state.slider.active = false;
    state.combo = 0; updateCombo();
    showNotification("ПРОМАХ!", "#ff3344", 0);
    gameLog("damage", { reason: "miss" });
    damagePlayer();
    hitSound(false, 0);
    if (!state.isGameOver && !state.isVictory) requestAnimationFrame(startSliderRound);
    return;
  }

  const z = state.slider.zones[zoneIndex];
  z.hit = true;
  sliderTrack.querySelector(`[data-zone="${zoneIndex}"]`)?.classList.add("hit");
  shatterZone(zoneIndex, z.heal ? "heal" : z.critical ? "critical" : "normal");
  const holdMs = sliderHoldMs(travelTime);
  bounceKnob();

  // Крит и лечение идут одним путём: обе зоны сбрасывают таймер и залипают,
  // разнится только результат — урон против восстановленного сердца.
  if (z.critical || z.heal) {
    state.combo++;
    state.speedGain += S.sliderConfig.speed_gain_per_zone || 0;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    updateCombo();

    if (z.heal) {
      healPlayer();
      showNotification("+1 СЕРДЦЕ", "#54b957", 0);
      healSound();
    } else {
      state.crit_damage++;

      const critDamage = Math.round(S.sliderConfig.damageCritical * damageMultiplier(state.combo));

      damageEnemy(critDamage);
      showNotification(`-${critDamage} КРИТ!`, "#ff7a00", critDamage);
      flashScreen();
      S.sliderMonster.classList.remove("hit"); void S.sliderMonster.offsetWidth; S.sliderMonster.classList.add("hit");
      hitSound(true, critDamage);
    }

    const newRoundStartUnix = Date.now();
    state.slider.roundStartPerf = performance.now();
    state.slider.roundStartUnix = newRoundStartUnix;
    state.slider.bonusMs = 0;
    resetSliderHolds();
    startSliderHold(holdMs);

    const currentPos = state.slider.position;
    const currentDir = state.slider._prevDirection || 1;
    const resetTravelTime = sliderTravelTimeMs();
    state.slider._timeOffset = currentDir === 1
      ? currentPos * resetTravelTime
      : (2 - currentPos) * resetTravelTime;

    gameLog("round", {
      round: state.roundIndex,
      zones: state.slider.zones.map(z => ({ left: z.left, right: z.right, critical: z.critical, required: z.required, hit: z.hit, heal: z.heal })),
      difficulty: state.difficulty,
      round_start: newRoundStartUnix,
      timer_reset: true,
    });

    const requiredLeft = state.slider.zones.filter(zz => zz.required && !zz.hit).length;
    if (requiredLeft === 0) {
      state.slider.active = false;
      if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);
      state.slider.rafId = null;
      scheduleNextRound(holdMs);
    } else {
      if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);
      state.slider.rafId = null;
      sliderTimerFill.style.width = "100%";
      sliderTimerFill.classList.remove("warn");
      runSliderRound();
    }
    return;
  }

  const center = (z.left + z.right) / 2;
  const half = z.width / 2;
  const effectiveHalf = half + toleranceRatio;
  const accuracy = Math.max(0, 1 - Math.abs(pos - center) / effectiveHalf);

  const baseDamage = Math.round(S.sliderConfig.damageYellow + (S.sliderConfig.damageGreen - S.sliderConfig.damageYellow) * accuracy);
  const amount = Math.round(baseDamage * damageMultiplier(state.combo));

  const inGreen = Math.abs(pos - center) <= (z.width * S.sliderConfig.greenRatio) / 2;

  state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.speedGain += S.sliderConfig.speed_gain_per_zone || 0;
  if (z.required) {
    const restore = sliderDifficulty().time * (S.sliderConfig.zone_time_restore || 0);
    state.slider.bonusMs = Math.min(state.slider.bonusMs + restore, elapsedUnix);
  }
  updateCombo();
  damageEnemy(amount);
  showNotification(`-${amount}`, inGreen ? "#63b85b" : "#e5c448", amount);
  S.sliderMonster.classList.remove("hit"); void S.sliderMonster.offsetWidth; S.sliderMonster.classList.add("hit");
  hitSound(false, amount);

  const requiredLeft = state.slider.zones.filter(zz => zz.required && !zz.hit).length;
  if (requiredLeft === 0) {
    state.slider.active = false;
    if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);
    state.slider.rafId = null;
    // Закрывающий раунд удар залипает только визуально: следующий раунд пишется
    // со своим round_start, так что серверу не нужно ничего пересчитывать.
    scheduleNextRound(holdMs);
  } else {
    startSliderHold(holdMs);
  }
}

function damageEnemy(amount) {
  state.enemyHP = Math.max(0, state.enemyHP - amount);
  // Интенсивность реакции спрайта считаем от запаса здоровья попытки, а не от
  // знаменателя рейдового бара: иначе на 25000 HP попадание почти не видно.
  if (monsterStage.art) monsterStage.hit(state.enemyStartHP > 0 ? amount / state.enemyStartHP : 1);
  updateEnemyHPDisplay();
  if (state.enemyHP <= 0) victory();
}

export function damagePlayer() {
  state.playerHearts--;
  state.playerDamageTaken++;
  // Половина набранной с начала боя скорости сохраняется: осечка наказывает
  // замедлением, но не обнуляет весь прогресс забега.
  state.speedGain /= 2;
  const heart = heartsSection.querySelector(`[data-heart="${state.playerHearts}"]`);
  if (heart) { heart.classList.add("breaking"); setTimeout(() => heart.classList.remove("breaking"), 400); }
  updateHeartsDisplay(); shakeScreen();
  hurtSound();
  if (state.playerHearts <= 0) gameOver();
}

// Попытка полечиться на полном здоровье невозможна: зону на него просто не ставим.
// Проверка остаётся — сервер считает сердца по логу и должен сойтись с клиентом.
function healPlayer() {
  if (state.playerHearts >= maxHearts()) return;
  state.playerHearts += S.sliderConfig.heal_hearts || 1;
  const heart = heartsSection.querySelector(`[data-heart="${state.playerHearts - 1}"]`);
  updateHeartsDisplay();
  if (heart) { heart.classList.add("healing"); setTimeout(() => heart.classList.remove("healing"), 480); }
}
