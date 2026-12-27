import {
  AlertTriangle,
  Backpack,
  Swords,
  X,
} from 'lucide-react';
import battleSketchImg from '../assets/corebook/sketches/battle.webp';
import { useI18n } from '../i18n';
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
  const { lang, t } = useI18n();
  const ctx = usePlayerArenaController(p);
  const {
    panel,
    setBagFeedbackState,
    historyRef,
    requestCloseHistory,
    handleHistoryCancel,
    handleHistoryClose,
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
      {lang === 'en' ? (
        <h1 className="sr-only">{t('playerArena.title')}</h1>
      ) : (
        <h1 className="sr-only">Arena di Battaglia</h1>
      )}
      <img
        src={battleSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-right"
      />
      {p.isLive && p.roomCode && (
        <p className="text-center text-xs font-semibold text-[var(--pr-accent-emerald)]">
          {t('playerArena.liveBannerPrefix')}{' '}
          <span className="font-mono-num font-bold">{p.roomCode}</span>
          {t('playerArena.liveBannerSuffix')}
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
              aria-label={t('playerArena.dismissResolveHitErrorAria')}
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
      <section aria-label={t('playerArena.actionMenuAria')} className="space-y-3">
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
            {t('playerArena.menu.fight')}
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
            {t('playerArena.menu.bag')}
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
            {t('playerArena.menu.capture')}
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
            {t('playerArena.menu.team')}
            {ownsPivotSource && playerMultiKoSlots.length === 0 && (
              <span className="rounded bg-[var(--pr-accent-sky)] px-1 py-0.5 text-[9px] font-black text-[var(--pr-on-sky)]">
                {t('playerArena.badge.pivot')}
              </span>
            )}
            {!ownsPivotSource &&
              ownsKoAttacker &&
              playerMultiKoSlots.length === 0 && (
                <span className="rounded bg-[var(--pr-accent-crimson)] px-1 py-0.5 text-[9px] font-black text-[var(--pr-on-crimson)]">
                  {t('playerArena.badge.ko')}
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
            {t('playerArena.menu.actions')}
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
        aria-label={t('playerArena.history.dialogAria')}
        className="pr-dialog w-[min(92vw,40rem)] p-0"
        onCancel={handleHistoryCancel}
        onClose={handleHistoryClose}
        onClick={(e) => {
          if (e.target === historyRef.current) requestCloseHistory();
        }}
      >
        <div className="pr-sheet-header">
          <h2 className="font-display text-lg font-bold">
            {t('playerArena.history.title')}
          </h2>
          <button
            type="button"
            onClick={requestCloseHistory}
            className="pr-btn-secondary min-h-9 px-3 py-1 text-xs"
          >
            {t('common.close')}
          </button>
        </div>
        <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-4">
          {p.attackerInit && (
            <div className="space-y-1">
              <DiceTray
                dice={[p.attackerInit.die]}
                label={t('playerArena.history.initiativeLabel', {
                  slot: attackerSlotLabel,
                })}
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {t('playerArena.history.initiativeFormula', {
                  base: p.attackerInit.base,
                  die: p.attackerInit.die,
                  total: p.attackerInit.total,
                })}
              </p>
            </div>
          )}
          {p.defenderInit &&
            !isEnemyDetailsHiddenForRef(p.defenderRefId, p.defender) && (
              <div className="space-y-1">
                <DiceTray
                  dice={[p.defenderInit.die]}
                  label={t('playerArena.history.initiativeLabel', {
                    slot: defenderSlotLabel,
                  })}
                />
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('playerArena.history.initiativeFormula', {
                    base: p.defenderInit.base,
                    die: p.defenderInit.die,
                    total: p.defenderInit.total,
                  })}
                </p>
              </div>
            )}
          {p.accuracyResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.accuracyResult.diceRoll.dice}
                label={t('playerArena.history.accuracy')}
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
                    ? t('playerArena.history.dodge')
                    : t('playerArena.history.clash')
                }
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.reactionResult.summaryText}
              </p>
            </div>
          )}
          {p.damageResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.damageResult.diceRoll.dice}
                label={t('playerArena.history.damage')}
              />
              {!hideCombatBreakdownDetails && (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {p.damageResult.formulaSummaryText}
                </p>
              )}
            </div>
          )}
          {p.captureResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.captureResult.roll.dice}
                label={t('playerArena.history.capture')}
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.captureResult.summaryText}
              </p>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                {t('playerArena.history.fullLogTitle')}
              </h3>
              {!isLiveNonMaster && (
                <button
                  type="button"
                  onClick={p.onClearLog}
                  className="min-h-8 px-2 text-xs text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                >
                  {t('playerArena.history.clear')}
                </button>
              )}
            </div>
            {p.arena.combatLog.length === 0 ? (
              <p className="text-xs text-[var(--pr-text-muted)]">
                {t('playerArena.history.empty')}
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
