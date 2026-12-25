import {
  AlertTriangle,
  Backpack,
  Swords,
  X,
} from 'lucide-react';
import battleSketchImg from '../assets/corebook/sketches/battle.webp';
import { DiceTray } from './DiceTray';
import {
  D6SuccessIcon,
  PokeballIcon,
} from './icons';
import type { PlayerArenaViewProps } from './playerArena/types';
import { usePlayerArenaController } from './playerArena/usePlayerArenaController';
import {
  TurnBannerTopSection,
  KoPivotAlertsSection,
  ReactionAndTurnAlertsSection,
} from './playerArena/TurnBannerAndAlerts';
import {
  BattlefieldFieldSection,
  BattlefieldDialogueBox,
} from './playerArena/BattlefieldHud';
import { FightMenuPanel } from './playerArena/FightMenuPanel';
import {
  BagMenuPanel,
  CaptureMenuPanel,
  TeamMenuPanel,
} from './playerArena/BagCaptureTeamPanels';
import {
  ActionsMenuPanel,
  AdvancedOptionsDisclosure,
} from './playerArena/ActionsMenuPanel';

export type {
  PlayerCombatantGroup,
  PlayerPendingPivot,
  PlayerVictoryBannerInfo,
  PlayerBattleSlotInfo,
  PlayerMultiTargetSummary,
  PlayerMultiKoConfirmedEntry,
  PlayerArenaViewProps,
  PlayerPendingEmergencyPivot,
} from './playerArena/types';

export function PlayerArenaView(
  p: PlayerArenaViewProps & {
    resolveHitError?: string | null;
    onDismissResolveHitError?: () => void;
  },
) {
  const ctx = usePlayerArenaController(p);
  const {
    panel,
    setBagFeedbackState,
    historyRef,
    isLiveNonMaster,
    isEnemyDetailsHiddenForRef,
    hideCombatBreakdownDetails,
    ownsPivotSource,
    ownsKoAttacker,
    togglePanel,
    menuBtn,
    attackerSlotLabel,
    defenderSlotLabel,
    playerMultiKoSlots,
  } = ctx;

  return (
    <div className="mx-auto max-w-4xl space-y-4 rounded-2xl p-1 sm:p-2">
      <h1 className="sr-only">Arena di Battaglia</h1>
      <img
        src={battleSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-right"
      />
      {p.isLive && p.roomCode && (
        <p className="text-center text-xs font-semibold text-[var(--pr-accent-emerald)]">
          Stanza Live{' '}
          <span className="font-mono-num font-bold">{p.roomCode}</span>: tutti
          vedono lo scontro in tempo reale.
        </p>
      )}

      {p.resolveHitError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 px-3.5 py-2.5 text-xs text-[var(--pr-text)] shadow-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
              aria-hidden="true"
            />
            <span>{p.resolveHitError}</span>
          </div>
          {p.onDismissResolveHitError && (
            <button
              type="button"
              onClick={p.onDismissResolveHitError}
              aria-label="Chiudi avviso errore risoluzione colpo"
              className="pr-target-min pr-focus-ring inline-flex shrink-0 items-center justify-center rounded-md p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <TurnBannerTopSection p={p} ctx={ctx} />

      <BattlefieldFieldSection p={p} ctx={ctx} />

      <KoPivotAlertsSection p={p} ctx={ctx} />

      <BattlefieldDialogueBox p={p} ctx={ctx} />

      <ReactionAndTurnAlertsSection p={p} ctx={ctx} />

      {/* Fascia bassa: menu azioni */}
      <section aria-label="Menu azioni" className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <button
            type="button"
            aria-expanded={panel === 'fight'}
            onClick={() => togglePanel('fight')}
            className={`col-span-2 sm:col-span-1 ${menuBtn(
              'fight',
              'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]',
            )}`}
          >
            <Swords
              className={`h-4 w-4 shrink-0 ${panel === 'fight' ? 'text-[var(--pr-on-crimson)]' : 'text-[var(--pr-accent-crimson-text)]'}`}
              aria-hidden="true"
            />
            LOTTA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'bag'}
            onClick={() => {
              setBagFeedbackState(null);
              togglePanel('bag');
            }}
            className={menuBtn(
              'bag',
              'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/20 text-[var(--pr-text)] ring-2 ring-[var(--pr-accent-gold)]/40',
            )}
          >
            <Backpack
              className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            BORSA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'capture'}
            onClick={() => togglePanel('capture')}
            className={menuBtn(
              'capture',
              'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]',
            )}
          >
            <PokeballIcon
              size={16}
              className={`shrink-0 ${panel === 'capture' ? 'text-[var(--pr-on-sky)]' : 'text-[var(--pr-accent-sky)]'}`}
            />
            CATTURA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'team'}
            onClick={() => togglePanel('team')}
            className={`${menuBtn(
              'team',
              'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]',
            )} ${
              (ownsPivotSource || ownsKoAttacker) &&
              playerMultiKoSlots.length === 0 &&
              panel !== 'team'
                ? 'ring-2 ring-[var(--pr-accent-emerald)]/75'
                : ''
            }`}
          >
            <PokeballIcon
              size={16}
              className={`shrink-0 ${panel === 'team' ? 'text-[var(--pr-on-emerald)]' : 'text-[var(--pr-accent-emerald)]'}`}
            />
            SQUADRA
            {ownsPivotSource && playerMultiKoSlots.length === 0 && (
              <span className="rounded bg-[var(--pr-accent-sky)] px-1 py-0.5 text-[9px] font-black text-[var(--pr-on-sky)]">
                PIVOT
              </span>
            )}
            {!ownsPivotSource &&
              ownsKoAttacker &&
              playerMultiKoSlots.length === 0 && (
                <span className="rounded bg-[var(--pr-accent-crimson)] px-1 py-0.5 text-[9px] font-black text-[var(--pr-on-crimson)]">
                  KO
                </span>
              )}
          </button>
          <button
            type="button"
            aria-expanded={panel === 'actions'}
            onClick={() => togglePanel('actions')}
            className={menuBtn(
              'actions',
              'border-[var(--pr-accent-teal)] bg-[var(--pr-accent-teal)] text-[var(--pr-on-teal)]',
            )}
          >
            <D6SuccessIcon
              size={16}
              className={`shrink-0 ${panel === 'actions' ? 'text-[var(--pr-on-teal)]' : 'text-[var(--pr-accent-teal)]'}`}
            />
            AZIONI
          </button>
        </div>

        <FightMenuPanel p={p} ctx={ctx} />

        <BagMenuPanel p={p} ctx={ctx} />

        <CaptureMenuPanel p={p} ctx={ctx} />

        <TeamMenuPanel p={p} ctx={ctx} />

        <ActionsMenuPanel p={p} ctx={ctx} />

        <AdvancedOptionsDisclosure p={p} ctx={ctx} />
      </section>

      {/* Cronologia & Dadi */}
      <dialog
        ref={historyRef}
        aria-label="Cronologia e Dadi"
        className="pr-dialog w-[min(92vw,40rem)] p-0"
        onClick={(e) => {
          if (e.target === historyRef.current) historyRef.current?.close();
        }}
      >
        <div className="pr-sheet-header">
          <h2 className="font-display text-lg font-bold">
            Cronologia &amp; Dadi
          </h2>
          <button
            type="button"
            onClick={() => historyRef.current?.close()}
            className="pr-btn-secondary min-h-9 px-3 py-1 text-xs"
          >
            Chiudi
          </button>
        </div>
        <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-4">
          {p.attackerInit && (
            <div className="space-y-1">
              <DiceTray
                dice={[p.attackerInit.die]}
                label={`Iniziativa — ${attackerSlotLabel}`}
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                Base {p.attackerInit.base} + 1d6 ({p.attackerInit.die}) ={' '}
                {p.attackerInit.total}
              </p>
            </div>
          )}
          {p.defenderInit &&
            !isEnemyDetailsHiddenForRef(p.defenderRefId, p.defender) && (
              <div className="space-y-1">
                <DiceTray
                  dice={[p.defenderInit.die]}
                  label={`Iniziativa — ${defenderSlotLabel}`}
                />
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Base {p.defenderInit.base} + 1d6 ({p.defenderInit.die}) ={' '}
                  {p.defenderInit.total}
                </p>
              </div>
            )}
          {p.accuracyResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.accuracyResult.diceRoll.dice}
                label="Precisione"
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.accuracyResult.summaryText}
              </p>
            </div>
          )}
          {p.reactionResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.reactionResult.diceRoll.dice}
                label={
                  p.reactionResult.reactionType === 'evasion'
                    ? 'Schivata'
                    : 'Contrasto'
                }
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.reactionResult.summaryText}
              </p>
            </div>
          )}
          {p.damageResult && (
            <div className="space-y-1">
              <DiceTray dice={p.damageResult.diceRoll.dice} label="Danno" />
              {!hideCombatBreakdownDetails && (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {p.damageResult.formulaSummaryText}
                </p>
              )}
            </div>
          )}
          {p.captureResult && (
            <div className="space-y-1">
              <DiceTray dice={p.captureResult.roll.dice} label="Cattura" />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.captureResult.summaryText}
              </p>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                Registro completo
              </h3>
              {!isLiveNonMaster && (
                <button
                  type="button"
                  onClick={p.onClearLog}
                  className="min-h-8 px-2 text-xs text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                >
                  Pulisci
                </button>
              )}
            </div>
            {p.arena.combatLog.length === 0 ? (
              <p className="text-xs text-[var(--pr-text-muted)]">
                Nessuna azione registrata.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {p.arena.combatLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="pr-panel-inset px-3 py-1.5 text-[var(--pr-text)]"
                  >
                    <span className="font-mono-num mr-2 font-bold text-[var(--pr-text-muted)]">
                      [R{entry.round}]
                    </span>
                    {entry.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
