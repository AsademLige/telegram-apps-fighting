import { S, state } from '../state.js';

export function sliderDifficulty() {
  const d = Math.max(0, state.difficulty - 1);
  return {
    time: Math.max(S.sliderConfig.round_time_min_ms, S.sliderConfig.round_time_base_ms - d * S.sliderConfig.round_time_decay_per_diff),
    zones: Math.min(S.sliderConfig.max_zones, S.sliderConfig.base_zones + Math.floor(d * S.sliderConfig.difficulty_zone_multiplier / S.sliderConfig.difficulty_zone_divisor))
  };
}

export function sliderTravelTimeMs() {
  return Math.max(
    S.sliderConfig.travel_time_min,
    (S.sliderConfig.travel_time_base - state.speedGain * S.sliderConfig.combo_travel_time_reduction) / state.difficulty
  );
}

// Зеркало _combo_multiplier() из API: урон растёт квадратично от длины комбо,
// combo_curve_gain = 0 выключает влияние комбо.
export function damageMultiplier(combo) {
  const ref = Math.max(1, S.sliderConfig.combo_curve_ref || 10);
  return 1 + (S.sliderConfig.combo_curve_gain || 0) * Math.pow(combo / ref, 2);
}

// Залипание считается от времени прохода: спокойный бег забирает базу целиком,
// разогнанный — только минимум. hit_stop_base_ms = 0 выключает эффект.
export function sliderHoldMs(travelTime) {
  const base = S.sliderConfig.hit_stop_base_ms || 0;
  if (base <= 0) return 0;
  const span = S.sliderConfig.travel_time_base || travelTime;
  const ratio = Math.min(1, travelTime / span);
  return Math.max(S.sliderConfig.hit_stop_min_ms || 0, base * ratio);
}

// Реальные миллисекунды, съеденные залипаниями с начала раунда. Часы раунда при
// этом не двигаются, поэтому серверный пересчёт по тому же списку совпадает.
export function sliderHoldCredit(usePerf, now) {
  const holds = state.slider.holds;
  for (let i = holds.length - 1; i >= 0; i--) {
    const start = usePerf ? holds[i].startPerf : holds[i].startUnix;
    if (now - start >= holds[i].dur) {
      state.slider.frozenMs += holds[i].dur;
      holds.splice(i, 1);
    }
  }
  let credit = state.slider.frozenMs;
  for (let i = 0; i < holds.length; i++) {
    const start = usePerf ? holds[i].startPerf : holds[i].startUnix;
    credit += Math.max(0, Math.min(holds[i].dur, now - start));
  }
  return credit;
}

export function startSliderHold(ms) {
  if (!(ms > 0)) return;
  state.slider.holds.push({ dur: ms, startPerf: performance.now(), startUnix: Date.now() });
}

export function resetSliderHolds() {
  state.slider.holds = [];
  state.slider.frozenMs = 0;
}
