import { apiRequest } from './api.js';
import { MODE } from './modes/registry.js';
import { S, state } from './state.js';
import { stopTelemetry, telemetryRecord } from './telemetry.js';
import { updateEnergyState } from './ui/hud.js';

// ==================== LOGGING ====================
export function gameLog(action, extra = {}, ts = Date.now()) {
  const entry = { seq: state.nextSeq++, ts, action, extra };
  state.log.push(entry);
  if (state.log.length - state.logSent >= 10 || action === "start") void flushLogs(false);
}

async function flushLogs(force = false) {
  if (S.logFlushInFlight || !S.apiReady || !S.battle) return;
  S.logFlushInFlight = true;
  const start = state.logSent;
  const batch = state.log.slice(start);
  try {
    await apiRequest("/battle/log", { method: "POST", body: JSON.stringify({ logs: batch }) });
    state.logSent = Math.max(state.logSent, start + batch.length);
  } catch (error) {
    console.warn("[battle-log] send failed", error);
  } finally {
    S.logFlushInFlight = false;
    if (force && state.logSent < state.log.length) void flushLogs(true);
  }
}

export async function finishBattle(result) {
  if (state.finishingPromise) return state.finishingPromise;
  if (state.finished || !S.apiReady || !S.battle) return false;
  state.finished = true;
  telemetryRecord("battle_end", null, { result });
  state.finishingPromise = (async () => {
    try {
      await stopTelemetry();
      gameLog(result === "death" ? "death" : "victory", { enemy_hp: state.enemyHP, max_hp: state.enemyMaxHP });
      await flushLogs(true);
      const payload = await apiRequest(MODE.api.finish, {
        method: "POST",
        body: JSON.stringify({ result, logs: state.log })
      });
      state.logSent = state.log.length;
      MODE.onFinishResult(payload);
      console.info("[battle] server validation:", payload.validation ?? payload.attempt);
      return Boolean(payload.reward_allowed || payload.validation?.valid);
    } catch (error) {
      console.error("[battle] finish failed", error);
      MODE.onFinishError(error);
      return false;
    } finally {
      state.finishingPromise = null;
      updateEnergyState();
    }
  })();
  updateEnergyState();
  return state.finishingPromise;
}
window.addEventListener("pagehide", () => { flushLogs(true); });
