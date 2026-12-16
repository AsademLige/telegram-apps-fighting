import { BOSS_LABEL_RAID } from '../config.js';
import { gameOverOverlay, raidResultOverlay, victoryOverlay } from '../dom.js';
import { S, state } from '../state.js';
import { setPlayerInfo } from './hud.js';
import { typeDossierDescription } from './typewriter.js';
import { formatHHMM, formatNumber, pluralRu } from '../utils.js';

// Досье рейда: строка состояния общего босса и имя с его иконкой.
export function paintRaidDossier() {
  fillRaidStateRow();

  const nameEl = document.getElementById("dossier-name");
  if (!nameEl) return;
  // Имя берём из контекста попытки, если бой уже зарегистрирован: raidView описывает
  // общего босса, и monster_name в нём не меняется весь рейд.
  const name = (S.battle ? S.tg_data?.monster_name : S.raidView?.monster_name) || "босс";
  nameEl.textContent = `${S.raidView?.utf8_icon || "👹"} ${name}`;
}

// Рейд стоит не энергию, а часовой кулдаун, поэтому в шапке вместо ⚡ таймер.
export function raidCooldownLeft() {
  const seconds = Number(S.raidView?.cooldown_seconds);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
}

// Строка состояния общего босса внутри досье: рейд без неё — просто бой с монстром.
function fillRaidStateRow() {
  const row = document.getElementById("dossier-raid-row");
  const info = document.getElementById("dossier-raid-info");
  if (!row || !info) return;

  const run = S.raidView?.run;
  if (!run || !run.is_open) {
    row.hidden = true;
    info.innerHTML = "";
    return;
  }

  const players = run.participants ?? S.raidView?.participants ?? 0;
  info.innerHTML =
    `<b>${formatNumber(run.current_hp)} / ${formatNumber(run.max_hp)} HP</b> · ` +
    `${players} ${pluralRu(players, "игрок", "игрока", "игроков")} · ` +
    `до конца <b>${formatHHMM(run.seconds_left)}</b>`;
  row.hidden = false;
}

// Досье рейда — единственный предбоевой экран: попытка ещё не зарегистрирована,
// поэтому кнопка не начинает бой, а создаёт его через /raid/start.
export function showRaidDossier() {
  const run = S.raidView?.run;
  if (!run || !run.is_open) {
    showNoRaidScreen();
    return;
  }

  const cooldown = raidCooldownLeft();
  const bossEl = document.getElementById("dossier-boss");
  const bossLabelEl = document.getElementById("dossier-boss-label");
  if (bossLabelEl) bossLabelEl.textContent = BOSS_LABEL_RAID;
  if (bossEl) bossEl.classList.add("visible");
  paintRaidDossier();

  const btn = document.getElementById("start-battle-btn");
  if (btn) {
    btn.dataset.processing = "false";
    btn.disabled = cooldown > 0;
    btn.textContent = cooldown > 0 ? `Атака через ${formatHHMM(cooldown)}` : "В АТАКУ!";
  }
  S.dossierRegistersBattle = true;

  document.getElementById("game").classList.remove("hidden", "battle-awaiting");
  document.getElementById("game").classList.add("battle-ready");
  document.getElementById("no-battle").classList.remove("show");
  document.getElementById("battle-start").classList.add("show");
  document.getElementById("battle-loading-screen").classList.add("hidden");

  void typeDossierDescription(S.raidView?.monster_desc);
}

// Мёртвый или ещё не пришедший босс: в мини-апп идти не с чем, поэтому
// показываем штатный экран «нет битвы» с расписанием.
function showNoRaidScreen() {
  const title = document.getElementById("nobattle-title");
  const text = document.getElementById("nobattle-text");
  const attackBtn = document.getElementById("no-battle-reload-btn");

  if (title) title.textContent = "РЕЙДА НЕТ";
  if (text) text.innerHTML = "Босс приходит в <b>пн, ср, пт в 14:00</b><br>и живёт ровно сутки";
  if (attackBtn) attackBtn.hidden = true;

  document.getElementById("game").classList.add("hidden");
  document.getElementById("battle-start").classList.remove("show");
  document.getElementById("no-battle").classList.add("show");
  document.getElementById("battle-loading-screen").classList.add("hidden");
}

// Уникальный финал рейда: без «Победы» и «Поражения», только остаток общего
// здоровья босса и вклад игрока.
export function showRaidResult() {
  const pending = S.raidAttempt === null;
  const localDamage = Math.max(0, state.enemyStartHP - state.enemyHP);
  const attempt = S.raidAttempt || {
    credited: localDamage,
    remaining_hp: state.enemyHP,
    max_hp: state.enemyMaxHP,
    own_damage: Number(S.raidView?.own_damage ?? 0) + localDamage,
    killed: state.enemyHP <= 0,
  };
  const run = S.raidView?.run;

  const remaining = Number(attempt.remaining_hp ?? run?.current_hp ?? 0);
  const maxHp = Number(attempt.max_hp ?? run?.max_hp ?? 0);
  const killed = Boolean(attempt.killed || (run && run.is_killed));

  const title = document.getElementById("raid-result-title");
  const bar = document.getElementById("raid-result-bar");
  const hpRow = document.getElementById("raid-result-hp");
  const damageRow = document.getElementById("raid-result-damage");
  const statsRow = document.getElementById("raid-result-stats");
  const verdictRow = document.getElementById("raid-result-verdict");

  if (title) title.textContent = killed ? "БОСС ПОВЕРЖЕН" : "РЕЙД";

  const left = maxHp > 0 ? Math.max(0, Math.min(100, remaining / maxHp * 100)) : 0;
  if (bar) {
    bar.style.width = `${left}%`;
    bar.classList.toggle("dead", killed);
  }

  if (hpRow) {
    const icon = S.raidView?.utf8_icon || "👹";
    hpRow.textContent = `${icon} ${formatNumber(killed ? 0 : remaining)} / ${formatNumber(maxHp)} HP`;
  }

  const credited = Number(attempt.credited ?? 0);
  const overkill = Number(attempt.overkill ?? 0);
  if (damageRow) {
    damageRow.textContent = overkill > 0
      ? `+${formatNumber(credited)} в зачёт (${formatNumber(overkill)} сверх)`
      : `+${formatNumber(credited)}`;
  }

  if (statsRow) {
    const parts = [
      `твой урон за рейд: ${formatNumber(attempt.own_damage ?? S.raidView?.own_damage ?? 0)}`,
      `участников: ${attempt.participants ?? S.raidView?.participants ?? 0}`,
    ];
    // Закрытый рейд обратного отсчёта не имеет — там секунды всегда нулевые.
    const secondsLeft = attempt.closed
      ? Number(attempt.seconds_left ?? 0)
      : Number(attempt.seconds_left ?? run?.seconds_left ?? 0);
    if (!killed && secondsLeft > 0) parts.push(`до конца: ${formatHHMM(secondsLeft)}`);
    statsRow.textContent = parts.join(" · ");
  }

  if (verdictRow) {
    if (pending) {
      verdictRow.textContent = "Сохраняем результат. Урон и здоровье босса уточняются.";
    } else if (attempt.rejected) {
      verdictRow.textContent = "Урон не засчитан: сервер не принял бой.";
    } else if (attempt.closed) {
      verdictRow.textContent = killed
        ? "Босса добили без тебя — награда уйдёт всем, кто по нему попадал."
        : "Рейд закрыт до твоего удара — урон не засчитан.";
    } else if (killed) {
      const payout = attempt.payout;
      verdictRow.textContent = payout
        ? `Твоя доля: +${payout.money}💰${payout.item_title ? ` и ${payout.item_icon} ${payout.item_title}` : ""}.`
        : "Добыча с босса уже летит в чат.";
    } else if (attempt.healed) {
      verdictRow.textContent = `Босс залатался на ${formatNumber(attempt.healed)} HP — больше не сможет.`;
    } else {
      verdictRow.textContent = "Босс ещё стоит. Следующая атака — через час.";
    }
  }

  setPlayerInfo();
  gameOverOverlay.classList.remove("show");
  victoryOverlay.classList.remove("show");
  if (raidResultOverlay) raidResultOverlay.classList.add("show");
}
