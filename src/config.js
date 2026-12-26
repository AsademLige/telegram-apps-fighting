export const RAID_START_PREFIX = "raid_";

export const BOSS_LABEL_RAID = "[ALERT]";

export const BOSS_LABEL_HUNT = "[БОСС]";

export const SOUND_STORAGE_KEY = 'sound_enabled';

export const ZONE_SPARK_FX = {
  COUNT: 9,                 // искр от обычной зоны
  CRIT_COUNT: 14,           // искр от крит-зоны
  HEAL_COUNT: 14,           // искр от зоны лечения
  MAX: 60,                  // потолок живых искр в слое, чтобы залп не разрастался
  GLYPHS: ['*', '+', 'x', '~', ':', ';', '.', '`', "'"],
  HEAL_GLYPHS: ['♥', '+', '*', '♥', '♥'],
  COLORS: ['#fff3c4', '#ffd257', '#ffb000', '#e6761c', '#98c94e'],
  CRIT_COLORS: ['#fff8dc', '#ffdd6a', '#ffb000', '#ff6a00', '#ff3b1f'],
  HEAL_COLORS: ['#eaffea', '#9ef09a', '#37d16b', '#1f9e52', '#f3e7bd'],
  SIZE_PX: [11, 19],        // размер символа
  CRIT_SIZE_PX: [15, 25],
  SPEED_PX: [90, 260],      // начальная скорость разлёта, px/с
  LIFE_MS: [180, 300],      // время жизни искры
  GRAVITY: 480,             // дуга вниз, px/с²
  DRAG: 0.88,               // торможение за секунду
  VY_K: 0.85,               // вертикальная составляющая разлёта
  SEGMENTS: 5,              // отрезков дуги: больше — плавнее, дороже
  GLOW_PX: 0,               // свечение искры — самое дорогое на телефоне; 0 = без него
  SCALE_END: 0.45           // во сколько раз схлопывается символ к концу
};
