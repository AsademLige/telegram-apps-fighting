import { comboValue, enemyHPFill, heartsSection } from '../dom.js';
import { MODE } from '../modes/registry.js';
import { S, state } from '../state.js';

export function setPlayerInfo() {
  const user_name = S.tg_data.user?.user_name || "";
  const user_custom_title = S.tg_data.user?.user_custom_title || "ПИОНЕР";
  const chip = MODE.energy();

  const nameIds = [
    "loading-player-name",
    "nobattle-player-name",
    "start-player-name",
    "gameover-player-name",
    "victory-player-name",
    "raid-player-name"
  ];
  const energyIds = [
    "loading-player-energy",
    "nobattle-player-energy",
    "start-player-energy",
    "gameover-player-energy",
    "victory-player-energy",
    "raid-player-energy"
  ];

  nameIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = user_name;
  });

  energyIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;

    el.classList.toggle("raid", chip.icon === "cooldown");
    el.innerHTML = `
      <span class="energy-value">${chip.text}</span>
      ${chip.warning ? `<span class="energy-warning">${chip.warning}</span>` : ''}
    `;
    el.classList.toggle("zero", chip.warning !== "");
  });

  updateEnergyState();
}

export function updateEnergyState() {
  const noEnergy = MODE.energy().blocked;

  const buttonsToDisable = [
    document.getElementById("no-battle-reload-btn"),
    document.getElementById("next-btn"),
    document.getElementById("retry-btn")
  ];

  buttonsToDisable.forEach(btn => {
    if (!btn) return;
    if (btn.dataset.processing === "true") return;
    btn.disabled = noEnergy || Boolean(state.finishingPromise);
  });
}

// Знаменатель полосы здоровья выбирает режим: у охоты это личный монстр, у рейда —
// общий запас босса, который игрок за попытку может съесть только частично.
export function applyEnemyHP() {
  const pool = Number(S.tg_data.monster_hp);
  if (!Number.isFinite(pool) || pool <= 0) {
    throw new Error("Invalid battle data: monster_hp");
  }

  state.enemyStartHP = pool;
  state.enemyMaxHP = MODE.enemyMaxHP(pool);
  state.enemyHP = pool;
}

// ==================== UI HELPERS ====================
export function updateHeartsDisplay() {
  const hearts = heartsSection.querySelectorAll(".heart");
  hearts.forEach((h, i) => {
    h.classList.toggle("lost", i >= state.playerHearts);
    h.classList.toggle("last-heart", state.playerHearts === 1 && i === 0);
  });
}

export function updateEnemyHPDisplay() {
  enemyHPFill.style.width = (state.enemyHP / state.enemyMaxHP * 100) + "%";
}

export function updateCombo() {
  comboValue.textContent = "×" + state.combo;

  const comboEl = document.getElementById("combo");
  if (state.combo > state.prevCombo || state.combo === 1) {
    const intensity = Math.min(state.combo / 10, 1);
    const scale = 1.15 + intensity * 0.25;
    const rotate = -2 - intensity * 3;

    comboEl.style.setProperty('--pulse-scale', scale);
    comboEl.style.setProperty('--pulse-mid-scale', scale * 0.95);
    comboEl.style.setProperty('--pulse-mid-scale-2', scale * 0.9);
    comboEl.style.setProperty('--pulse-rotate', `${rotate}deg`);
    comboEl.style.setProperty('--pulse-rotate-mid', `${-rotate * 0.6}deg`);
    comboEl.style.setProperty('--pulse-rotate-2', `${rotate * 0.3}deg`);
    comboEl.style.setProperty('--pulse-value-scale', 1.3 + intensity * 0.3);
    comboEl.style.setProperty('--pulse-duration', `${0.35 + intensity * 0.15}s`);

    comboEl.classList.remove('pulse');
    void comboEl.offsetWidth;
    comboEl.classList.add('pulse');
  }

  state.prevCombo = state.combo;
}
