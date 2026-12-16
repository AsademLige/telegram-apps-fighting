/*
 * Реестр режимов.
 *
 * Мини-игра одна (вход `hunt`), а бои разные: охота, рейд, будущая дуэль.
 * Режим выбирается префиксом стартового параметра Telegram, поэтому BotFather
 * не трогаем. Порядок в MODES и есть приоритет: первый совпавший режим выигрывает,
 * а охота с пустым префиксом стоит последней как ловушка по умолчанию.
 *
 * Контракт режима (см. hunt.js — базовое поведение, raid.js — отличие):
 *   id, startPrefix, api{state,start,finish,restart}, bossLabel — что зовём на сервере и как подписываем
 *   startBody()                            — тело запроса на регистрацию боя из стартового параметра
 *   energy() -> {blocked, text, warning, icon}
 *                                          — чем платим: blocked гасит кнопки, text/warning рисуют шапку
 *   enemyMaxHP(pool)                       — знаменатель полосы здоровья
 *   applyChrome(), refreshDossier()        — переодевание общих экранов под режим
 *   resetBattle()                          — что забыть из прошлой попытки
 *   showNoBattle(), enterBattle()          — предбоевой экран и вход в бой
 *   onState(payload), onStart(payload)     — что забрать из ответов сервера
 *   onStartError(error), onFinishResult(payload), onFinishError(error)
 *   showVictory(), showDefeat()            — экран результата
 */
import { startParamRaw } from '../context.js';
import { huntMode } from './hunt.js';
import { raidMode } from './raid.js';

export const MODES = [raidMode, huntMode];

export function resolveMode(raw) {
  const param = raw || "";
  return MODES.find(mode => param.startsWith(mode.startPrefix)) || huntMode;
}

// Стартовый параметр приходит один раз при открытии мини-аппа, поэтому режим
// выбираем на старте модуля и больше не пересматриваем. Общие слои берут MODE и
// вызывают его методы, а не ветвятся по флагу: круги в импортах (registry →
// slider/round → modes/hunt) при этом безопасны — ссылка разыменовывается внутри функций.
export const MODE = resolveMode(startParamRaw);
