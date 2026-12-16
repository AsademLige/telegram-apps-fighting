import { sliderTrack } from '../dom.js';
import { sliderDifficulty } from './timing.js';
import { S, state } from '../state.js';

function seededRandom(seed) {
  let x = seed >>> 0;
  return function () {
    x ^= (x << 13) >>> 0;
    x ^= x >>> 17;
    x ^= (x << 5) >>> 0;
    x >>>= 0;
    return x / 4294967296;
  };
}

export function maxHearts() {
  return S.sliderConfig.max_hearts || 3;
}

// Механика включена, только если сервер прислал ненулевой шанс: старый сервер не
// ждёт лишнего броска в потоке зон, а новый сервер смотрит на маркер в start-логе.
export function healZonesOn() {
  return (S.sliderConfig.heal_zone_chance || 0) > 0;
}

export function makeSliderZones() {
  let { zones: count } = sliderDifficulty();
  const rng = seededRandom((S.battleSeed ^ Math.imul(state.roundIndex + 1, 0x9E3779B9)) >>> 0);
  if (rng() < (S.sliderConfig.extra_zone_chance || 0)) count += 1;
  const zones = [];
  let attempts = 0;

  while (zones.length < count && attempts++ < 500) {
    const width = S.sliderConfig.min_zone_width + rng() * (S.sliderConfig.max_zone_width - S.sliderConfig.min_zone_width);
    const left = S.sliderConfig.min_zone_left + rng() * (S.sliderConfig.max_zone_left_bound - width);
    const candidate = { left, right: left + width, width, hit: false, required: true, critical: false, heal: false };
    if (zones.every(z => candidate.right + S.sliderConfig.zone_gap < z.left || candidate.left - S.sliderConfig.zone_gap > z.right)) {
      zones.push(candidate);
    }
  }

  let special = null;
  if (rng() < (S.sliderConfig.critical_zone_chance || 0.35)) {
    // Бросок лечения идёт до расстановки зоны и сдвигает весь дальнейший поток rng():
    // сервер повторяет его в том же порядке и при том же числе сердец.
    const heal = healZonesOn() && state.playerHearts < maxHearts() && rng() < S.sliderConfig.heal_zone_chance;
    for (let i = 0; i < 500 && !special; i++) {
      const width = S.sliderConfig.critical_zone_width;
      const left = S.sliderConfig.critical_min_left + rng() * (S.sliderConfig.critical_max_left_bound - width);
      const candidate = { left, right: left + width, width, hit: false, required: false, critical: !heal, heal };
      if (zones.every(z => candidate.right + S.sliderConfig.critical_gap < z.left || candidate.left - S.sliderConfig.critical_gap > z.right)) {
        special = candidate;
      }
    }
    if (special) zones.push(special);
  }

  zones.sort((a, b) => a.left - b.left);
  return zones;
}

export function renderSliderZones() {
  const oldZones = sliderTrack.querySelectorAll(":scope > .slider-zone");
  for (let i = 0; i < oldZones.length; i++) {
    oldZones[i].remove();
  }

  const fragment = document.createDocumentFragment();
  state.slider.zones.forEach((z, i) => {
    const el = document.createElement("div");
    el.className = "slider-zone" + (z.critical ? " critical" : "") + (z.heal ? " heal" : "");
    el.dataset.zone = i;
    el.style.left = (z.left * 100) + "%";
    el.style.width = (z.width * 100) + "%";
    el.style.setProperty('--zone-index', i);

    if (!z.critical && !z.heal) {
      const green = document.createElement("div");
      green.className = "zone-green";
      el.appendChild(green);
    }

    el.addEventListener('animationend', () => {
      el.style.animation = 'none';
      el.style.opacity = '1';
    }, { once: true });

    fragment.appendChild(el);
    z.el = el;
  });
  sliderTrack.appendChild(fragment);
}
