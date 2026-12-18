import { ASCII_DEFAULTS_DIR, ASCII_DEFAULTS_MANIFEST, ASCII_DEFAULTS_PATTERN, ASCII_DEFAULTS_SCAN_MAX, ASCII_DEFAULTS_SCAN_STOP, ASCII_DEFAULTS_STICKY, ASCII_MONSTER_DIR, ASCII_PRELOAD_COUNT } from './config.js';
import { AsciiArt } from './engine.js';

const asciiCache = new Map();

const ASCII_LOAD_TIMEOUT_MS = 6000;
const ASCII_LOAD_TIMEOUT_ENABLED = true;

function fetchWithDeadline(url, options) {
  if (!ASCII_LOAD_TIMEOUT_ENABLED || ASCII_LOAD_TIMEOUT_MS <= 0) return fetch(url, options);
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ASCII_LOAD_TIMEOUT_MS);
    const settle = fn => value => { clearTimeout(timer); fn(value); };
    fetch(url, { ...options, signal: controller.signal }).then(settle(resolve), settle(reject));
  });
}

export function loadAsciiArt(url) {
  let pending = asciiCache.get(url);
  if (!pending) {
    pending = fetchWithDeadline(url)
      .then(r => {
        if (!r.ok) throw new Error(`ascii ${r.status}`);
        return r.json();
      })
      .then(json => new AsciiArt(json))
      .catch(error => {
        asciiCache.delete(url);
        throw error;
      });
    asciiCache.set(url, pending);
  }
  return pending;
}

const asciiNoOwnArt = new Set();

const asciiPicked = new Map();

let asciiPoolPromise = null;

function asciiPoolFrom(raw) {
  const files = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.files) ? raw.files : null);
  if (!files) return [];
  return files
    .filter(f => typeof f === 'string' && /\.json$/i.test(f))
    .map(f => f.indexOf('/') >= 0 ? f : ASCII_DEFAULTS_DIR + f);
}

export function asciiHas(url) {
  return fetchWithDeadline(url, { method: 'HEAD' })
    .then(r => (r.ok ? true : (r.status === 405 || r.status === 501 ? Promise.reject(new Error('no HEAD')) : false)));
}

// manifest.json не нужен: имена угадываются по шаблону, первые же промахи останавливают поиск
function asciiScanPool() {
  return new Promise((resolve, reject) => {
    const found = [];
    let misses = 0;
    const next = n => {
      if (n > ASCII_DEFAULTS_SCAN_MAX || misses >= ASCII_DEFAULTS_SCAN_STOP) return resolve(found);
      const url = ASCII_DEFAULTS_DIR + ASCII_DEFAULTS_PATTERN.replace('{N}', n);
      asciiHas(url).then(ok => {
        if (ok) found.push(url); else misses++;
        next(n + 1);
      }, reject);
    };
    next(1);
  });
}

export function loadAsciiPool() {
  if (!asciiPoolPromise) asciiPoolPromise = resolveAsciiPool();
  return asciiPoolPromise;
}

async function resolveAsciiPool() {
  try {
    const scanned = await asciiScanPool();
    if (scanned.length) return scanned;
  } catch (error) {
    // сервер не отдаёт HEAD — остаётся только манифест
  }
  try {
    const r = await fetchWithDeadline(ASCII_DEFAULTS_MANIFEST);
    return r.ok ? asciiPoolFrom(await r.json()) : [];
  } catch (error) {
    return [];
  }
}

// Своя моделька по id; нет (404 или битый json) — случайная из пула defaults.
export async function asciiArtUrl(unit) {
  const id = unit ? unit.monster_id : null;
  const key = (id === null || id === undefined) ? '' : String(id);

  if (key && !asciiNoOwnArt.has(key)) {
    const own = `${ASCII_MONSTER_DIR}${encodeURIComponent(key)}.json`;
    try {
      await loadAsciiArt(own);
      return own;
    } catch (error) {
      asciiNoOwnArt.add(key);
    }
  }

  const pool = await loadAsciiPool();
  if (!pool.length) return null;
  if (ASCII_DEFAULTS_STICKY && key && asciiPicked.has(key)) return asciiPicked.get(key);
  const url = pool[Math.floor(Math.random() * pool.length)];
  if (ASCII_DEFAULTS_STICKY && key) asciiPicked.set(key, url);
  return url;
}

// На старте прогреваем только список и несколько первых модельок:
// остальные тянутся, когда монстр реально выйдет на арену.
export function warmAsciiArt() {
  return loadAsciiPool().then(pool => Promise.all(
    pool.slice(0, ASCII_PRELOAD_COUNT).map(url => loadAsciiArt(url).catch(() => null))
  ));
}
