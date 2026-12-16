import { SOUND_STORAGE_KEY } from './config.js';
import { tg } from './context.js';
import { state } from './state.js';

// ==================== AUDIO / HAPTIC ====================
export function initAudio() {
  if (state.audio) return;
  try { state.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { }
}

function initSoundSetting() {
  if (tg?.CloudStorage && typeof tg.CloudStorage.getItem === 'function') {
    try {
      tg.CloudStorage.getItem(SOUND_STORAGE_KEY, (error, value) => {
        if (!error && value !== null && value !== undefined) {
          state.soundEnabled = value !== 'false';
        }
        updateSoundToggleButton();
      });
      return;
    } catch (e) {
      console.warn('[sound] CloudStorage unavailable', e);
    }
  }

  updateSoundToggleButton();
}

function saveSoundSetting() {
  const value = String(state.soundEnabled);

  if (tg?.CloudStorage && typeof tg.CloudStorage.setItem === 'function') {
    try {
      tg.CloudStorage.setItem(SOUND_STORAGE_KEY, value, (error) => {
        if (error) {
          console.warn('[sound] CloudStorage save failed, fallback to localStorage', error);
        }
      });
      return;
    } catch (e) {
      console.warn('[sound] CloudStorage unavailable', e);
    }
  }
}

export function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  saveSoundSetting();
  updateSoundToggleButton();

  const btn = document.getElementById("sound-toggle-btn");

  if (state.soundEnabled) {
    initAudio();
    state.audio?.resume();
    tone(880, 0.12, "triangle", 0.05);
    haptic(15);
  }
}

function updateSoundToggleButton() {
  const btn = document.getElementById("sound-toggle-btn");
  if (!btn) return;

  const icon = btn.querySelector(".sound-icon");
  if (state.soundEnabled) {
    btn.classList.remove("muted");
    if (icon) icon.textContent = "On";
    btn.setAttribute("aria-label", "Выключить звук");
  } else {
    btn.classList.add("muted");
    if (icon) icon.textContent = "Off";
    btn.setAttribute("aria-label", "Включить звук");
  }
}

function tone(freq, dur = .06, type = "sine", gain = .035) {
  if (!state.audio || !state.soundEnabled) return;
  const o = state.audio.createOscillator(), g = state.audio.createGain(), now = state.audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, now);
  g.gain.setValueAtTime(gain, now); g.gain.exponentialRampToValueAtTime(.001, now + dur);
  o.connect(g); g.connect(state.audio.destination);
  o.start(now); o.stop(now + dur + .02);
}

function haptic(ms = 12) { if (navigator.vibrate) navigator.vibrate(ms); }

export function hitSound(perfect = false, damage = 0) {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;

  if (perfect) {
    // КРИТ: резкий "clang" с гармониками
    const osc1 = state.audio.createOscillator();
    const osc2 = state.audio.createOscillator();
    const gain = state.audio.createGain();

    osc1.type = "sawtooth";
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.exponentialRampToValueAtTime(220, now + 0.18);

    osc2.type = "square";
    osc2.frequency.setValueAtTime(1320, now);
    osc2.frequency.exponentialRampToValueAtTime(440, now + 0.12);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc1.connect(gain); osc2.connect(gain);
    gain.connect(state.audio.destination);

    osc1.start(now); osc2.start(now);
    osc1.stop(now + 0.25); osc2.stop(now + 0.25);

    // Добавляем звонкую гармонику через 35мс
    setTimeout(() => {
      if (!state.audio) return;
      const t = state.audio.currentTime;
      const osc3 = state.audio.createOscillator();
      const g3 = state.audio.createGain();
      osc3.type = "triangle";
      osc3.frequency.setValueAtTime(1760, t);
      osc3.frequency.exponentialRampToValueAtTime(880, t + 0.1);
      g3.gain.setValueAtTime(0.05, t);
      g3.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc3.connect(g3); g3.connect(state.audio.destination);
      osc3.start(t); osc3.stop(t + 0.15);
    }, 35);

    haptic([18, 35, 18]);
  } else {
    // ОБЫЧНЫЙ УДАР: "thud" с pitch drop
    const baseFreq = 280 + (damage / 24) * 200;

    const osc = state.audio.createOscillator();
    const gain = state.audio.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.4, now + 0.08);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain); gain.connect(state.audio.destination);
    osc.start(now); osc.stop(now + 0.13);

    // Дополнительный "шум" для текстурности
    const osc2 = state.audio.createOscillator();
    const gain2 = state.audio.createGain();
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(baseFreq * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(60, now + 0.05);
    gain2.gain.setValueAtTime(0.02, now);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc2.connect(gain2); gain2.connect(state.audio.destination);
    osc2.start(now); osc2.stop(now + 0.09);

    haptic(8);
  }
}

// Лечение: короткий восходящий двухнотный "blip" — мягче крита, чтобы ухо
// различало возврат сердца даже без визуала.
export function healSound() {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;
  const notes = [{ freq: 660, at: 0 }, { freq: 990, at: 0.07 }];

  notes.forEach(({ freq, at }) => {
    const osc = state.audio.createOscillator();
    const gain = state.audio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now + at);
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(0.07, now + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + at + 0.14);
    osc.connect(gain); gain.connect(state.audio.destination);
    osc.start(now + at); osc.stop(now + at + 0.16);
  });

  haptic([10, 40, 10]);
}

export function victorySound() {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;

  const notes = [
    { freq: 523.25, start: 0.00, dur: 0.12 },  // C5
    { freq: 659.25, start: 0.10, dur: 0.12 },  // E5
    { freq: 783.99, start: 0.20, dur: 0.12 },  // G5
    { freq: 1046.50, start: 0.30, dur: 0.18 }, // C6
    { freq: 1318.51, start: 0.45, dur: 0.35 }, // E6 
  ];

  notes.forEach(note => {
    const t = now + note.start;

    const osc1 = state.audio.createOscillator();
    const gain1 = state.audio.createGain();
    osc1.type = "square";
    osc1.frequency.setValueAtTime(note.freq, t);
    gain1.gain.setValueAtTime(0.0001, t);
    gain1.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + note.dur);
    osc1.connect(gain1); gain1.connect(state.audio.destination);
    osc1.start(t); osc1.stop(t + note.dur + 0.02);

    const osc2 = state.audio.createOscillator();
    const gain2 = state.audio.createGain();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(note.freq * 2, t);
    gain2.gain.setValueAtTime(0.0001, t);
    gain2.gain.exponentialRampToValueAtTime(0.03, t + 0.01);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + note.dur);
    osc2.connect(gain2); gain2.connect(state.audio.destination);
    osc2.start(t); osc2.stop(t + note.dur + 0.02);
  });

  const bass = state.audio.createOscillator();
  const bassGain = state.audio.createGain();
  bass.type = "sawtooth";
  bass.frequency.setValueAtTime(130.81, now + 0.45); // C3
  bassGain.gain.setValueAtTime(0.0001, now + 0.45);
  bassGain.gain.exponentialRampToValueAtTime(0.05, now + 0.48);
  bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
  bass.connect(bassGain); bassGain.connect(state.audio.destination);
  bass.start(now + 0.45); bass.stop(now + 0.90);

  haptic([20, 15, 20, 15, 40]);
}

export function coinSound(main = false) {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;

  const baseFreq = main ? 1600 : 2200;
  const volume = main ? 0.07 : 0.045;

  const osc1 = state.audio.createOscillator();
  const gain1 = state.audio.createGain();
  osc1.type = "triangle";
  osc1.frequency.setValueAtTime(baseFreq, now);
  osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, now + 0.08);
  gain1.gain.setValueAtTime(0.0001, now);
  gain1.gain.exponentialRampToValueAtTime(volume, now + 0.005);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
  osc1.connect(gain1); gain1.connect(state.audio.destination);
  osc1.start(now); osc1.stop(now + 0.18);

  const osc2 = state.audio.createOscillator();
  const gain2 = state.audio.createGain();
  osc2.type = "sine";
  osc2.frequency.setValueAtTime(baseFreq * 2.4, now);
  osc2.frequency.exponentialRampToValueAtTime(baseFreq * 1.8, now + 0.06);
  gain2.gain.setValueAtTime(0.0001, now);
  gain2.gain.exponentialRampToValueAtTime(volume * 0.4, now + 0.003);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc2.connect(gain2); gain2.connect(state.audio.destination);
  osc2.start(now); osc2.stop(now + 0.12);

  const osc3 = state.audio.createOscillator();
  const gain3 = state.audio.createGain();
  osc3.type = "square";
  osc3.frequency.setValueAtTime(baseFreq * 0.5, now);
  gain3.gain.setValueAtTime(0.0001, now);
  gain3.gain.exponentialRampToValueAtTime(volume * 0.15, now + 0.002);
  gain3.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  osc3.connect(gain3); gain3.connect(state.audio.destination);
  osc3.start(now); osc3.stop(now + 0.07);

  if (main) {
    haptic([8, 4, 8]);
  } else {
    haptic(5);
  }
}

export function hurtSound() {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;

  const osc1 = state.audio.createOscillator();
  const gain1 = state.audio.createGain();
  osc1.type = "sawtooth";
  osc1.frequency.setValueAtTime(140, now);
  osc1.frequency.exponentialRampToValueAtTime(40, now + 0.22);
  gain1.gain.setValueAtTime(0.11, now);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
  osc1.connect(gain1); gain1.connect(state.audio.destination);
  osc1.start(now); osc1.stop(now + 0.3);

  const osc2 = state.audio.createOscillator();
  const gain2 = state.audio.createGain();
  osc2.type = "square";
  osc2.frequency.setValueAtTime(240, now);
  osc2.frequency.exponentialRampToValueAtTime(70, now + 0.12);
  gain2.gain.setValueAtTime(0.07, now);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
  osc2.connect(gain2); gain2.connect(state.audio.destination);
  osc2.start(now); osc2.stop(now + 0.17);

  haptic([35, 25, 45]);
}

export function monsterDeathSound() {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;

  const osc1 = state.audio.createOscillator();
  const gain1 = state.audio.createGain();
  osc1.type = "sawtooth";
  osc1.frequency.setValueAtTime(200, now);
  osc1.frequency.exponentialRampToValueAtTime(35, now + 0.7);
  gain1.gain.setValueAtTime(0.13, now);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
  osc1.connect(gain1); gain1.connect(state.audio.destination);
  osc1.start(now); osc1.stop(now + 0.95);

  const osc2 = state.audio.createOscillator();
  const gain2 = state.audio.createGain();
  osc2.type = "square";
  osc2.frequency.setValueAtTime(440, now);
  osc2.frequency.exponentialRampToValueAtTime(70, now + 0.45);
  gain2.gain.setValueAtTime(0.07, now);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
  osc2.connect(gain2); gain2.connect(state.audio.destination);
  osc2.start(now); osc2.stop(now + 0.6);

  haptic([30, 20, 40, 25, 55]);
}

export function typewriterSound(variation = {}) {
  if (!state.audio || !state.soundEnabled) return;

  const now = state.audio.currentTime;

  const duration = variation.duration ?? 0.04;
  const startFreq = variation.startFreq ?? 380;
  const endFreq = variation.endFreq ?? 260;
  const gainValue = variation.gain ?? 0.015;
  const wave = variation.wave ?? "triangle";

  const osc = state.audio.createOscillator();
  const gain = state.audio.createGain();

  osc.type = wave;

  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(
    endFreq,
    now + duration * 0.6
  );

  gain.gain.setValueAtTime(gainValue, now);
  gain.gain.exponentialRampToValueAtTime(
    0.001,
    now + duration
  );

  osc.connect(gain);
  gain.connect(state.audio.destination);

  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export function typewriterSequence(kind = "click") {
  if (!state.soundEnabled) return;

  initAudio();
  if (!state.audio) return;

  state.audio.resume?.();

  const count = kind === "hover"
    ? (Math.random() < 0.65 ? 1 : 2)
    : (Math.random() < 0.35 ? 1 : 2);

  const gap = kind === "hover" ? 28 : 35;

  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      if (!state.soundEnabled || !state.audio) return;

      typewriterSound({
        startFreq: 480 + Math.random() * 100,
        endFreq: 360 + Math.random() * 50,

        duration: kind === "hover"
          ? 0.025 + Math.random() * 0.015
          : 0.035 + Math.random() * 0.015,

        gain: kind === "hover"
          ? 0.007 + Math.random() * 0.005
          : 0.014 + Math.random() * 0.007,

        wave: "triangle"
      });
    }, i * gap);
  }

  if (kind === "click") {
    haptic([3, 2, 3]);
  }
}

export function wallBounceSound() {
  if (!state.audio || !state.soundEnabled) return;
  const now = state.audio.currentTime;

  const osc = state.audio.createOscillator();
  const gain = state.audio.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(1200, now);
  osc.frequency.exponentialRampToValueAtTime(600, now + 0.04);
  gain.gain.setValueAtTime(0.025, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  osc.connect(gain); gain.connect(state.audio.destination);
  osc.start(now); osc.stop(now + 0.08);

  haptic(4);
}
