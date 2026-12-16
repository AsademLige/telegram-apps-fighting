import { ZONE_SPARK_FX } from '../config.js';
import { sliderFx, sliderTrack } from '../dom.js';

// Путь одной искры: интегральных кадров немного, дуга собирается шагом
// SEGMENTS, а дальше её разгоняет и гасит сам браузер.
function sparkPath(cfg, angle, speed, lifeMs) {
  const step = (lifeMs / 1000) / Math.max(1, cfg.SEGMENTS);
  const damp = Math.pow(cfg.DRAG, step);
  let x = 0;
  let y = 0;
  let vx = Math.cos(angle) * speed;
  let vy = Math.sin(angle) * speed * cfg.VY_K;
  // Все кадры пишут translate в одной форме (calc(-50% + px)), иначе браузер
  // не может интерполировать проценты с пикселями и меняет их дискретно.
  const frames = [{ transform: "translate(calc(-50% + 0px), calc(-50% + 0px)) scale(1)", opacity: 1, offset: 0 }];
  for (let k = 1; k <= cfg.SEGMENTS; k++) {
    vx *= damp;
    vy = vy * damp + cfg.GRAVITY * step;
    x += vx * step;
    y += vy * step;
    const p = k / cfg.SEGMENTS;
    frames.push({
      transform: `translate(calc(-50% + ${Math.round(x)}px), calc(-50% + ${Math.round(y)}px)) scale(${(1 - p * (1 - cfg.SCALE_END)).toFixed(2)})`,
      opacity: p >= 1 ? 0 : (p < 0.4 ? 1 : +(1 - (p - 0.4) / 0.6).toFixed(2)),
      offset: p
    });
  }
  return frames;
}

// kind = "normal" | "critical" | "heal": лечебная сыплет сердцами, чтобы возврат
// сердца читался даже боковым зрением на быстром беге бегунка.
export function shatterZone(zoneIndex, kind) {
  const el = sliderTrack.querySelector(`[data-zone="${zoneIndex}"]`);
  if (!el || !sliderFx || typeof sliderFx.animate !== "function") return;
  const cfg = ZONE_SPARK_FX;
  const big = kind === "critical" || kind === "heal";
  const sparkCount = kind === "heal" ? cfg.HEAL_COUNT : kind === "critical" ? cfg.CRIT_COUNT : cfg.COUNT;
  const count = Math.min(sparkCount, cfg.MAX - sliderFx.childElementCount);
  if (!(count > 0)) return;

  // Трек обрезан overflow:hidden, поэтому координаты искр считаем от слоя
  // поверх трека: разлёт выходит за границы полосы и успевает доиграть.
  const host = sliderFx.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const glyphs = kind === "heal" ? cfg.HEAL_GLYPHS : cfg.GLYPHS;
  const colors = kind === "heal" ? cfg.HEAL_COLORS : kind === "critical" ? cfg.CRIT_COLORS : cfg.COLORS;
  const sizes = big ? cfg.CRIT_SIZE_PX : cfg.SIZE_PX;

  for (let i = 0; i < count; i++) {
    const span = document.createElement("span");
    span.className = "zone-spark";
    span.textContent = glyphs[(Math.random() * glyphs.length) | 0];
    span.style.left = (box.left - host.left + Math.random() * box.width) + "px";
    span.style.top = (box.top - host.top + Math.random() * box.height) + "px";
    span.style.fontSize = Math.round(sizes[0] + Math.random() * (sizes[1] - sizes[0])) + "px";
    const color = colors[(Math.random() * colors.length) | 0];
    span.style.color = color;
    if (cfg.GLOW_PX > 0) span.style.textShadow = `0 0 ${cfg.GLOW_PX}px ${color}`;
    sliderFx.appendChild(span);

    const life = cfg.LIFE_MS[0] + Math.random() * (cfg.LIFE_MS[1] - cfg.LIFE_MS[0]);
    const speed = cfg.SPEED_PX[0] + Math.random() * (cfg.SPEED_PX[1] - cfg.SPEED_PX[0]);
    const anim = span.animate(sparkPath(cfg, Math.random() * Math.PI * 2, speed, life), {
      duration: Math.round(life),
      easing: "linear",
      fill: "forwards"
    });
    anim.onfinish = () => span.remove();
    // На скрытой вкладке браузер не обновляет кадры, и finish не приходит:
    // таймер страхует слой от застывших искр, когда игрок вернётся в бой.
    setTimeout(() => span.remove(), life + 120);
  }
}
