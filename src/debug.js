import { ASCII_MONSTER_DIR } from './ascii/config.js';
import { asciiHas, loadAsciiPool } from './ascii/pool.js';
import { monsterStage } from './ascii/view.js';
import { startGame } from './slider/round.js';
import { S, state } from './state.js';
import { setPlayerInfo } from './ui/hud.js';
import { setLoadingProgress } from './ui/loader.js';
import { monsterSpriteImg, showMonsterAscii } from './ui/monster.js';
import { startDescriptionTypewriter } from './ui/typewriter.js';

/* ========================= ДЕБАГ-РЕЖИМ (?debug=1) =========================
   Подставной противник и локальный slider_config: бой идёт без сервера, а
   кнопка листает спрайты — свои assets/{n}.json по порядку, затем defaults. */

const DEBUG_SPRITE_SCAN_MAX = 63;

const DEBUG_ENEMY = { monster_id: 9, monster_name: 'ДЕБАГ-МОНСТР', monster_hp: 300, is_boss: false, money_drop: 0, items_drop: [] };

const DEBUG_SLIDER_CONFIG = {
  round_time_base_ms: 3000, round_time_decay_per_diff: 550, round_time_min_ms: 1350,
  travel_time_base: 1400, travel_time_min: 500,
  min_zone_width: 0.1, max_zone_width: 0.15, hit_tolerance: 0.03,
  min_zone_left: 0.03, max_zone_left_bound: 0.94, zone_gap: 0.035,
  critical_zone_width: 0.055, critical_min_left: 0.02, critical_max_left_bound: 0.96,
  critical_gap: 0.025, critical_zone_chance: 0.35,
  heal_zone_chance: 0.3, max_hearts: 3, heal_hearts: 1,
  max_zones: 2, base_zones: 2, difficulty_zone_multiplier: 8, difficulty_zone_divisor: 3,
  extra_zone_chance: 0.25, zone_time_restore: 0.1, speed_gain_per_zone: 1,
  hit_stop_base_ms: 50, hit_stop_min_ms: 20,
  combo_travel_time_reduction: 15, combo_curve_ref: 10, combo_curve_gain: 1.5,
  damageYellow: 4, damageGreen: 14, damageCritical: 22, greenRatio: 0.2,
  reward_combo_divisor: 10, reward_crit_multiplier: 0.5, reward_no_damage: 2
};

let debugSpriteList = null;

let debugSpriteIdx = -1;

async function debugSpritePool() {
  if (debugSpriteList) return debugSpriteList;
  const checks = [];
  for (let n = 0; n <= DEBUG_SPRITE_SCAN_MAX; n++) {
    const url = `${ASCII_MONSTER_DIR}${n}.json`;
    checks.push(asciiHas(url).then(ok => (ok ? url : null), () => null));
  }
  const own = (await Promise.all(checks)).filter(Boolean);
  const pool = await loadAsciiPool().catch(() => []);
  debugSpriteList = own.concat(pool);
  return debugSpriteList;
}

async function debugCycleSprite() {
  const list = await debugSpritePool();
  if (!list.length) return;
  debugSpriteIdx = (debugSpriteIdx + 1) % list.length;
  const url = list[debugSpriteIdx];
  const name = url.split('/').pop().replace(/\.json$/i, '');
  document.getElementById('debug-sprite-btn').textContent = `${name} · ${debugSpriteIdx + 1}/${list.length}`;
  try {
    await monsterStage.load(url);
    monsterStage.setShow(true);
    monsterSpriteImg.hidden = true;
    S.sliderMonster = monsterStage.canvas;
  } catch (error) {
    console.error('[debug] sprite switch failed:', error);
  }
}

export async function debugBoot() {
  const enemy = DEBUG_ENEMY;

  S.battle = { id: 'debug', seed: (Math.random() * 0xffffffff) >>> 0, slider_config: DEBUG_SLIDER_CONFIG };
  S.battleSeed = S.battle.seed;
  S.tg_data = { ...enemy, user: { user_name: 'ДЕБАГГЕР', energy: '∞' } };
  S.sliderConfig = { ...DEBUG_SLIDER_CONFIG };
  state.enemyMaxHP = enemy.monster_hp;
  state.enemyStartHP = state.enemyMaxHP;
  state.enemyHP = state.enemyMaxHP;
  document.getElementById('enemy-label').innerText = enemy.monster_name;

  setLoadingProgress(70);
  await showMonsterAscii(S.tg_data);
  setPlayerInfo();

  document.getElementById('debug-label').hidden = false;
  document.getElementById('debug-label').textContent = 'ДЕБАГ · ?debug=1';
  const btn = document.getElementById('debug-sprite-btn');
  btn.hidden = false;
  btn.addEventListener('click', () => { void debugCycleSprite(); });

  document.getElementById('battle-loading-screen').classList.remove('show');
  document.getElementById('battle-loading-screen').classList.add('hidden');
  document.getElementById('game').classList.remove('battle-awaiting');
  document.getElementById('game').classList.add('battle-ready');

  setLoadingProgress(100);
  startGame();
  await startDescriptionTypewriter();
}
