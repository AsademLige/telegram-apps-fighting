import { loadEnvConfig } from './api.js';
import { warmAsciiArt } from './ascii/pool.js';
import { monsterStage } from './ascii/view.js';
import { rescueFinish, retryPendingFinish } from './battlelog.js';
import { DEBUG_MODE, tg } from './context.js';
import { debugBoot } from './debug.js';
import { battleStartOverlay } from './dom.js';
import { MODE } from './modes/registry.js';
import { loadBattle, restartBattle, startNewBattle } from './session.js';
import { resolveSliderHit } from './slider/hit.js';
import { beginBattle, startGame } from './slider/round.js';
import { initAudio, toggleSound, typewriterSequence } from './sound.js';
import { S, state } from './state.js';
import { startTelemetry } from './telemetry.js';
import { setLoadingProgress } from './ui/loader.js';
import { showLoadedBattleScreen } from './ui/screens.js';
import { startDescriptionTypewriter } from './ui/typewriter.js';

// ==================== EVENTS ====================
function setupEventListeners() {
  const zone = document.getElementById("input-zone");

  document.querySelectorAll("button").forEach((button) => {
    button.addEventListener("mouseenter", () => {
      if (button.disabled) return;
      typewriterSequence("hover");
    });

    button.addEventListener("pointerdown", () => {
      if (button.disabled) return;
      typewriterSequence("click");
    });
  });

  zone.addEventListener("pointerdown", e => {
    e.preventDefault();
    resolveSliderHit(e);
  });

  document.addEventListener("keydown", e => {
    if (e.code !== "Space") return;
    if (battleStartOverlay.classList.contains("show")) return;
    e.preventDefault();
    if (e.repeat || !state.slider.active) return;
    resolveSliderHit(e);
  }, { passive: false });
  document.getElementById("start-battle-btn").addEventListener("click", function () {
    if (S.dossierRegistersBattle) { void startNewBattle(this); return; }
    beginBattle();
  });
  document.getElementById("end-btn").addEventListener("click", () => tg?.close());
  document.getElementById("retry-btn").addEventListener("click", () => void restartBattle());
  document.getElementById("next-btn").addEventListener("click", function () {
    void startNewBattle(this);
  });
  document.getElementById("exit-btn").addEventListener("click", () => tg?.close());
  document.getElementById("raid-exit-btn").addEventListener("click", () => tg?.close());
  document.getElementById("no-battle-exit-btn").addEventListener("click", () => tg?.close());
  document.getElementById("no-battle-reload-btn").addEventListener("click", function () {
    void startNewBattle(this);
  });

  const soundToggleBtn = document.getElementById("sound-toggle-btn");
  if (soundToggleBtn) {
    soundToggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSound();
    });
  }
}

MODE.applyChrome();
initAudio();
if (state.audio) {
  state.audio.resume();
}
startTelemetry();
setupEventListeners();

void warmAsciiArt().catch(() => { });

let monsterResizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(monsterResizeTimer);
  monsterResizeTimer = setTimeout(() => monsterStage.onResize(), 200);
});

if (DEBUG_MODE) window.FIGHTING_STATE = { state, S };

(async () => {
  await loadEnvConfig();
  if (DEBUG_MODE) {
    await debugBoot();
    return;
  }
  const loaded = await loadBattle();
  if (loaded) {
    const recovered = await retryPendingFinish();
    if (recovered) {
      window.location.reload();
      return;
    }
    await showLoadedBattleScreen();
    startGame();
    await startDescriptionTypewriter();
  }
})();

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !DEBUG_MODE) {
    rescueFinish(true);
    setLoadingProgress(50);
    window.location.reload();
  }
});
