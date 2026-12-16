import { monsterStage } from './ascii/view.js';
import { finishBattle } from './battlelog.js';
import { MODE } from './modes/registry.js';
import { monsterDeathSound } from './sound.js';
import { S, state } from './state.js';
import { deathFlash, shakeScreen } from './ui/effects.js';

export async function victory() {
  state.isVictory = true;
  state.slider.active = false;
  if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);

  deathFlash();
  monsterDeathSound();
  shakeScreen();

  if (monsterStage.art) monsterStage.fatal();

  S.sliderMonster.classList.remove("hit", "death");
  void S.sliderMonster.offsetWidth;
  S.sliderMonster.classList.add("death");

  await new Promise(resolve => setTimeout(resolve, 1400));

  S.sliderMonster.classList.remove("death");
  S.sliderMonster.style.opacity = "0";

  // Экран результата выбирает режим: охота показывает награду, рейд — общий босс.
  MODE.showVictory();
  finishBattle("victory").catch(err => console.error("[battle] finish failed", err));
}

export function gameOver() {
  state.isGameOver = true; state.slider.active = false;
  if (state.slider.rafId) cancelAnimationFrame(state.slider.rafId);
  MODE.showDefeat();
  void finishBattle("death");
}
