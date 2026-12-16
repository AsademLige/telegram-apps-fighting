// Моделька монстра: своя сетка assets/<monster_id>.json, а если её нет —
// случайная из папки assets/defaults/. Браузер не листает папки, поэтому пул
// угадывается по имени (d1.json, d2.json, ...) дешёвыми HEAD-запросами;
// assets/defaults/manifest.json — запасной вариант для произвольных имён.
export const ASCII_MONSTER_DIR = 'assets/';

export const ASCII_DEFAULTS_DIR = 'assets/defaults/';

export const ASCII_DEFAULTS_MANIFEST = 'assets/defaults/manifest.json';

export const ASCII_DEFAULTS_PATTERN = 'd{N}.json';  // шаблон имён для автопоиска

export const ASCII_DEFAULTS_SCAN_MAX = 24;          // дальше не ищем

export const ASCII_DEFAULTS_SCAN_STOP = 2;          // сколько промахов подряд закрывают поиск

export const ASCII_DEFAULTS_STICKY = true;          // один monster_id = одна моделька на сессию

export const ASCII_PRELOAD_COUNT = 1;               // сколько модельок грузить на старте, остальные по требованию

export const ASCII_FONT_STACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

export const ASCII_REVEAL_MS = 2600;

export const ASCII_FRONTIER = 0.055;

export const ASCII_SCRAMBLE_TAIL = 0.105;

export const ASCII_SCRAMBLE_COLOR = '#e08a2e';

export const ASCII_MONO_COLOR = '#e6d6b8';

// [satK, valK] для оттенка светлой и тёмной капли относительно цвета крови из json
export const ASCII_BLOOD_LIGHT = [0.7, 1.6];

export const ASCII_BLOOD_DARK = [1.05, 0.55];

// [satK, valK] усиления базового цвета крови до вывода светлой/тёмной капли; [1, 1] = без усиления
export const ASCII_BLOOD_BOOST = [1.1, 1.45];

export const GLYPH_ASPECT = 0.6;

export const MIN_CELL_H = 2;

// false = бейк только ужимается под слот; true = ещё и растягивается, когда
// ячейка упёрлась в MIN_CELL_H и моделька вышла меньше слота
export const ASCII_FIT_UPSCALE = true;

// Потолок стороны сцены в css-пикселях; 0 — не ограничивать (слот сам задаёт размер)
export const ASCII_STAGE_MAX = 520;                 // в охоте область монстра большая — потолок на планшет

// true = сетка обрезается по пиксельным границам фигуры; false = брать grid целиком
// (вместе с пустыми полями из json), тогда спрайт стоит не по центру слота
export const ASCII_CROP_GRID = true;

export const ASCII_DEBRY_GRAVITY = 900;

// Контур вокруг спрайта: bake рисует два прохода — сначала все обводки,
// затем основные глифы поверх, поэтому контур виден только по силуэту.
export const ASCII_OUTLINE_ENABLED = true;

export const ASCII_OUTLINE_COLOR = '#060d09';

export const ASCII_OUTLINE_WIDTH = 0.15; // толщина обводки, доля cellH (min 1px)

// Каждый пункт — ручка настройки системы повреждений.
export const ASCII_DAMAGE = {
  ENABLED: true,
  STRONG_RATIO: 0.09,      // доля хп: ниже — только пятно крови, выше — выбитый кусок
  HP_CHUNK_STEP: 0.2,      // кусок срывается на каждом шаге потерянного hp; 0 — только по STRONG_RATIO
  HP_CHUNK_HOLE: 0.18,     // размер куска от шага hp, в долях урона (умножается на число пройденных шагов)
  HOLE_AREA: 0.4,          // сколько сетки сносится на единицу доли урона
  HOLE_YIELD: 0.55,        // доля намеченной площади, которую реально выбивает рваный край
  HOLE_TARGET_CELLS: 70,   // площадь одного куска
  HOLE_CHUNKS_MAX: 4,
  HOLE_JITTER: 0.55,       // рваность края дыры
  MAX_DESTROYED: 0.55,     // дальше модель только кровью мажется
  BLOOD_RING: 1.7,         // ширина окраски вокруг дыры (в радиусах)
  STAIN_CELLS_MIN: 4,
  STAIN_CELLS_MAX: 16,
  STAIN_ALPHA: [0.45, 0.95],
  STAIN_SPLASH: 0.7,         // разлёт точечных брызг от центра пятна (в долях радиуса раны)
  BLOOD_GLYPHS: ['*', '%', '#', '+', 'x', '~'], // символы крови; [] = старая закраска квадратами
  // Куски одного удара лепим вокруг точки попадания, иначе удар выглядит
  // как несколько отдельных ран в разных местах тела.
  CHUNK_SPREAD: 0.05,        // радиус разлёта кусков вокруг центра удара (доля большей стороны сетки)
  // Разрез — альтернативный тип повреждения: тонкая длинная полоса, сильная (с дырой) или только кровавая.
  SLASH_ENABLED: true,
  SLASH_CHANCE: 0.5,         // шанс, что удар станет разрезом вместо круглой дыры/пятна
  SLASH_WIDTH: 1.1,          // полуширина разреза (в клетках) — тонкий
  SLASH_MIN_LEN: 4,          // минимальная полудлина разреза (в клетках)
  SLASH_MAX_LEN_FRAC: 0.45,  // потолок полудлины как доля большей стороны модели
  SLASH_BLOOD_RING: 1.6,     // ширина окраски кровью вокруг разреза (в клетках)
  SLASH_CHUNKS: 1,           // полос на один удар: 1 = одна длинная рана вместо нескольких
  DEBRY_MAX: 14,
  DEBRY_LIFE_MS: 520,
  // Капающая кровь: капля-«сосулька» из нескольких символов сочится с нижнего
  // края раны и стекает вниз.
  DRIP_ENABLED: true,
  DRIP_HEADS: ['o', '*', '.', ','],  // голова капли — нижний, самый крупный символ
  DRIP_TAIL: [':', '|', "'", '.'],   // хвост капли — тонкие символы над головой
  DRIP_TAIL_LEN: 4,          // сколько символов в хвосте
  DRIP_TAIL_SCALE: 1.35,     // множитель размера символов хвоста к базовому шрифту
  DRIP_SCALE: 2.6,           // множитель размера шрифта головы к размеру клетки
  DRIP_TAIL_STEP: 0.8,       // вертикальный шаг хвоста в базовых шрифтах
  DRIP_TAIL_FADE: 0.6,       // затухание яркости хвоста кверху
  DRIP_WANDER: 0.7,          // разброс точки выхода капли вдоль нижнего края раны (в клетках)
  DRIP_EXIT_CAP: 24,         // сколько клеток вниз искать конец раны
  DRIP_INTERVAL_MS: 300,     // базовая пауза между каплями
  DRIP_MIN_INTERVAL_MS: 70,  // потолок частоты при множестве ран
  DRIP_WOUND_FACTOR: 0.8,    // насколько каждая рана ускоряет капание
  DRIP_GRAVITY: 240,         // капли падают медленнее кусков плоти
  DRIP_LIFE_MS: 1200,
  DRIP_MAX: 36,              // потолок одновременных капель
  WOUND_MAX: 300,            // сколько раненых клеток помнить как источники капель
  // Брызги крови: короткие ASCII-снаряды из раны в сторону удара.
  SPLAT_ENABLED: true,
  SPLAT_COUNT_MIN: 5,        // брызг на минимально сильный удар
  SPLAT_COUNT_STEP: 0.35,    // сколько брызг добавляет каждая доля силы удара
  SPLAT_COUNT_MAX: 22,       // потолок брызг за один удар
  SPLAT_DIR: 'radial',       // направление по умолчанию: radial | left | right | up | down
  SPLAT_SPREAD: 0.55,        // раствор вокруг направления (радиан; pi = во все стороны)
  SPLAT_SPEED: [180, 520],   // начальная скорость разлёта в пикселях за секунду
  SPLAT_GRAVITY: 480,        // брызги тяжелее капель и быстрее гаснут
  SPLAT_DRAG: 0.9,           // торможение за секунду
  SPLAT_LIFE_MS: 420,
  SPLAT_MAX: 90,            // потолок живых брызг: старые улетают первыми
  SPLAT_GLYPHS: [',', '.', '`', ';', "'"], // символы брызг — мелкие, как капли
  SPLAT_MARKS: true,         // на полотне остаются точки от попаданий
  SPLAT_MARK_ALPHA: [0.35, 0.8], // прозрачность таких меток
  SPLAT_MARK_MAX: 10         // сколько меток оставить после удара
};
