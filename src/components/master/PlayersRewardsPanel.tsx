import { memo } from 'react';
import { RANK_CONFIGS } from '../../engine';
import { DEFAULT_ROOM_PLAYER_MONEY } from '../../services/roomHelpers';
import { useRoomStore } from '../../store/useRoomStore';
import { SpeciesPicker } from '../SpeciesPicker';
import { ContestRibbonIcon, GymBadgeIcon, RankIcon } from '../icons';
import { Coins, Egg, Gift } from 'lucide-react';
import {
  useMasterParticipantDerivations,
  type MasterTabCtx,
} from './useMasterTabController';

export type PlayersRewardsPanelProps = Pick<
  MasterTabCtx,
  | 'badgeNameInput'
  | 'data'
  | 'effectiveAwardTargetId'
  | 'effectiveRewardTargetIds'
  | 'eggDaysInput'
  | 'eggLabelInput'
  | 'eggPanelOpen'
  | 'eggSpeciesId'
  | 'groupMoneyDraft'
  | 'groupTpDelta'
  | 'handleAwardBadge'
  | 'handleAwardEgg'
  | 'handleAwardRibbon'
  | 'handleExecuteGroupReward'
  | 'isActionBusy'
  | 'isLive'
  | 'localRankEval'
  | 'localTrainer'
  | 'parsedGroupMoneyDelta'
  | 'rewardItemId'
  | 'rewardItemQty'
  | 'ribbonNameInput'
  | 'roomParticipants'
  | 'setAwardTargetId'
  | 'setBadgeNameInput'
  | 'setEggDaysInput'
  | 'setEggLabelInput'
  | 'setEggPanelOpen'
  | 'setEggSpeciesId'
  | 'setGroupMoneyDraft'
  | 'setGroupTpDelta'
  | 'setRewardItemId'
  | 'setRewardItemQty'
  | 'setRibbonNameInput'
  | 'setSelectedRewardPlayerIds'
  | 'team'
  | 'toggleRewardTarget'
> & {
  selectedRewardPlayerIds?: MasterTabCtx['selectedRewardPlayerIds'];
  awardTargetId?: MasterTabCtx['awardTargetId'];
};

export const PlayersRewardsPanel = memo(function PlayersRewardsPanel({
  awardTargetId = 'all',
  badgeNameInput,
  data,
  effectiveAwardTargetId: propEffectiveAwardTargetId,
  effectiveRewardTargetIds: propEffectiveRewardTargetIds,
  eggDaysInput,
  eggLabelInput,
  eggPanelOpen,
  eggSpeciesId,
  groupMoneyDraft,
  groupTpDelta,
  handleAwardBadge,
  handleAwardEgg,
  handleAwardRibbon,
  handleExecuteGroupReward,
  isActionBusy,
  isLive,
  localRankEval,
  localTrainer,
  parsedGroupMoneyDelta,
  rewardItemId,
  rewardItemQty,
  ribbonNameInput,
  roomParticipants: propRoomParticipants,
  selectedRewardPlayerIds = null,
  setAwardTargetId,
  setBadgeNameInput,
  setEggDaysInput,
  setEggLabelInput,
  setEggPanelOpen,
  setEggSpeciesId,
  setGroupMoneyDraft,
  setGroupTpDelta,
  setRewardItemId,
  setRewardItemQty,
  setRibbonNameInput,
  setSelectedRewardPlayerIds,
  team,
  toggleRewardTarget,
}: PlayersRewardsPanelProps) {
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const liveDerived = useMasterParticipantDerivations({
    roomPlayers: isLive ? roomPlayers : undefined,
    isLive,
    team,
    selectedRewardPlayerIds,
    tickSelectedPlayerIds: null,
    reqTargetIds: [],
    awardTargetId,
  });
  const hasLivePlayers = Boolean(isLive && roomPlayers);
  const roomParticipants = hasLivePlayers
    ? liveDerived.roomParticipants
    : propRoomParticipants;
  const effectiveRewardTargetIds = hasLivePlayers
    ? liveDerived.effectiveRewardTargetIds
    : propEffectiveRewardTargetIds;
  const effectiveAwardTargetId = hasLivePlayers
    ? liveDerived.effectiveAwardTargetId
    : propEffectiveAwardTargetId;
  return (
    <>
      {/* Blocco 2 (alpha-1.1.S): Ricompense / Spese di Gruppo (Live & Locale) */}
      <section
        aria-label="Ricompense e Spese di Gruppo"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <Gift
                className="h-4 w-4 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>Ricompense / Spese di Gruppo</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Assegna o scala Pokédollari (₽), +PA alla squadra attiva e quantità
              N di oggetti in un clic{isLive ? ' ai giocatori selezionati' : ' in sessione locale'}.
            </p>
          </div>
          {!isLive && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)]">
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {localTrainer.name}: ₽
                  {localTrainer.money.toLocaleString('it-IT')} • {team.length}{' '}
                  Pokémon
                </span>
              </span>
              <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-text)]">
                <span className="inline-flex items-center gap-1">
                  <GymBadgeIcon
                    size={12}
                    className="text-[var(--pr-accent-gold)]"
                  />
                  <span>{localRankEval.badgeCount}</span>
                </span>
                <span className="text-[var(--pr-text-subtle)]">•</span>
                <span className="inline-flex items-center gap-1">
                  <ContestRibbonIcon
                    size={12}
                    className="text-[var(--pr-accent-violet)]"
                  />
                  <span>{localRankEval.ribbonCount}</span>
                </span>
                <span className="text-[var(--pr-text-subtle)]">•</span>
                <span className="inline-flex items-center gap-1">
                  <Egg
                    className="h-3 w-3 text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                  <span>{(localTrainer.eggs ?? []).length}</span>
                </span>
              </span>
              {localRankEval.canPromote && localRankEval.nextRank && (
                <span
                  title={localRankEval.reasonIt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/65 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-gold-text)]"
                >
                  <RankIcon rank={localRankEval.nextRank} size={13} />
                  <span>
                    Promozione pronta →{' '}
                    {RANK_CONFIGS[localRankEval.nextRank]?.nameIt ??
                      localRankEval.nextRank}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>

        {isLive && roomParticipants.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--pr-text-muted)]">
                Destinatari ({effectiveRewardTargetIds.length}/
                {roomParticipants.length}):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRewardPlayerIds(
                      roomParticipants
                        .filter((p) => p.role === 'player')
                        .map((p) => p.playerId),
                    )
                  }
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Solo Giocatori
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRewardPlayerIds(
                      roomParticipants.map((p) => p.playerId),
                    )
                  }
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Tutta la Stanza
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRewardPlayerIds([])}
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Nessuno
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roomParticipants.map((p) => {
                const checked = effectiveRewardTargetIds.includes(p.playerId);
                const pMoney = p.money ?? DEFAULT_ROOM_PLAYER_MONEY;
                return (
                  <button
                    key={p.playerId}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleRewardTarget(p.playerId)}
                    className={`pr-target-min inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      checked
                        ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    <span>{checked ? '✓' : '○'}</span>
                    <span>{p.trainerName}</span>
                    <span className="font-mono-num text-[11px] opacity-80">
                      (₽{pMoney.toLocaleString('it-IT')})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Pokédollari (+ premio / - spesa) */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-[var(--pr-text)]">
              <span>Pokédollari (+Premio / −Spesa)</span>
              <div className="flex gap-1">
                {[1000, 500, -200, -500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGroupMoneyDraft(String(preset))}
                    className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    {preset > 0 ? `+${preset}` : preset}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                step={50}
                value={groupMoneyDraft}
                onChange={(e) => setGroupMoneyDraft(e.target.value)}
                onBlur={() => setGroupMoneyDraft(String(parsedGroupMoneyDelta))}
                aria-label="Importo Pokédollari premio o spesa"
                className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
              />
              <button
                type="button"
                disabled={
                  parsedGroupMoneyDelta === 0 || isActionBusy('group-reward')
                }
                onClick={() =>
                  void handleExecuteGroupReward({
                    moneyDelta: parsedGroupMoneyDelta,
                  })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                  parsedGroupMoneyDelta < 0
                    ? 'bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25'
                    : 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] hover:opacity-90'
                }`}
              >
                {parsedGroupMoneyDelta < 0 ? 'Addebita ₽' : 'Assegna ₽'}
              </button>
            </div>
          </div>

          {/* +PA Squadra Attiva */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-[var(--pr-text)]">
              <span>Punti Allenamento (+PA Squadra)</span>
              <div className="flex gap-1">
                {[1, 2, 3].map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setGroupTpDelta(tp)}
                    className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    +{tp} PA
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={1}
                max={30}
                value={groupTpDelta}
                onChange={(e) =>
                  setGroupTpDelta(
                    Math.max(1, Math.min(30, Math.trunc(Number(e.target.value) || 1))),
                  )
                }
                aria-label="Punti Allenamento da assegnare alla squadra"
                className="font-mono-num w-20 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
              />
              <button
                type="button"
                disabled={isActionBusy('group-reward')}
                onClick={() =>
                  void handleExecuteGroupReward({ tpDelta: groupTpDelta })
                }
                className="flex-1 rounded-lg bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
              >
                +{groupTpDelta} PA Squadra
              </button>
              <button
                type="button"
                disabled={isActionBusy('group-reward')}
                title="Assegna sia i Pokédollari che i PA impostati in un solo clic"
                onClick={() =>
                  void handleExecuteGroupReward({
                    moneyDelta: parsedGroupMoneyDelta,
                    tpDelta: groupTpDelta,
                  })
                }
                className="rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
              >
                ₽ + PA
              </button>
            </div>
          </div>

          {/* Quantità N Oggetto */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <label
              htmlFor="master-reward-item"
              className="block font-semibold text-[var(--pr-text)]"
            >
              Oggetto dallo Zaino / Catalogo (N×)
            </label>
            <div className="flex gap-1.5">
              <select
                id="master-reward-item"
                value={rewardItemId}
                onChange={(e) => setRewardItemId(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
              >
                {data.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.nameIt}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={99}
                value={rewardItemQty}
                onChange={(e) =>
                  setRewardItemQty(
                    Math.max(1, Math.min(99, Math.trunc(Number(e.target.value) || 1))),
                  )
                }
                aria-label="Quantità oggetto da assegnare"
                className="font-mono-num w-14 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
              />
              <button
                type="button"
                disabled={isActionBusy('group-reward')}
                onClick={() =>
                  void handleExecuteGroupReward({
                    itemId: rewardItemId,
                    itemQty: rewardItemQty,
                  })
                }
                className="rounded-lg bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-40"
              >
                +{rewardItemQty}×
              </button>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (B): Consegna 1-clic Medaglie, Fiocchi & Uova */}
        <div className="pr-panel-inset space-y-3 border-[var(--pr-accent-gold)]/35 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
              <GymBadgeIcon
                size={15}
                className="text-[var(--pr-accent-gold)]"
              />
              <ContestRibbonIcon
                size={15}
                className="text-[var(--pr-accent-violet)]"
              />
              <span>Medaglie, Fiocchi &amp; Uova (1-clic)</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isLive ? (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span>Destinatario:</span>
                  <select
                    aria-label="Destinatario Medaglie, Fiocchi e Uova"
                    value={effectiveAwardTargetId}
                    onChange={(e) => setAwardTargetId(e.target.value)}
                    className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                  >
                    <option value="all">Tutti i giocatori</option>
                    {roomParticipants.map((p) => (
                      <option key={`award-tgt-${p.playerId}`} value={p.playerId}>
                        {p.trainerName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="text-[11px] text-[var(--pr-text-muted)]">
                  Destinatario: <strong className="text-[var(--pr-text)]">{localTrainer.name}</strong>
                </span>
              )}
              <button
                type="button"
                aria-expanded={eggPanelOpen}
                onClick={() => setEggPanelOpen((v) => !v)}
                className={`pr-target-min inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  eggPanelOpen
                    ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                <Egg className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{eggPanelOpen ? 'Chiudi Uovo' : '🥚 Consegna Uovo'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {/* Medaglia di Palestra */}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={badgeNameInput}
                onChange={(e) => setBadgeNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAwardBadge();
                  }
                }}
                placeholder="Medaglia Palestra (es. Medaglia Sasso)"
                aria-label="Nome Medaglia di Palestra"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('award-badge')}
                onClick={() => void handleAwardBadge()}
                className="shrink-0 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
              >
                + Consegna Medaglia
              </button>
            </div>

            {/* Fiocco Gara */}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={ribbonNameInput}
                onChange={(e) => setRibbonNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAwardRibbon();
                  }
                }}
                placeholder="Fiocco Gara (es. Fiocco Bellezza)"
                aria-label="Nome Fiocco Gara"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('award-ribbon')}
                onClick={() => void handleAwardRibbon()}
                className="shrink-0 rounded-lg bg-[var(--pr-chip-crimson-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-50"
              >
                + Consegna Fiocco
              </button>
            </div>
          </div>

          {/* Uovo Pokémon (opzionale, collassabile) */}
          {eggPanelOpen && (
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-accent-emerald)]/30 bg-[var(--pr-surface)] p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  type="text"
                  value={eggLabelInput}
                  onChange={(e) => setEggLabelInput(e.target.value)}
                  placeholder="Etichetta Uovo (es. Uovo Misterioso)"
                  aria-label="Etichetta Uovo Pokémon"
                  className="min-w-0 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span>Giorni schiusa:</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={eggDaysInput}
                    onChange={(e) =>
                      setEggDaysInput(
                        Math.max(1, Math.min(99, Math.trunc(Number(e.target.value) || 5))),
                      )
                    }
                    aria-label="Giorni alla schiusa dell'Uovo"
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                  />
                </label>
                <button
                  type="button"
                  disabled={isActionBusy('award-egg')}
                  onClick={() => void handleAwardEgg()}
                  className="rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:opacity-50"
                >
                  + Consegna Uovo
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pr-text-muted)]">
                  <span>
                    Specie opzionale:{' '}
                    <strong className="text-[var(--pr-text)]">
                      {eggSpeciesId
                        ? (data.speciesMap[eggSpeciesId]?.name ?? eggSpeciesId)
                        : 'Specie segreta (nessuna selezionata)'}
                    </strong>
                  </span>
                  {eggSpeciesId && (
                    <button
                      type="button"
                      onClick={() => setEggSpeciesId('')}
                      className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Imposta specie segreta
                    </button>
                  )}
                </div>
                <SpeciesPicker
                  pokedex={data.pokedex}
                  typeChart={data.typeChart}
                  selectedSpeciesId={eggSpeciesId}
                  onSelect={(sp) => setEggSpeciesId(sp.id)}
                  idPrefix="master-egg-species"
                  label="Specie Uovo (opzionale — lascia vuoto per specie segreta)"
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
});
