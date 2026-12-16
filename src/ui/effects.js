import { flashOverlay, gameEl, notificationEl, sliderKnob } from '../dom.js';

export function deathFlash() {
  flashOverlay.style.background = "#ff6644";
  flashOverlay.classList.remove("flash");
  void flashOverlay.offsetWidth;
  flashOverlay.classList.add("flash");

  setTimeout(() => {
    flashOverlay.style.background = "#63b85b";
  }, 300);
}

export function bounceKnob() {
  sliderKnob.classList.remove("bounce");
  void sliderKnob.offsetWidth;
  sliderKnob.classList.add("bounce");
}

export function showNotification(text, color, damage = 0) {
  notificationEl.textContent = text;
  notificationEl.style.color = color;

  const baseSize = 24;
  const sizeBoost = Math.min(damage / 3, 22);
  notificationEl.style.setProperty('--notif-size', `${baseSize + sizeBoost}px`);

  const offsetX = (Math.random() - 0.5) * 80;
  const offsetY = (Math.random() - 0.5) * 40;
  notificationEl.style.setProperty('--notif-x', `${offsetX}px`);
  notificationEl.style.setProperty('--notif-y', `${offsetY}px`);

  notificationEl.classList.remove("show");
  void notificationEl.offsetWidth;
  notificationEl.classList.add("show");
}

export function flashScreen() {
  flashOverlay.classList.remove("flash"); void flashOverlay.offsetWidth;
  flashOverlay.classList.add("flash");
}

export function shakeScreen() {
  gameEl.classList.remove("shake"); void gameEl.offsetWidth;
  gameEl.classList.add("shake");
}
