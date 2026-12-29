import { memo } from 'react';
import type { ArenaReactionKind, AttributeOrTraitKey, MasterItemOrRestKind, MasterRequestSubject, MasterSwitchKind, SkillKey } from '../../types';
import { useRoomStore } from '../../store/useRoomStore';
import { D6SuccessIcon } from '../icons';
import { ALL_SKILL_LABELS, ARENA_REACTION_LABELS, ATTRIBUTE_OR_TRAIT_OPTIONS, ITEM_OR_REST_LABELS, POKEMON_SKILL_OPTIONS, SKILL_CHECK_PRESETS, SWITCH_POKEMON_LABELS, TRAINER_SKILL_OPTIONS } from './constants';
import { formatMasterRequestSummary } from './helpers';
import { CheckCircle2, X } from 'lucide-react';
import {
  useMasterParticipantDerivations,
  type MasterTabCtx,
} from './useMasterTabController';

export type ToolkitRequestsPanelProps = Pick<
  MasterTabCtx,
  | 'activeBattleStatus'
  | 'activeMasterRequest'
  | 'activeRequestTargetCount'
  | 'data'
  | 'defaultRewardTargets'
  | 'handleClearMasterRequest'
  | 'handleSendMasterRequest'
  | 'isActionBusy'
  | 'isLive'
  | 'parsedReqModifier'
  | 'reqAttr'
  | 'reqItemId'
  | 'reqModifierDraft'
  | 'reqOpposed'
  | 'reqOpposedLabel'
  | 'reqReason'
  | 'reqSkill'
  | 'reqSubject'
  | 'reqTargetMode'
  | 'resolveReqTargets'
  | 'roomParticipants'
  | 'setReqAttr'
  | 'setReqItemId'
  | 'setReqModifierDraft'
  | 'setReqOpposed'
  | 'setReqOpposedLabel'
  | 'setReqReason'
  | 'setReqSkill'
  | 'setReqSubject'
  | 'setReqTargetMode'
  | 'toggleReqTarget'
  | 'validReqTargetIds'
> & {
  reqTargetIds?: MasterTabCtx['reqTargetIds'];
};

export const ToolkitRequestsPanel = memo(function ToolkitRequestsPanel({
  activeBattleStatus,
  activeMasterRequest,
  activeRequestTargetCount: propActiveRequestTargetCount,
  data,
  defaultRewardTargets: propDefaultRewardTargets,
  handleClearMasterRequest,
  handleSendMasterRequest,
  isActionBusy,
  isLive,
  parsedReqModifier,
  reqAttr,
  reqItemId,
  reqModifierDraft,
  reqOpposed,
  reqOpposedLabel,
  reqReason,
  reqSkill,
  reqSubject,
  reqTargetIds = [],
  reqTargetMode,
  resolveReqTargets,
  roomParticipants: propRoomParticipants,
  setReqAttr,
  setReqItemId,
  setReqModifierDraft,
  setReqOpposed,
  setReqOpposedLabel,
  setReqReason,
  setReqSkill,
  setReqSubject,
  setReqTargetMode,
  toggleReqTarget,
  validReqTargetIds: propValidReqTargetIds,
}: ToolkitRequestsPanelProps) {
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const liveDerived = useMasterParticipantDerivations({
    roomPlayers: isLive ? roomPlayers : undefined,
    isLive,
    team: [],
    selectedRewardPlayerIds: null,
    tickSelectedPlayerIds: null,
    reqTargetIds,
    awardTargetId: 'all',
  });
  const hasLivePlayers = Boolean(isLive && roomPlayers);
  const roomParticipants = hasLivePlayers
    ? liveDerived.roomParticipants
    : propRoomParticipants;
  const defaultRewardTargets = hasLivePlayers
    ? liveDerived.defaultRewardTargets
    : propDefaultRewardTargets;
  const validReqTargetIds = hasLivePlayers
    ? liveDerived.validReqTargetIds
    : propValidReqTargetIds;
  const activeRequestTargetCount = hasLivePlayers
    ? activeMasterRequest
      ? activeMasterRequest.targetPlayerIds === 'all'
        ? defaultRewardTargets.length
        : activeMasterRequest.targetPlayerIds.length
      : 0
    : propActiveRequestTargetCount;
  const isArenaIdle = (activeBattleStatus ?? 'idle') === 'idle';

  return (
    <>
      {/* Blocco 2A (alpha-1.2.S): Richiedi Azione / Tiro (1-clic con preset rapidi) */}
      <section
        aria-label="Richiedi Azione o Tiro ai Giocatori"
        className="pr-card space-y-3 border-[var(--pr-accent-gold)]/40 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <D6SuccessIcon
                size={16}
                className="text-[var(--pr-accent-gold)]"
              />
              <span>Richiedi Azione / Tiro</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Invia in 1 clic una richiesta di tiro, reazione in Arena, cura o
              cambio Pokémon{isLive ? ' ai giocatori in stanza' : ' in locale'}.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
              Soggetto:
            </span>
            {(['pokemon', 'trainer'] as MasterRequestSubject[]).map((subj) => {
              const active = reqSubject === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setReqSubject(subj);
                    if (
                      reqSkill &&
                      subj === 'pokemon' &&
                      !POKEMON_SKILL_OPTIONS.includes(reqSkill)
                    ) {
                      setReqSkill('alert');
                    }
                  }}
                  className={`pr-btn-compact rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  {subj === 'pokemon' ? 'Pokémon' : 'Allenatore'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stato compatto richiesta attiva */}
        {activeMasterRequest && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3.5 py-2.5 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--pr-accent-emerald-text)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formatMasterRequestSummary(activeMasterRequest)}</span>
                <span className="font-mono-num rounded bg-[var(--pr-surface-inset)]/80 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                  {(activeMasterRequest.completedBy ?? []).length}/
                  {activeRequestTargetCount} completati
                </span>
              </div>
              {activeMasterRequest.reason && (
                <p className="truncate text-[11px] text-[var(--pr-accent-emerald-text)]">
                  Nota: {activeMasterRequest.reason}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={isActionBusy('master-req-clear')}
              onClick={() => void handleClearMasterRequest()}
              className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chiudi Richiesta</span>
            </button>
          </div>
        )}

        {/* Destinatari & Nota opzionale */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--pr-text-muted)]">Destinatari:</span>
              <button
                type="button"
                aria-pressed={reqTargetMode === 'all'}
                onClick={() => setReqTargetMode('all')}
                className={`pr-btn-compact rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  reqTargetMode === 'all'
                    ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                Tutti ({isLive ? defaultRewardTargets.length : 1})
              </button>
              {isLive &&
                roomParticipants.map((p) => {
                  const selected =
                    reqTargetMode === 'custom' &&
                    validReqTargetIds.includes(p.playerId);
                  return (
                    <button
                      key={`req-target-${p.playerId}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleReqTarget(p.playerId)}
                      className={`pr-target-min inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                      }`}
                    >
                      <span>{selected ? '✓' : '○'}</span>
                      <span>{p.trainerName}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <input
              type="text"
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder="Nota breve opzionale (es. Rumore tra i cespugli...)"
              aria-label="Nota breve opzionale per la richiesta Master"
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
          </div>
        </div>

        {/* 1. Tiro / Prova (skill_check) */}
        <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--pr-accent-gold)]">
              1. Tiro / Prova (1-clic Preset o Personalizzata)
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SKILL_CHECK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={isActionBusy('master-req-send')}
                onClick={() => {
                  const targets = resolveReqTargets();
                  if (!targets) return;
                  void handleSendMasterRequest({
                    kind: 'skill_check',
                    targetPlayerIds: targets,
                    subject: preset.subject,
                    reason: reqReason.trim() || preset.defaultReason,
                    attribute: preset.attribute,
                    ...(preset.skill ? { skill: preset.skill } : {}),
                    presetId: preset.id,
                    ...(parsedReqModifier !== 0
                      ? { modifier: parsedReqModifier }
                      : {}),
                    ...(reqOpposed
                      ? {
                          opposed: true,
                          ...(reqOpposedLabel.trim()
                            ? { opposedLabel: reqOpposedLabel.trim() }
                            : {}),
                        }
                      : {}),
                  });
                }}
                className="pr-btn-compact rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-2.5">
            <select
              aria-label="Attributo o Tratto per la prova"
              value={reqAttr}
              onChange={(e) =>
                setReqAttr(e.target.value as AttributeOrTraitKey)
              }
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
            >
              {ATTRIBUTE_OR_TRAIT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Abilità per la prova"
              value={reqSkill}
              onChange={(e) => setReqSkill(e.target.value as SkillKey | '')}
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
            >
              <option value="">— Solo Attributo/Tratto —</option>
              {(reqSubject === 'trainer'
                ? TRAINER_SKILL_OPTIONS
                : POKEMON_SKILL_OPTIONS
              ).map((sk) => (
                <option key={sk} value={sk}>
                  {ALL_SKILL_LABELS[sk]}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1 text-[11px] text-[var(--pr-text-muted)]">
              <span>Mod:</span>
              <input
                type="number"
                min={-6}
                max={6}
                value={reqModifierDraft}
                onChange={(e) => setReqModifierDraft(e.target.value)}
                onBlur={() => setReqModifierDraft(String(parsedReqModifier))}
                aria-describedby="toolkit-req-modifier-hint"
                className="font-mono-num w-14 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
              />
            </label>
            <span id="toolkit-req-modifier-hint" className="sr-only">
              Modificatore dadi prova
            </span>

            <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 text-[11px] text-[var(--pr-text)]">
              <input
                type="checkbox"
                checked={reqOpposed}
                onChange={(e) => setReqOpposed(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
              />
              <span>Contrapposta</span>
            </label>

            {reqOpposed && (
              <input
                type="text"
                value={reqOpposedLabel}
                onChange={(e) => setReqOpposedLabel(e.target.value)}
                placeholder="Contro (es. 3 succ. / Furtività)"
                aria-label="Etichetta prova contrapposta"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
            )}

            <button
              type="button"
              disabled={isActionBusy('master-req-send')}
              onClick={() => {
                const targets = resolveReqTargets();
                if (!targets) return;
                void handleSendMasterRequest({
                  kind: 'skill_check',
                  targetPlayerIds: targets,
                  subject: reqSubject,
                  reason: reqReason.trim(),
                  attribute: reqAttr,
                  ...(reqSkill ? { skill: reqSkill } : {}),
                  ...(parsedReqModifier !== 0
                    ? { modifier: parsedReqModifier }
                    : {}),
                  ...(reqOpposed
                    ? {
                        opposed: true,
                        ...(reqOpposedLabel.trim()
                          ? { opposedLabel: reqOpposedLabel.trim() }
                          : {}),
                      }
                    : {}),
                });
              }}
              className="rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
            >
              Invia Prova
            </button>
          </div>
        </div>

        {/* 2. Arena, 3. Oggetto/Cura/Riposo, 4. Cambio/Schieramento */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Reazione / Azione in Arena */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="font-bold text-[var(--pr-accent-crimson-text)]">
              2. Reazione / Azione in Arena
            </div>
            {isArenaIdle && (
              <p className="text-[11px] leading-snug text-[var(--pr-text-muted)]">
                Arena in attesa: il giocatore potrà confermare dalla schermata
                di attesa senza avviare la lotta.
              </p>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(ARENA_REACTION_LABELS) as ArenaReactionKind[]).map(
                (reaction) => (
                  <button
                    key={reaction}
                    type="button"
                    disabled={isActionBusy('master-req-send')}
                    onClick={() => {
                      const targets = resolveReqTargets();
                      if (!targets) return;
                      void handleSendMasterRequest({
                        kind: 'arena_reaction',
                        targetPlayerIds: targets,
                        subject: reqSubject,
                        reason: reqReason.trim(),
                        reaction,
                      });
                    }}
                    className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-50"
                  >
                    {ARENA_REACTION_LABELS[reaction]}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Uso Oggetto / Cura / Riposo */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--pr-accent-emerald)]">
                3. Oggetto / Cura / Riposo
              </span>
              <select
                aria-label="Oggetto suggerito opzionale"
                value={reqItemId}
                onChange={(e) => setReqItemId(e.target.value)}
                className="min-h-6 max-w-[140px] rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[11px] text-[var(--pr-text)]"
              >
                <option value="">Qualsiasi oggetto</option>
                {data.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.nameIt}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(ITEM_OR_REST_LABELS) as MasterItemOrRestKind[]).map(
                (action) => (
                  <button
                    key={action}
                    type="button"
                    disabled={isActionBusy('master-req-send')}
                    onClick={() => {
                      const targets = resolveReqTargets();
                      if (!targets) return;
                      void handleSendMasterRequest({
                        kind: 'item_or_rest',
                        targetPlayerIds: targets,
                        subject: reqSubject,
                        reason: reqReason.trim(),
                        action,
                        ...(action === 'item' && reqItemId
                          ? { itemId: reqItemId }
                          : {}),
                      });
                    }}
                    className="rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-1.5 text-[11px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
                  >
                    {ITEM_OR_REST_LABELS[action]}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Cambio / Schieramento Pokémon */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="font-bold text-[var(--pr-accent-sky)]">
              4. Cambio / Schieramento Pokémon
            </div>
            {isArenaIdle && (
              <p className="text-[11px] leading-snug text-[var(--pr-text-muted)]">
                Arena in attesa: il giocatore potrà scegliere un Pokémon dalla
                schermata di attesa senza avviare la lotta.
              </p>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(SWITCH_POKEMON_LABELS) as MasterSwitchKind[]).map(
                (action) => (
                  <button
                    key={action}
                    type="button"
                    disabled={isActionBusy('master-req-send')}
                    onClick={() => {
                      const targets = resolveReqTargets();
                      if (!targets) return;
                      void handleSendMasterRequest({
                        kind: 'switch_pokemon',
                        targetPlayerIds: targets,
                        subject: 'pokemon',
                        reason: reqReason.trim(),
                        action,
                      });
                    }}
                    className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-50"
                  >
                    {SWITCH_POKEMON_LABELS[action]}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
});
