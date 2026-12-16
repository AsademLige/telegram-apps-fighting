import { ASCII_DAMAGE, ASCII_DEBRY_GRAVITY, ASCII_FIT_UPSCALE, ASCII_FONT_STACK, ASCII_FRONTIER, ASCII_REVEAL_MS, ASCII_SCRAMBLE_TAIL, ASCII_STAGE_MAX, GLYPH_ASPECT, MIN_CELL_H } from './config.js';
import { newCanvas } from './engine.js';
import { loadAsciiArt } from './pool.js';

/* ========================= ASCII-МОДЕЛЬ =========================
   Печать ascii-арта из json-сетки: запечённое полотно + покадровое
   проявление (скрэмбл на фронте) и разрушение модели прямо в данных. */

const asciiViews = [];

let asciiRaf = null;

function asciiStep(ts) {
  asciiRaf = null;
  let busy = false;
  for (const view of asciiViews) {
    if (view.draw(ts)) busy = true;
  }
  if (busy) asciiRaf = requestAnimationFrame(asciiStep);
}

function asciiSchedule() {
  if (!asciiRaf) asciiRaf = requestAnimationFrame(asciiStep);
}

class AsciiView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.art = null;
    this.ready = false;
    this.visible = false;
    this.particles = [];
    this.drips = [];
    this.splatters = [];
    this.wounds = [];
    this.woundFlag = null;
    this.dripTimer = 0;
    this.queued = [];
    this.buildTimer = null;
    this.retries = 0;
    this.hpLost = 0;
  }

  async load(url) {
    this.art = await loadAsciiArt(url);
    this.build(true);
  }

  build(reveal) {
    this.retries = 0;
    this._build(reveal);
  }

  // Размер берём из слота, а не из канваса, и режем потолком ASCII_STAGE_MAX
  _stageBox() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    return ASCII_STAGE_MAX > 0
      ? { width: Math.min(r.width, ASCII_STAGE_MAX), height: Math.min(r.height, ASCII_STAGE_MAX) }
      : { width: r.width, height: r.height };
  }

  _build(reveal) {
    const art = this.art;
    if (!art) return;

    const box = this._stageBox();
    if (box.width < 2 || box.height < 2) {
      // #game ещё display:none — собираем, как только арена появится
      if (this.retries++ >= 60) return;
      clearTimeout(this.buildTimer);
      this.buildTimer = setTimeout(() => this._build(reveal), 250);
      return;
    }
    clearTimeout(this.buildTimer);

    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const byHeight = Math.floor(box.height * dpr / art.rows);
    const byWidth = Math.floor(box.width * dpr / (art.cols * GLYPH_ASPECT));
    const cellH = Math.max(MIN_CELL_H, Math.min(byHeight, byWidth));
    // Целые ячейки держат сетку crisp, но на мелком слоте округление до 1px
    // ломает пропорции глифа — там оставляем дробную ширину.
    const cellW = cellH >= 4 ? Math.max(1, Math.round(cellH * GLYPH_ASPECT)) : cellH * GLYPH_ASPECT;

    const keepAlive = this.alive && this.alive.length === art.cellCount ? this.alive : null;

    this.cellW = cellW;
    this.cellH = cellH;
    this.baked = art.bake(cellW, cellH);
    this.atlas = art.scrambleAtlas(cellW, cellH);

    this.artCanvas = newCanvas(this.baked.width, this.baked.height);
    this.artCtx = this.artCanvas.getContext('2d');
    this.artCtx.drawImage(this.baked, 0, 0);

    this.settledCanvas = newCanvas(this.baked.width, this.baked.height);
    this.settledCtx = this.settledCanvas.getContext('2d');

    this.canvas.width = this.baked.width;
    this.canvas.height = this.baked.height;

    // Бейк подгоняем под слот «сдерживанием»: вниз — чтобы не вылез за арену,
    // вверх — когда ячейку уже не ужать (MIN_CELL_H) и модель остаётся меньше слота.
    this._fitCss(box, dpr);

    this.settledFlag = new Uint8Array(art.cellCount);
    this.woundFlag = new Uint8Array(art.cellCount);
    if (keepAlive) {
      // ресайз посреди боя: пробоины переносим, кровь остаётся на старом полотне
      this.alive = keepAlive;
      this.destroyed = 0;
      for (const j of art.body) {
        if (this.alive[j]) continue;
        this.destroyed++;
        this.artCtx.clearRect((j % art.cols) * cellW, ((j / art.cols) | 0) * cellH, cellW, cellH);
      }
    } else {
      this.alive = new Uint8Array(art.cellCount).fill(1);
      this.destroyed = 0;
      this.hpLost = 0;
    }

    this.revealDone = !reveal;
    this.revealStart = null;
    this.settledPtr = this.revealDone ? art.byOrder.length : 0;
    this.bandEnd = this.settledPtr;
    this.lastTs = 0;
    this.particles = [];
    this.drips = [];
    this.splatters = [];
    this.wounds = [];
    this.dripTimer = 0;

    if (!asciiViews.includes(this)) asciiViews.push(this);

    this.ready = true;
    this._flushQueue();
    asciiSchedule();
  }

  reset() {
    if (!this.ready) return;
    this.artCtx.clearRect(0, 0, this.artCanvas.width, this.artCanvas.height);
    this.artCtx.drawImage(this.baked, 0, 0);
    this.settledCtx.clearRect(0, 0, this.settledCanvas.width, this.settledCanvas.height);
    this.alive.fill(1);
    this.settledFlag.fill(0);
    this.destroyed = 0;
    this.hpLost = 0;
    this.particles.length = 0;
    this.drips.length = 0;
    this.splatters.length = 0;
    this.wounds.length = 0;
    if (this.woundFlag) this.woundFlag.fill(0);
    this.dripTimer = 0;
    this.revealDone = false;
    this.revealStart = null;
    this.settledPtr = 0;
    this.bandEnd = 0;
    asciiSchedule();
  }

  setShow(on) {
    this.visible = on;
    this.canvas.hidden = !on;
    if (!on) return;
    if (!this.ready && this.art) this.build(true);
    asciiSchedule();
  }

  _flushQueue() {
    const queued = this.queued;
    this.queued = [];
    for (const job of queued) {
      if (job.fatal) this.fatal(job.options || {});
      else this.hit(job.ratio, job.options);
    }
  }

  _settle(t) {
    const art = this.art;
    const idx = art.byOrder;
    const order = art.order;
    const cols = art.cols;
    const settled = this.settledCtx;
    const src = this.artCanvas;
    const cw = this.cellW;
    const ch = this.cellH;

    while (this.settledPtr < idx.length && order[idx[this.settledPtr]] < t) {
      const j = idx[this.settledPtr++];
      this.settledFlag[j] = 1;
      const x = (j % cols) * cw;
      const y = ((j / cols) | 0) * ch;
      settled.drawImage(src, x, y, cw, ch, x, y, cw, ch);
    }
  }

  draw(ts) {
    if (!this.ready || !this.visible) return false;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const art = this.art;
    let busy = false;

    if (!this.revealDone) {
      if (this.revealStart === null) this.revealStart = ts;
      const p = Math.min(1, (ts - this.revealStart) / ASCII_REVEAL_MS);
      const t = p >= 1 ? 2 : 3 * p * p - 2 * p * p * p;

      this._settle(t - ASCII_FRONTIER);

      const idx = art.byOrder;
      if (this.bandEnd < this.settledPtr) this.bandEnd = this.settledPtr;
      while (this.bandEnd < idx.length && art.order[idx[this.bandEnd]] < t + ASCII_SCRAMBLE_TAIL) this.bandEnd++;

      const cols = art.cols;
      const cw = this.cellW;
      const ch = this.cellH;
      const tick = Math.floor(p * ASCII_REVEAL_MS / 85);
      const lo = art.scrambleLo;
      const range = art.scrambleRange;
      const atlas = this.atlas;

      for (let k = this.settledPtr; k < this.bandEnd; k++) {
        const j = idx[k];
        let h = ((j * 0x9E3779B1) + (tick * 0x85EBCA77)) >>> 0;
        h ^= h >>> 15;
        h = (h * 0x2C1B3C6D) >>> 0;
        h ^= h >>> 13;
        const g = lo + (h % range);
        ctx.drawImage(atlas, g * cw, 0, cw, ch, (j % cols) * cw, ((j / cols) | 0) * ch, cw, ch);
      }

      ctx.drawImage(this.settledCanvas, 0, 0);

      if (p >= 1) {
        this.bandEnd = this.settledPtr;
        this.revealDone = true;
      }
      busy = true;
    } else {
      ctx.drawImage(this.artCanvas, 0, 0);
    }

    const now = ts || performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - (this.lastTs || now)) / 1000));

    if (this.particles.length) {
      const cw = this.cellW;
      const ch = this.cellH;

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const q = this.particles[i];
        q.age += dt * 1000;
        if (q.age >= q.life) {
          this.particles.splice(i, 1);
          continue;
        }
        q.vy += ASCII_DEBRY_GRAVITY * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        ctx.globalAlpha = 1 - q.age / q.life;
        ctx.drawImage(this.baked, q.sx, q.sy, cw, ch, Math.round(q.x), Math.round(q.y), cw, ch);
      }
      ctx.globalAlpha = 1;
      busy = true;
    }

    if (this._updateSplatter(dt, ctx)) busy = true;
    if (this._updateDrips(dt, ctx)) busy = true;

    this.lastTs = ts;
    return busy;
  }

  _patch(j, draw) {
    const cols = this.art.cols;
    const x = (j % cols) * this.cellW;
    const y = ((j / cols) | 0) * this.cellH;
    draw(this.artCtx, x, y);
    if (!this.revealDone && this.settledFlag[j]) draw(this.settledCtx, x, y);
  }

  _destroyCell(j) {
    if (!this.alive[j]) return false;
    this.alive[j] = 0;
    this.destroyed++;
    this._addWound(j);
    const cw = this.cellW;
    const ch = this.cellH;
    this._patch(j, (g, x, y) => g.clearRect(x, y, cw, ch));
    return true;
  }

  _bloodCell(j, alpha, colorCss) {
    if (!this.alive[j] || !this.art.glyph[j]) return;
    const cw = this.cellW;
    const ch = this.cellH;
    const glyphs = ASCII_DAMAGE.BLOOD_GLYPHS;
    if (glyphs && glyphs.length) {
      // символ выбираем до _patch: он рисует на два канваса, и клетки не должны разойтись
      const glyph = glyphs[(Math.random() * glyphs.length) | 0];
      const font = `${this.art._font(cw, ch)}px ${ASCII_FONT_STACK}`;
      this._patch(j, (g, x, y) => {
        g.clearRect(x, y, cw, ch);
        g.globalAlpha = alpha;
        g.font = font;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = colorCss;
        g.fillText(glyph, x + cw / 2, y + ch / 2);
        g.globalAlpha = 1;
      });
      return;
    }
    this._patch(j, (g, x, y) => {
      g.globalAlpha = alpha;
      g.fillStyle = colorCss;
      g.fillRect(x - 1, y - 1, cw + 2, ch + 2);
      g.globalAlpha = 1;
    });
  }

  _randomAlive() {
    const body = this.art.body;
    for (let attempt = 0; attempt < 12; attempt++) {
      const j = body[(Math.random() * body.length) | 0];
      if (this.alive[j]) return j;
    }
    const start = (Math.random() * body.length) | 0;
    for (let i = 0; i < body.length; i++) {
      const j = body[(start + i) % body.length];
      if (this.alive[j]) return j;
    }
    return -1;
  }

  // Живая клетка рядом с указанной: обходим кольца вокруг попадания, поэтому
  // все куски одного удара лепятся в одном месте, а не по всей модели.
  _nearAlive(center, radiusCells) {
    const art = this.art;
    const cols = art.cols;
    const rows = art.rows;
    const cx = center % cols;
    const cy = (center / cols) | 0;
    const maxR = Math.max(1, Math.round(radiusCells));
    const hardR = Math.max(cols, rows);
    for (let ring = 0; ring <= hardR; ring++) {
      const span = ring === 0 ? 1 : ring * 8;
      for (let i = 0; i < span; i++) {
        const ang = (i / span) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(ang) * ring);
        const y = Math.round(cy + Math.sin(ang) * ring);
        if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
        const j = y * cols + x;
        if (art.glyph[j] && this.alive[j]) {
          // в пределах заданного разлёта берём первую попавшуюся, выше —
          // только ближайшую, чтобы куски уползали от раны, а не прыгали по телу
          if (ring <= maxR || Math.random() < 0.3) return j;
        }
      }
    }
    return -1;
  }

  _neighbours(cx, cy, radius, inside) {
    const art = this.art;
    const cols = art.cols;
    const rows = art.rows;
    const r = Math.ceil(radius) + 1;
    for (let y = Math.max(0, cy - r); y <= Math.min(rows - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(cols - 1, cx + r); x++) {
        inside(y * cols + x, Math.hypot(x - cx, y - cy) / radius);
      }
    }
  }

  _carve(center, area) {
    const art = this.art;
    const cols = art.cols;
    const radius = Math.max(1, Math.sqrt(area / Math.PI));
    const cx = center % cols;
    const cy = (center / cols) | 0;
    const removed = [];
    const edge = [];

    this._neighbours(cx, cy, radius, (j, d) => {
      if (d > 1 || !this.alive[j]) {
        if (d <= ASCII_DAMAGE.BLOOD_RING) edge.push(j);
        return;
      }
      const bite = 1 - ASCII_DAMAGE.HOLE_JITTER * Math.random();
      if (d < bite) {
        if (this._destroyCell(j)) removed.push(j);
      } else {
        edge.push(j);
      }
    });

    this._bleed(edge, 0.75);
    return removed;
  }

  // Обход клеток прямого разреза: для каждой клетки t — координата вдоль
  // разреза, perp — расстояние поперёк. Берём только полосу |t|<=halfLen, perp<=reach.
  _slashCells(cx, cy, angle, halfLen, reach, cb) {
    const art = this.art;
    const cols = art.cols;
    const rows = art.rows;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const r = Math.ceil(halfLen + reach) + 1;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(cols - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(rows - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const t = dx * ca + dy * sa;
        if (t < -halfLen || t > halfLen) continue;
        const perp = Math.abs(-dx * sa + dy * ca);
        if (perp > reach) continue;
        cb(y * cols + x, t, perp);
      }
    }
  }

  // Сильный разрез: тонкая длинная рвань с дырой посередине и кровью вокруг.
  // Полосу идём узлами шаг в полклетки — так она не рассыпается на отдельные
  // ошмётки там, где тело тонкое или клетка уже выбита.
  _slashCarve(center, area) {
    const cfg = ASCII_DAMAGE;
    const art = this.art;
    const cols = art.cols;
    const rows = art.rows;
    const cx = center % cols;
    const cy = (center / cols) | 0;
    const angle = Math.random() * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const width = Math.max(0.6, cfg.SLASH_WIDTH);
    const maxHalf = Math.max(cfg.SLASH_MIN_LEN, cfg.SLASH_MAX_LEN_FRAC * Math.max(cols, rows));
    const halfLen = Math.min(maxHalf, Math.max(cfg.SLASH_MIN_LEN, area / (4 * width)));
    const reach = width + cfg.SLASH_BLOOD_RING;
    const band = Math.ceil(reach);
    const removed = [];
    const edge = [];
    const seen = new Set();
    const grab = (x, y) => {
      const j = y * cols + x;
      if (seen.has(j)) return;
      seen.add(j);
      if (!art.glyph[j] || !this.alive[j]) return;
      const perp = Math.abs(-(x - cx) * sa + (y - cy) * ca);
      if (perp <= width) {
        if (this._destroyCell(j)) removed.push(j);
      } else {
        edge.push(j);
      }
    };

    for (let t = -halfLen; t <= halfLen; t += 0.5) {
      const nx = Math.round(cx + ca * t);
      const ny = Math.round(cy + sa * t);
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      for (let dy = -band; dy <= band; dy++) {
        const y = ny + dy;
        if (y < 0 || y >= rows) continue;
        for (let dx = -band; dx <= band; dx++) {
          const x = nx + dx;
          if (x < 0 || x >= cols) continue;
          grab(x, y);
        }
      }
    }

    this._bleed(edge, 0.75);
    return removed;
  }

  // Слабый разрез: только тонкая кровавая полоса, без выбивания клеток.
  _slashStain(cellBudget) {
    const cfg = ASCII_DAMAGE;
    const art = this.art;
    const center = this._randomAlive();
    if (center < 0) return;
    const cols = art.cols;
    const cx = center % cols;
    const cy = (center / cols) | 0;
    const angle = Math.random() * Math.PI * 2;
    const maxHalf = Math.max(cfg.SLASH_MIN_LEN, cfg.SLASH_MAX_LEN_FRAC * Math.max(cols, art.rows));
    const halfLen = Math.min(maxHalf, Math.max(cfg.SLASH_MIN_LEN, cellBudget / 2));
    const line = [];

    this._slashCells(cx, cy, angle, halfLen, cfg.SLASH_WIDTH + 0.4, (j, t, perp) => {
      if (!this.alive[j]) return;
      line.push(j);
    });
    this._bleed(line, cfg.STAIN_ALPHA[1]);
  }

  _bleed(cells, maxAlpha) {
    const art = this.art;
    for (const j of cells) {
      if (!this.alive[j] || Math.random() > 0.72) continue;
      // залита кровью — значит рядом настоящая рана, и капать должно именно с неё
      this._addWound(j);
      const alpha = maxAlpha * (0.45 + Math.random() * 0.55);
      const roll = Math.random();
      const colorCss = roll < 0.3 ? art.bloodLight : (roll < 0.75 ? art.bloodCss : art.bloodDark);
      this._bloodCell(j, alpha, colorCss);
    }
  }

  _spawnDebris(removed) {
    const cfg = ASCII_DAMAGE;
    const take = Math.min(cfg.DEBRY_MAX, removed.length);
    for (let i = 0; i < take; i++) {
      const j = removed[((Math.random() * removed.length) | 0)];
      const x = (j % this.art.cols) * this.cellW;
      const y = ((j / this.art.cols) | 0) * this.cellH;
      const kick = 120 + Math.random() * 220;
      const angle = -Math.PI * Math.random();
      this.particles.push({
        sx: x, sy: y, x, y,
        vx: Math.cos(angle) * kick,
        vy: Math.sin(angle) * kick * 0.7,
        age: 0,
        life: cfg.DEBRY_LIFE_MS * (0.6 + Math.random() * 0.6)
      });
    }
  }

  // Рана — источник капель: помним клетку, но не раздуваем список бесконечно.
  _addWound(j) {
    const w = this.wounds;
    w.push(j);
    if (w.length > ASCII_DAMAGE.WOUND_MAX) w.shift();
    if (this.woundFlag) this.woundFlag[j] = 1;
  }

  // Капля крови: сосулька из нескольких ASCII-символов, которая сочится с
  // нижнего края раны, а не из её середины, и стекает вниз.
  _spawnDrip() {
    const cfg = ASCII_DAMAGE;
    const art = this.art;
    if (!this.wounds.length) return;
    const cols = art.cols;
    const rows = art.rows;
    const cw = this.cellW;
    const ch = this.cellH;
    const j = this.wounds[(Math.random() * this.wounds.length) | 0];
    const cxp = j % cols;
    const cyp = (j / cols) | 0;
    // спускаемся по колонке раны до её нижнего края — там капля и отрывается
    const flag = this.woundFlag;
    let bottom = cyp;
    let viable = true;
    if (flag) {
      for (let y = cyp + 1; y < rows && y <= cyp + cfg.DRIP_EXIT_CAP; y++) {
        if (!flag[y * cols + cxp]) break;
        bottom = y;
      }
      // край раны так и не найден (потолок поиска или низ модели) — капать не с чего
      if (bottom + 1 >= rows || flag[(bottom + 1) * cols + cxp]) viable = false;
    }
    if (!viable) return;
    const heads = cfg.DRIP_HEADS;
    const tails = cfg.DRIP_TAIL;
    const head = heads[(Math.random() * heads.length) | 0];
    const tail = tails[(Math.random() * tails.length) | 0];
    const roll = Math.random();
    const color = roll < 0.55 ? art.bloodCss : (roll < 0.85 ? art.bloodDark : art.bloodLight);
    this.drips.push({
      x: (cxp + 0.5) * cw + (Math.random() - 0.5) * cfg.DRIP_WANDER * cw,
      y: (bottom + 1) * ch,
      vx: (Math.random() - 0.5) * 8,
      vy: 6 + Math.random() * 20,
      age: 0,
      life: cfg.DRIP_LIFE_MS * (0.7 + Math.random() * 0.6),
      head,
      tail,
      color
    });
  }

  // Эмиссия + отрисовка капель одним шагом; возвращает, есть ли анимация (busy для rAF).
  _updateDrips(dt, ctx) {
    const cfg = ASCII_DAMAGE;
    if (cfg.DRIP_ENABLED && this.revealDone && this.wounds.length) {
      this.dripTimer += dt * 1000;
      const interval = Math.max(cfg.DRIP_MIN_INTERVAL_MS, cfg.DRIP_INTERVAL_MS - this.wounds.length * cfg.DRIP_WOUND_FACTOR);
      while (this.dripTimer >= interval && this.drips.length < cfg.DRIP_MAX) {
        this.dripTimer -= interval;
        this._spawnDrip();
      }
      if (this.dripTimer > interval) this.dripTimer = interval;
    }
    if (!this.drips.length) return false;
    const base = this.art._font(this.cellW, this.cellH);
    const headFont = base * cfg.DRIP_SCALE;
    const step = base * cfg.DRIP_TAIL_STEP;
    const tailLen = Math.max(0, cfg.DRIP_TAIL_LEN | 0);
    const bottom = this.canvas.height + headFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = this.drips.length - 1; i >= 0; i--) {
      const q = this.drips[i];
      q.age += dt * 1000;
      q.vy += cfg.DRIP_GRAVITY * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.age >= q.life || q.y > bottom) {
        this.drips.splice(i, 1);
        continue;
      }
      const fade = Math.max(0, Math.min(1, 1 - q.age / q.life));
      ctx.fillStyle = q.color;
      // хвост: тонкие символы над головой, чем выше — тем бледнее
      for (let k = tailLen; k >= 1; k--) {
        ctx.globalAlpha = Math.max(0, Math.min(1, fade * Math.pow(cfg.DRIP_TAIL_FADE, k)));
        ctx.font = `${Math.round(base * cfg.DRIP_TAIL_SCALE * (1 - (k - 1) * 0.08))}px ${ASCII_FONT_STACK}`;
        ctx.fillText(q.tail, Math.round(q.x), Math.round(q.y - k * step));
      }
      // голова: самый крупный и яркий символ капли
      ctx.globalAlpha = fade;
      ctx.font = `${Math.round(headFont)}px ${ASCII_FONT_STACK}`;
      ctx.fillText(q.head, Math.round(q.x), Math.round(q.y));
    }
    ctx.globalAlpha = 1;
    return true;
  }

  // Направление брызг: сторона атакующего, произвольный угол или во все стороны.
  _resolveSpray(dir) {
    if (dir && typeof dir === 'object') {
      return {
        radial: dir.radial === true,
        angle: Number.isFinite(dir.angle) ? dir.angle : null,
        spread: Number.isFinite(dir.spread) ? dir.spread : null
      };
    }
    const named = {
      left: Math.PI,
      right: 0,
      up: -Math.PI / 2,
      down: Math.PI / 2
    };
    if (dir in named) return { radial: false, angle: named[dir], spread: null };
    if (Number.isFinite(dir)) return { radial: false, angle: dir, spread: null };
    return { radial: true, angle: null, spread: null };
  }

  // Брызги крови из раны: летят в сторону удара и оставляют на модели метки.
  _spawnSplatter(cells, strength, options = {}) {
    const cfg = ASCII_DAMAGE;
    if (!cfg.SPLAT_ENABLED || !cfg.SPLAT_GLYPHS.length || !cells.length) return;
    const dir = this._resolveSpray(options.splatDir !== undefined ? options.splatDir : cfg.SPLAT_DIR);
    const spread = dir.spread !== null ? dir.spread : cfg.SPLAT_SPREAD;
    const radial = dir.radial;
    const base = radial ? null : dir.angle;
    const art = this.art;
    const cols = art.cols;
    const glyphs = cfg.SPLAT_GLYPHS;
    const speed = cfg.SPLAT_SPEED;
    const count = Math.min(
      cfg.SPLAT_COUNT_MAX,
      Math.round(cfg.SPLAT_COUNT_MIN + strength * cfg.SPLAT_COUNT_STEP * 100)
    );
    const marks = [];
    for (let i = 0; i < count; i++) {
      const j = cells[(Math.random() * cells.length) | 0];
      const cx = (j % cols) * this.cellW + this.cellW / 2;
      const cy = ((j / cols) | 0) * this.cellH + this.cellH / 2;
      // угол: radial — весь круг, иначе вокруг направления удара
      const a = radial ? Math.random() * Math.PI * 2 : base + (Math.random() * 2 - 1) * spread;
      const v = speed[0] + Math.random() * (speed[1] - speed[0]);
      const roll = Math.random();
      this.splatters.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 0.8,
        age: 0,
        life: cfg.SPLAT_LIFE_MS * (0.6 + Math.random() * 0.7),
        glyph: glyphs[(Math.random() * glyphs.length) | 0],
        color: roll < 0.3 ? art.bloodLight : (roll < 0.75 ? art.bloodCss : art.bloodDark)
      });
      marks.push({ x: cx, y: cy, a: a });
    }
    // часть брызг оседает на модели короткими метками
    if (cfg.SPLAT_MARKS) {
      const take = Math.min(cfg.SPLAT_MARK_MAX, marks.length);
      const maxDrift = Math.max(art.cols, art.rows) * this.cellW * 0.12;
      for (let i = 0; i < take; i++) {
        const m = marks[(Math.random() * marks.length) | 0];
        const drift = this.cellW + Math.random() * maxDrift;
        const j = this._cellAt(m.x + Math.cos(m.a) * drift, m.y + Math.sin(m.a) * drift);
        if (j < 0) continue;
        const alpha = cfg.SPLAT_MARK_ALPHA[0] + Math.random() * (cfg.SPLAT_MARK_ALPHA[1] - cfg.SPLAT_MARK_ALPHA[0]);
        this._bloodCell(j, alpha, art.bloodDark);
      }
    }
    // если таб был скрыт, кадры не шли — подрезаем хвост, чтобы не выстрелить залпом
    if (this.splatters.length > cfg.SPLAT_MAX) this.splatters.splice(0, this.splatters.length - cfg.SPLAT_MAX);
    asciiSchedule();
  }

  // Клетка под пиксельной координатой (или -1, если за пределами/пусто).
  _cellAt(px, py) {
    const art = this.art;
    if (px < 0 || py < 0) return -1;
    const x = Math.floor(px / this.cellW);
    const y = Math.floor(py / this.cellH);
    if (x < 0 || y < 0 || x >= art.cols || y >= art.rows) return -1;
    const j = y * art.cols + x;
    return art.glyph[j] ? j : -1;
  }

  _updateSplatter(dt, ctx) {
    const cfg = ASCII_DAMAGE;
    if (!this.splatters.length) return false;
    const base = this.art._font(this.cellW, this.cellH);
    const size = Math.max(1, Math.round(base * 0.8));
    const font = `${size}px ${ASCII_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = this.splatters.length - 1; i >= 0; i--) {
      const q = this.splatters[i];
      q.age += dt * 1000;
      if (q.age >= q.life) {
        this.splatters.splice(i, 1);
        continue;
      }
      const damp = Math.pow(cfg.SPLAT_DRAG, dt * 60);
      q.vx *= damp;
      q.vy = q.vy * damp + cfg.SPLAT_GRAVITY * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      ctx.globalAlpha = Math.max(0, 1 - q.age / q.life);
      ctx.fillStyle = q.color;
      ctx.font = font;
      ctx.fillText(q.glyph, Math.round(q.x), Math.round(q.y));
    }
    ctx.globalAlpha = 1;
    return true;
  }

  _stain(cellBudget) {
    const cfg = ASCII_DAMAGE;
    const art = this.art;
    const center = this._randomAlive();
    if (center < 0) return;
    const cols = art.cols;
    const cx = center % cols;
    const cy = (center / cols) | 0;
    const spread = Math.min(2.5, cellBudget / 8);
    const radius = 1 + spread * (0.6 + Math.random() * 0.8);
    const splashed = [];

    this._neighbours(cx, cy, radius, (j, d) => {
      if (d > 1.4) return;
      splashed.push(j);
    });
    this._bleed(splashed, cfg.STAIN_ALPHA[1]);

    let drops = 0;
    // брызги летят рядом с раной: случайные точки по всей модели читаются
    // как отдельные повреждения
    const splash = radius * (1 + cfg.STAIN_SPLASH);
    while (drops < Math.max(2, (cellBudget / 3) | 0)) {
      const j = this._nearAlive(center, splash);
      if (j < 0) break;
      this._bloodCell(j, cfg.STAIN_ALPHA[0] + Math.random() * 0.3, art.bloodDark);
      drops++;
    }
  }

  hit(ratio, options = {}) {
    if (!ASCII_DAMAGE.ENABLED) return;
    if (!this.ready) {
      this.queued.push({ ratio, options });
      return;
    }

    const cfg = ASCII_DAMAGE;
    const art = this.art;
    const r = Math.max(0, Math.min(1, ratio));
    const capacity = art.body.length * cfg.MAX_DESTROYED - this.destroyed;

    // Удары могут быть частыми и мелкими: без шага hp модель до конца боя только
    // мажется кровью, так что кусок дополнительно срывается по пройденным долям hp.
    const lostBefore = this.hpLost;
    this.hpLost = lostBefore + r;
    const stepped = cfg.HP_CHUNK_STEP > 0
      ? Math.floor(this.hpLost / cfg.HP_CHUNK_STEP) - Math.floor(lostBefore / cfg.HP_CHUNK_STEP)
      : 0;
    const strength = Math.max(r, stepped * cfg.HP_CHUNK_HOLE);

    let removed = [];
    if (strength >= cfg.STRONG_RATIO && capacity > 4) {
      const area = Math.min(Math.round(strength * art.body.length * cfg.HOLE_AREA), Math.round(capacity));
      const slash = cfg.SLASH_ENABLED && Math.random() < cfg.SLASH_CHANCE;
      // разрез — одна полоса на весь удар, дыра — несколько кусков
      const chunks = slash
        ? Math.max(1, cfg.SLASH_CHUNKS)
        : Math.max(1, Math.min(cfg.HOLE_CHUNKS_MAX, Math.round(area / cfg.HOLE_TARGET_CELLS)));
      const per = Math.max(4, Math.round(area / chunks / cfg.HOLE_YIELD));
      // одна точка попадания на удар: куски ставим рядом, иначе удар
      // выглядит как несколько ран в разных местах тела
      const center = this._randomAlive();
      if (center >= 0) {
        const spread = cfg.CHUNK_SPREAD * Math.max(art.cols, art.rows);
        for (let i = 0; i < chunks; i++) {
          const at = i === 0 ? center : this._nearAlive(center, spread);
          if (at < 0) break;
          removed = removed.concat(slash ? this._slashCarve(at, per) : this._carve(at, per));
        }
      }
    } else {
      const count = Math.round(strength * art.body.length * cfg.HOLE_AREA * 2.5);
      const budget = Math.max(cfg.STAIN_CELLS_MIN, Math.min(cfg.STAIN_CELLS_MAX, count));
      if (cfg.SLASH_ENABLED && Math.random() < cfg.SLASH_CHANCE) this._slashStain(budget);
      else this._stain(budget);
    }

    if (options.debris !== false && removed.length) this._spawnDebris(removed);
    if (removed.length) this._spawnSplatter(removed, strength, options);
    asciiSchedule();
  }

  fatal(options = {}) {
    if (!ASCII_DAMAGE.ENABLED) return;
    if (!this.ready) {
      this.queued.push({ fatal: true, options });
      return;
    }
    const art = this.art;
    const target = Math.round(art.body.length * ASCII_DAMAGE.MAX_DESTROYED) - this.destroyed;
    if (target <= 0) return;
    const chunks = ASCII_DAMAGE.HOLE_CHUNKS_MAX * 2;
    const per = Math.max(8, Math.round(target / chunks / ASCII_DAMAGE.HOLE_YIELD));
    let removed = [];
    const center = this._randomAlive();
    const spread = ASCII_DAMAGE.CHUNK_SPREAD * Math.max(art.cols, art.rows);
    for (let i = 0; i < chunks; i++) {
      const at = i === 0 ? center : this._nearAlive(center, spread);
      if (at < 0) break;
      removed = removed.concat(this._carve(at, per));
    }
    this._spawnDebris(removed);
    this._spawnSplatter(removed, ASCII_DAMAGE.MAX_DESTROYED, options);
    asciiSchedule();
  }

  _fitCss(box, dpr) {
    let cssW = this.baked.width / dpr;
    let cssH = this.baked.height / dpr;
    const k = Math.min(box.width / cssW, box.height / cssH);
    if (k < 1 || ASCII_FIT_UPSCALE) {
      cssW *= k;
      cssH *= k;
    }
    this.canvas.style.width = `${Math.round(cssW)}px`;
    this.canvas.style.height = `${Math.round(cssH)}px`;
  }

  onResize() {
    if (!this.art || !this.ready) return;
    const box = this._stageBox();
    if (box.width < 2 || box.height < 2) return;
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const cellH = Math.max(MIN_CELL_H,
      Math.min(Math.floor(box.height * dpr / this.art.rows), Math.floor(box.width * dpr / (this.art.cols * GLYPH_ASPECT))));
    if (cellH === this.cellH) {
      // Слот изменился, но сетка та же — правим только css-размер
      this._fitCss(box, dpr);
      return;
    }
    this.build(false);
  }
}

/* ---------- спрайт монстра на экране охоты ---------- */
export const monsterStage = new AsciiView(document.getElementById('slider-monster-ascii'));
