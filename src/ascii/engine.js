import { ASCII_BLOOD_BOOST, ASCII_BLOOD_DARK, ASCII_BLOOD_LIGHT, ASCII_CROP_GRID, ASCII_FONT_STACK, ASCII_MONO_COLOR, ASCII_OUTLINE_COLOR, ASCII_OUTLINE_ENABLED, ASCII_OUTLINE_WIDTH, ASCII_SCRAMBLE_COLOR, GLYPH_ASPECT } from './config.js';

function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
}

function rgbCss(v) {
  return `rgb(${v[0]},${v[1]},${v[2]})`;
}

function readColor(raw, fallback) {
  if (Array.isArray(raw) && raw.length >= 3) return [clamp255(raw[0]), clamp255(raw[1]), clamp255(raw[2])];
  if (typeof raw === 'string') {
    let v = raw.trim().replace(/^#/, '');
    if (v.length === 3) v = v.split('').map(c => c + c).join('');
    if (v.length >= 6) {
      const n = parseInt(v.slice(0, 6), 16);
      if (Number.isFinite(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
  }
  return readColor(fallback, [0, 0, 0]);
}

// Светлая и тёмная капля — тот же тон крови, только сдвиг по HSV, поэтому
// работает и красная (алая/запёкшаяся), и зелёная (лайм/мох).
function shadeRgb(rgb, satK, valK) {
  const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
  let h = 0;
  if (dl) {
    h = mx === r ? (g - b) / dl + (g < b ? 6 : 0) : (mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4);
    h /= 6;
  }
  const s = mx ? Math.min(1, (dl / mx) * satK) : 0;
  const v = Math.min(1, mx * valK);
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  return [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];
}

export function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

export class AsciiArt {
  constructor(json) {
    const grid = Array.isArray(json.grid) ? json.grid : [];
    if (!grid.length) throw new Error('ascii: grid пуст');

    const gridCols = Number.isFinite(json.cols) && json.cols > 0
      ? Math.floor(json.cols)
      : grid.reduce((m, line) => Math.max(m, line.length), 0);

    // Вокруг фигуры сетка обычно забита пробелами: если подгонять размер под слот
    // по ней целиком, спрайт ездит по блоку. Режем пустые поля — дальше всё
    // считается по обрезанной сетке, и канвас равен самому силуэту.
    const blank = ch => !ch || ch === ' ' || ch.charCodeAt(0) === 0xA0;
    let x0 = 0, x1 = gridCols - 1, y0 = 0, y1 = grid.length - 1;
    if (ASCII_CROP_GRID) {
      x0 = Infinity; x1 = -1; y0 = Infinity; y1 = -1;
      for (let y = 0; y < grid.length; y++) {
        const line = grid[y] || '';
        for (let x = 0; x < gridCols; x++) {
          if (blank(line.charAt(x))) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      if (x1 < x0) throw new Error('ascii: в grid нет символов');
    }

    const rows = y1 - y0 + 1;
    const cols = x1 - x0 + 1;
    const n = cols * rows;

    const colorsRaw = Array.isArray(json.colors) ? json.colors : null;
    const mono = readColor(json.mono_color, ASCII_MONO_COLOR);
    const blood = shadeRgb(readColor(json.blood, [138, 20, 18]), ASCII_BLOOD_BOOST[0], ASCII_BLOOD_BOOST[1]);

    const glyph = new Uint16Array(n);
    const color = new Uint32Array(n);
    const order = new Float32Array(n).fill(2);
    const chars = [' '];
    const ids = new Map();
    const body = [];

    for (let gy = y0; gy <= y1; gy++) {
      const line = grid[gy] || '';
      const colorRow = colorsRaw ? colorsRaw[gy] : null;
      const row = gy - y0;
      for (let gx = x0; gx <= x1; gx++) {
        const ch = gx < line.length ? line.charAt(gx) : ' ';
        if (blank(ch)) continue;

        const j = row * cols + (gx - x0);
        let id = ids.get(ch);
        if (id === undefined) {
          id = chars.length;
          chars.push(ch);
          ids.set(ch, id);
        }

        glyph[j] = id;
        const cell = colorRow ? colorRow[gx] : null;
        const rgb = cell ? readColor(cell, mono) : mono;
        color[j] = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];

        const hash = ((j * 2654435761) >>> 0) / 4294967296;
        order[j] = ((row + 0.5) / rows) * 0.86 + hash * 0.14;
        body.push(j);
      }
    }

    this.cols = cols;
    this.rows = rows;
    this.cellCount = n;
    this.glyph = glyph;
    this.color = color;
    this.order = order;
    this.chars = chars;
    this.body = body;
    this.byOrder = body.slice().sort((a, b) => order[a] - order[b]);
    this.bloodCss = rgbCss(blood);
    this.bloodLight = rgbCss(shadeRgb(blood, ASCII_BLOOD_LIGHT[0], ASCII_BLOOD_LIGHT[1]));
    this.bloodDark = rgbCss(shadeRgb(blood, ASCII_BLOOD_DARK[0], ASCII_BLOOD_DARK[1]));
    this.scrambleLo = Math.max(1, Math.floor(chars.length * 0.3));
    this.scrambleRange = Math.max(1, chars.length - this.scrambleLo - 1);
    this._bakes = new Map();
    this._atlases = new Map();
  }

  _font(cellW, cellH) {
    return Math.max(2, Math.min(cellH * 0.92, cellW / GLYPH_ASPECT));
  }

  bake(cellW, cellH) {
    const key = `${cellW}x${cellH}`;
    const cached = this._bakes.get(key);
    if (cached) return cached;

    const canvas = newCanvas(this.cols * cellW, this.rows * cellH);
    const g = canvas.getContext('2d');
    g.font = `${this._font(cellW, cellH)}px ${ASCII_FONT_STACK}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    const cssCache = new Map();
    const cx = cellW / 2;
    const cy = cellH / 2;

    if (ASCII_OUTLINE_ENABLED) {
      const w = Math.max(1, Math.round(cellH * ASCII_OUTLINE_WIDTH));
      g.fillStyle = ASCII_OUTLINE_COLOR;
      for (const j of this.body) {
        const ch = this.chars[this.glyph[j]];
        const x = (j % this.cols) * cellW + cx;
        const y = ((j / this.cols) | 0) * cellH + cy;
        g.fillText(ch, x - w, y);
        g.fillText(ch, x + w, y);
        g.fillText(ch, x, y - w);
        g.fillText(ch, x, y + w);
      }
    }

    for (const j of this.body) {
      let css = cssCache.get(this.color[j]);
      if (!css) {
        const v = this.color[j];
        css = `rgb(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255})`;
        cssCache.set(this.color[j], css);
      }
      g.fillStyle = css;
      g.fillText(this.chars[this.glyph[j]], (j % this.cols) * cellW + cx, ((j / this.cols) | 0) * cellH + cy);
    }

    this._bakes.set(key, canvas);
    return canvas;
  }

  scrambleAtlas(cellW, cellH) {
    const key = `${cellW}x${cellH}`;
    const cached = this._atlases.get(key);
    if (cached) return cached;

    const canvas = newCanvas(this.chars.length * cellW, cellH);
    const g = canvas.getContext('2d');
    g.font = `${this._font(cellW, cellH)}px ${ASCII_FONT_STACK}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ASCII_SCRAMBLE_COLOR;
    for (let i = 1; i < this.chars.length; i++) {
      g.fillText(this.chars[i], i * cellW + cellW / 2, cellH / 2);
    }

    this._atlases.set(key, canvas);
    return canvas;
  }
}
