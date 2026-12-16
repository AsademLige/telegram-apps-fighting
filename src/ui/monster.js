import { asciiArtUrl, loadAsciiArt } from '../ascii/pool.js';
import { monsterStage } from '../ascii/view.js';
import { S } from '../state.js';

export const monsterSpriteImg = document.getElementById('slider-monster');

// Растровый путь остаётся запасным: нет ни своей сетки, ни пула — показываем png
function showMonsterPng(unit) {
  monsterSpriteImg.classList.remove('death', 'hit');
  monsterSpriteImg.style.opacity = '';
  monsterSpriteImg.onerror = function () {
    this.onerror = null;
    this.src = 'assets/default.png';
  };
  if (unit && unit.monster_id != null) monsterSpriteImg.src = `assets/${unit.monster_id}.png`;
}

// Меняет sliderMonster на канвас; при неудаче возвращает старый png-спрайт
export async function showMonsterAscii(unit) {
  // новый бой начинается с чистого холста: прошлая смерть оставляла opacity и классы
  const canvas = monsterStage.canvas;
  canvas.classList.remove('death', 'hit');
  canvas.style.opacity = '';
  try {
    const url = await asciiArtUrl(unit);
    if (!url) throw new Error('нет ascii-моделей в assets/defaults/');
    monsterStage.art = await loadAsciiArt(url);
    monsterStage.build(false);
    monsterSpriteImg.hidden = true;
    monsterStage.setShow(true);
    S.sliderMonster = monsterStage.canvas;
  } catch (error) {
    console.error('[hunting] ascii-модель не поднялась, беру png:', error);
    monsterStage.setShow(false);
    S.sliderMonster = monsterSpriteImg;
    monsterSpriteImg.hidden = false;
    showMonsterPng(unit);
  }
}
