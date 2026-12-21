/*
 * Общее изменяемое состояние мини-аппа.
 *
 * `state` — снапшот одного боя: сердца, комбо, фазы слайдера, журнал. Объект
 * создаётся один раз и меняется только по полям, поэтому переехал как есть.
 *
 * `S` — ссылки, которые перезаписываются целиком из разных слоёв. В едином
 * <script> это были let-переменные общей области видимости; в ES-модулях
 * импортированное имя нельзя перезаписать извне, так что носителем стал объект.
 */

export const state = {
  playerHearts: 3, enemyHP: 0, enemyMaxHP: 0, enemyStartHP: 0,
  isGameOver: false, isVictory: false,
  difficulty: 1, combo: 0, bestCombo: 0, crit_damage: 0,
  speedGain: 0,
  playerDamageTaken: 0,
  soundEnabled: true,
  prevCombo: 0,
  audio: null,
  _timeOffset: 0,
  _prevDirection: 0,
  slider: {
    zones: [], position: 0, active: false,
    roundStart: 0, roundStartUnix: 0, rafId: null,
    hiddenAtPerf: 0, hiddenAtUnix: 0, bonusMs: 0,
    holds: [], frozenMs: 0, nextRoundTimer: 0
  },
  log: [], logSent: 0, sessionStartedAt: 0,
  // Сколько событий журнала сервер подтвердил в ответ на /battle/log: по нему
  // решаем, нужен ли журнал в теле финального запроса.
  logServerTotal: 0,
  finished: false, finishingPromise: null, nextSeq: 1, roundIndex: 0,
  // Терминальное событие журнала пишется один раз: повторный вызов finish после
  // сетевого сбоя должен дослать тот же итог, а не второе «death».
  terminalLogged: false, terminalResult: null,
  // Спасательный keepalive-финиш шлётся один раз на попытку боя.
  rescueSent: false,
};

export const S = {
  // Бой с сервера: id, data, log, seed, slider_config.
  battle: null,
  // Сырой ответ /battle: игрок и противник, из которого рисуются шапка и досье.
  tg_data: {},
  apiReady: false,
  battleSeed: 0,
  // Незакрытый сброс журнала: держим промис, чтобы финиш боя мог его дождаться.
  logFlushInFlight: null,
  // Состояние общего босса: приходит с GET /raid и обновляется после каждой попытки.
  raidView: null,
  // Итог последней попытки — то, что рисует уникальный финальный экран рейда.
  raidAttempt: null,
  // Предбоевое досье само регистрирует бой (рейд): кнопка старта шлёт запрос, а не бьёт.
  dossierRegistersBattle: false,
  // Конфиг слайдера с сервера; в дебаге подменяется локальным.
  sliderConfig: null,
  // Текущий рисунок противника: растровая картинка либо холст ascii-слоя.
  sliderMonster: null,
};
