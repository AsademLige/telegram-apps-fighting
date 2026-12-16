import { typewriterSound } from '../sound.js';
import { S, state } from '../state.js';

async function typewriterEffect(element, text, speed = 30) {
  if (!element) return;

  element.style.opacity = '0';
  element.style.transition = 'none';
  element.textContent = text;

  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const requiredHeight = element.offsetHeight;
  const requiredWidth = element.offsetWidth;

  element.style.minHeight = requiredHeight + 'px';
  element.style.minWidth = requiredWidth + 'px';
  element.textContent = '';

  element.style.opacity = '';
  element.style.transition = '';

  const cursor = document.createElement('span');
  cursor.className = 'typewriter-cursor';
  element.appendChild(cursor);

  for (let i = 0; i < text.length; i++) {
    const char = document.createTextNode(text[i]);
    element.insertBefore(char, cursor);
    element.appendChild(cursor);

    if (state.soundEnabled && state.audio) {
      typewriterSound();
    }

    await new Promise(resolve => setTimeout(resolve, speed));
  }
}

export async function typeDossierDescription(text) {
  const descEl = document.getElementById("dossier-desc");
  if (descEl) await typewriterEffect(descEl, text || "[ДАННЫЕ УДАЛЕНЫ]", 25);
}

export async function startDescriptionTypewriter() {
  await typeDossierDescription(S.tg_data.monster_desc);
}
