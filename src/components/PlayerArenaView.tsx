import { useEffect, useRef, useState } from 'react';
import {
  Backpack,
  BellRing,
  CheckCircle2,
  Dices,
  Flame,
  Heart,
  History,
  Shield,
  Sparkles,
  Swords,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  POKEBALL_CONFIGS,
  RANK_CONFIGS,
  SCENE_ENVIRONMENT_LABELS_IT,
  STATUS_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  type AccuracyRollResult,
  type CaptureAttemptResult,
  type DamageRollResult,
  type InitiativeRollResult,
  type ReactionResult,
  type calculateDerivedStats,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import type {
  RoomLiveBattleState,
  RoomThrowRollResult,
} from '../services/roomHelpers';
import type {
  ArenaReactionKind,
  ArenaState,
  CombatLogEntry,
  MasterArenaReactionRequest,
  MasterSwitchKind,
  MasterSwitchPokemonRequest,
  MoveData,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  SceneClock,
  StatModifiers,
  StatusAilmentId,
  WeatherId,
} from '../types';
import { DiceTray } from './DiceTray';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';

type Derived = ReturnType<typeof calculateDerivedStats>;
type Side = 'attacker' | 'defender';
type Panel = 'fight' | 'capture' | 'team' | 'actions' | null;

export interface PlayerCombatantGroup {
  key: string;
  label: string;
  items: Array<{ refId: string; pokemon: PokemonInstance }>;
}

export interface PlayerArenaViewProps {
  data: GameData;
  isLive: boolean;
  roomCode: string | null;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  attackerDerived: Derived | null;
  defenderDerived: Derived | null;
  attackerRefId: string | null;
  defenderRefId: string | null;
  attackerIgnoredPain: number;
  defenderIgnoredPain: number;
  arena: ArenaState;
  groups: PlayerCombatantGroup[];
  activeWeather: WeatherId;
  sceneClock?: SceneClock;
  inCave?: boolean;
  isNight?: boolean;
  inWater?: boolean;
  hasCaptureEnvOverride?: boolean;
  selectedMove?: MoveData;
  activeMoveId: string;
  accuracyResult: AccuracyRollResult | null;
  reactionResult: ReactionResult | null;
  damageResult: DamageRollResult | null;
  damageApplied: boolean;
  effectsApplied: boolean;
  attackerInit: InitiativeRollResult | null;
  defenderInit: InitiativeRollResult | null;
  ballId: PokeBallId;
  throwResult: RoomThrowRollResult | null;
  captureResult: CaptureAttemptResult | null;
  addedCaughtMsg: string | null;
  holdBackHalf: boolean;
  shieldActive: boolean;
  extraDice: number;
  hasClashMove: boolean;
  hideEnemyDetails?: boolean;
  pendingMasterRequest?:
    | MasterArenaReactionRequest
    | MasterSwitchPokemonRequest
    | null;
  masterRequestFocusToken?: number;
  onCompleteMasterRequest?: (outcome: string) => void;
  onDismissMasterRequest?: () => void;
  onSelectMove: (moveId: string) => void;
  onUseMove: () => void;
  onReaction: (kind: 'evasion' | 'clash') => void;
  onApplyDamage: () => void;
  onApplyEffects: () => void;
  onEndRound: () => void;
  onSpendWill: () => void;
  onRollInitiative: (side: Side) => void;
  onSelectCombatant: (side: Side, refId: string) => void;
  onSwap: () => void;
  onSelectBall: (ball: PokeBallId) => void;
  onSetCaptureFlag?: (
    flag: 'inCave' | 'isNight' | 'inWater',
    value: boolean,
  ) => void;
  onResetCaptureFlags?: () => void;
  onRollThrow: () => void;
  onAttemptCapture: () => void;
  onAddCaught: () => void;
  onPatchBattle: (patch: Partial<RoomLiveBattleState>) => void;
  onWeather: (w: WeatherId) => void;
  onActionNumber: (side: Side, n: number) => void;
  onModifier: (side: Side, key: keyof StatModifiers, value: number) => void;
  onResetModifiers: (side: Side) => void;
  onClearLog: () => void;
}

const BALL_IDS = Object.keys(POKEBALL_CONFIGS) as PokeBallId[];

const STATUS_SHORT: Record<StatusAilmentId, string> = {
  burn1: 'BRU',
  burn2: 'BRU 2',
  burn3: 'BRU 3',
  paralysis: 'PAR',
  poison: 'VEL',
  badlyPoisoned: 'TOS',
  sleep: 'SON',
  confusion: 'CON',
  frozen: 'GEL',
};

const MODIFIER_KEYS: Array<{ key: keyof StatModifiers; label: string }> = [
  { key: 'strength', label: 'For' },
  { key: 'special', label: 'Spe' },
  { key: 'dexterity', label: 'Des' },
  { key: 'defense', label: 'Dif' },
  { key: 'spDefense', label: 'D.Sp' },
  { key: 'accuracy', label: 'Prec' },
];

const CATEGORY_LABEL: Record<string, string> = {
  Physical: 'Fisica',
  Special: 'Speciale',
  Support: 'Supporto',
};

function hpColor(ratio: number): string {
  if (ratio > 0.5) return 'bg-emerald-500';
  if (ratio >= 0.2) return 'bg-amber-400';
  return 'bg-red-500';
}

interface HudCardProps {
  label: string;
  pokemon: PokemonInstance | null;
  species?: PokemonSpecies;
  derived: Derived | null;
  ignoredPain: number;
  data: GameData;
  hideNumbers?: boolean;
}

function HudCard({
  label,
  pokemon,
  species,
  derived,
  ignoredPain,
  data,
  hideNumbers = false,
}: HudCardProps) {
  if (!pokemon || !species || !derived) {
    return (
      <div className="rounded-2xl border border-dashed border-[#303a4f] bg-[#10141c] p-4 text-sm text-slate-400">
        {label}: nessun Pokémon. Usa <strong>SQUADRA</strong> per sceglierne uno.
      </div>
    );
  }
  const ratio =
    derived.maxHp > 0
      ? Math.max(0, Math.min(1, pokemon.currentHp / derived.maxHp))
      : 0;
  const painActive = Math.max(0, derived.pain.penalty - ignoredPain) > 0;
  return (
    <div className="rounded-2xl border border-[#283142] bg-[#151922] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <RankBadge rank={pokemon.rank} />
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <PokemonSprite
          species={species}
          typeChart={data.typeChart}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-lg font-bold text-slate-100">
            {pokemon.nickname}
            {pokemon.isWild && (
              <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-amber-200">
                Selvatico
              </span>
            )}
          </h2>
          <div className="mt-1 flex flex-wrap gap-1">
            {species.types.map((t) => (
              <TypeBadge key={t} type={t} typeChart={data.typeChart} size="sm" />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-bold text-slate-300">PS</span>
          <span className="font-mono-num text-slate-100">
            {hideNumbers ? '???' : `${pokemon.currentHp}/${derived.maxHp}`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`PS di ${pokemon.nickname}`}
          aria-valuemin={0}
          aria-valuemax={derived.maxHp}
          aria-valuenow={pokemon.currentHp}
          className="mt-1 h-3 overflow-hidden rounded-full bg-[#0d1015] ring-1 ring-[#303a4f]"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${hpColor(ratio)}`}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {!hideNumbers && (
          <span
            className="flex items-center gap-1"
            aria-label={`Forza di Volontà ${pokemon.currentWill} su ${derived.maxWill}`}
          >
            <Heart className="h-3.5 w-3.5 text-pink-400" aria-hidden="true" />
            <span className="flex gap-0.5" aria-hidden="true">
              {Array.from({ length: derived.maxWill }, (_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${i < pokemon.currentWill ? 'bg-pink-400' : 'bg-[#303a4f]'}`}
                />
              ))}
            </span>
          </span>
        )}
        {pokemon.statuses.map((st) => (
          <span
            key={st.id}
            title={STATUS_LABELS_IT[st.id]}
            className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-200"
          >
            <Flame className="h-3 w-3" aria-hidden="true" />
            {STATUS_SHORT[st.id]}
          </span>
        ))}
        {painActive && (
          <span className="rounded-md border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 text-[11px] font-bold text-red-200">
            Dolore −{Math.max(0, derived.pain.penalty - ignoredPain)}
          </span>
        )}
      </div>
    </div>
  );
}

const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> = {
  dodge: 'Schivata',
  clash: 'Contrasto',
  reaction: 'Reazione',
  arena_action: 'Azione in Arena',
};

const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> = {
  switch: 'Cambia Pokémon',
  deploy: 'Schiera Pokémon',
};

export function PlayerArenaView(p: PlayerArenaViewProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [teamSide, setTeamSide] = useState<Side>('attacker');
  const historyRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const req = p.pendingMasterRequest;
    if (!req) return;
    if (req.kind === 'switch_pokemon') {
      setTeamSide('attacker');
      setPanel('team');
    } else if (req.kind === 'arena_reaction') {
      setPanel(req.reaction === 'arena_action' ? 'fight' : 'actions');
    }
  }, [p.pendingMasterRequest?.id, p.masterRequestFocusToken]);

  const togglePanel = (next: Exclude<Panel, null>) =>
    setPanel((cur) => (cur === next ? null : next));

  const hit = p.accuracyResult?.hit ?? false;
  const canApplyDamage =
    Boolean(p.damageResult) && hit && !p.damageApplied;
  const canApplyEffects =
    hit &&
    !p.effectsApplied &&
    (p.selectedMove?.category === 'Support' || p.damageApplied);
  const canReact = Boolean(p.accuracyResult) && hit && !p.damageApplied;

  const message = (() => {
    if (p.captureResult) return p.captureResult.summaryText;
    if (p.accuracyResult && p.attacker && p.selectedMove) {
      const base = `${p.attacker.nickname} usa ${p.selectedMove.nameIt}!`;
      if (!hit) return `${base} Mancato!`;
      const crit = p.accuracyResult.isCriticalHit ? ' Colpo critico!' : '';
      const succ = `${p.accuracyResult.netSuccesses} ${p.accuracyResult.netSuccesses === 1 ? 'successo' : 'successi'}`;
      const dmg = p.damageResult
        ? ` — ${p.damageResult.finalDamage} danni${p.damageApplied ? ' inflitti' : ''}`
        : '';
      const react = p.reactionResult
        ? ` ${p.reactionResult.summaryText}`
        : '';
      return `${base} ${succ}${dmg}!${crit}${react}`;
    }
    const last: CombatLogEntry | undefined = p.arena.combatLog[0];
    if (last) return last.text;
    return 'Scegli una mossa con LOTTA per iniziare lo scontro!';
  })();

  const moves = p.attacker?.knownMoveIds ?? [];
  const pain =
    p.attackerDerived && p.attacker
      ? Math.max(0, p.attackerDerived.pain.penalty - p.attackerIgnoredPain)
      : 0;

  const actionBtn =
    'min-h-12 rounded-xl border-2 px-3 py-2 text-sm font-extrabold tracking-wide transition-colors';
  const menuBtn = (id: Exclude<Panel, null>, tone: string) =>
    `${actionBtn} ${panel === id ? `${tone} text-white` : 'border-[#303a4f] bg-[#151922] text-slate-100 hover:bg-[#1c222e]'}`;

  const masterReq = p.pendingMasterRequest ?? null;
  const masterReqLabel = masterReq
    ? masterReq.kind === 'arena_reaction'
      ? ARENA_REACTION_LABELS[masterReq.reaction]
      : SWITCH_POKEMON_LABELS[masterReq.action]
    : '';

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {p.isLive && p.roomCode && (
        <p className="text-center text-xs text-emerald-300">
          Stanza Live {p.roomCode}: tutti vedono lo scontro in tempo reale.
        </p>
      )}

      {masterReq && (
        <section
          role="region"
          aria-label="Richiesta del Master in Arena"
          className="rounded-2xl border-2 border-amber-400/60 bg-amber-500/10 p-3.5 text-xs text-amber-50"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              <BellRing
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-bold text-amber-200">
                  Richiesta del Master — {masterReqLabel} (
                  {masterReq.subject === 'trainer' ? 'Allenatore' : 'Pokémon'})
                </p>
                {masterReq.reason.trim() && (
                  <p className="mt-0.5 text-slate-100">
                    {masterReq.reason.trim()}
                  </p>
                )}
              </div>
            </div>
            {p.onDismissMasterRequest && (
              <button
                type="button"
                onClick={() => {
                  setPanel(null);
                  p.onDismissMasterRequest?.();
                }}
                aria-label="Chiudi richiesta del Master"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/35 bg-[#151922] text-amber-200 hover:bg-[#262f40]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {masterReq.kind === 'arena_reaction' && (
              <>
                {masterReq.reaction === 'dodge' && canReact && (
                  <button
                    type="button"
                    onClick={() => p.onReaction('evasion')}
                    className="min-h-9 rounded-lg bg-sky-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                  >
                    Schiva ora
                  </button>
                )}
                {masterReq.reaction === 'clash' && canReact && p.hasClashMove && (
                  <button
                    type="button"
                    onClick={() => p.onReaction('clash')}
                    className="min-h-9 rounded-lg bg-violet-500 px-3 text-xs font-extrabold text-white hover:bg-violet-400"
                  >
                    Contrasta ora
                  </button>
                )}
                {masterReq.reaction === 'arena_action' && panel !== 'fight' && (
                  <button
                    type="button"
                    onClick={() => setPanel('fight')}
                    className="min-h-9 rounded-lg border border-[#e5484d] bg-[#e5484d]/20 px-3 text-xs font-bold text-red-100"
                  >
                    Apri LOTTA
                  </button>
                )}
                {p.onCompleteMasterRequest && (
                  <button
                    type="button"
                    onClick={() =>
                      p.onCompleteMasterRequest?.(
                        `${masterReqLabel} eseguita${p.attacker ? ` (${p.attacker.nickname})` : ''}`,
                      )
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Conferma {masterReqLabel}
                  </button>
                )}
              </>
            )}

            {masterReq.kind === 'switch_pokemon' && (
              <>
                {panel !== 'team' && (
                  <button
                    type="button"
                    onClick={() => {
                      setTeamSide('attacker');
                      setPanel('team');
                    }}
                    className="min-h-9 rounded-lg bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-500"
                  >
                    Apri SQUADRA
                  </button>
                )}
                <span className="text-[11px] text-amber-100/90">
                  Scegli un Pokémon in SQUADRA per completare automaticamente.
                </span>
                {p.attacker && p.onCompleteMasterRequest && (
                  <button
                    type="button"
                    onClick={() =>
                      p.onCompleteMasterRequest?.(
                        `${masterReqLabel}: ${p.attacker!.nickname}`,
                      )
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-100 hover:bg-emerald-500/25"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Conferma {p.attacker.nickname}
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* Fascia alta: il Campo */}
      <section aria-label="Il Campo" className="grid gap-3 sm:grid-cols-2">
        <HudCard
          label="Difensore"
          pokemon={p.defender}
          species={p.defenderSpecies}
          derived={p.defenderDerived}
          ignoredPain={p.defenderIgnoredPain}
          data={p.data}
          hideNumbers={Boolean(p.hideEnemyDetails && p.defender?.isWild)}
        />
        <HudCard
          label="Attaccante"
          pokemon={p.attacker}
          species={p.attackerSpecies}
          derived={p.attackerDerived}
          ignoredPain={p.attackerIgnoredPain}
          data={p.data}
        />
      </section>

      {/* Fascia centrale: box di dialogo */}
      <section
        aria-label="Dialogo"
        className="rounded-2xl border-4 border-[#303a4f] bg-[#0d1015] p-4"
      >
        <p
          aria-live="polite"
          className="min-h-[3rem] text-base font-medium leading-snug text-slate-100"
        >
          {message}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canReact && (
            <>
              <button
                type="button"
                onClick={() => p.onReaction('evasion')}
                className="min-h-10 rounded-lg border border-sky-400/50 bg-sky-500/10 px-3 text-xs font-bold text-sky-200"
              >
                Schiva
              </button>
              {p.hasClashMove && (
                <button
                  type="button"
                  onClick={() => p.onReaction('clash')}
                  className="min-h-10 rounded-lg border border-violet-400/50 bg-violet-500/10 px-3 text-xs font-bold text-violet-200"
                >
                  Contrasta
                </button>
              )}
            </>
          )}
          {canApplyDamage && p.damageResult && (
            <button
              type="button"
              onClick={p.onApplyDamage}
              className="min-h-10 rounded-lg bg-[#e5484d] px-3 text-xs font-bold text-white"
            >
              Applica {p.damageResult.finalDamage} danni
            </button>
          )}
          {canApplyEffects && (
            <button
              type="button"
              onClick={p.onApplyEffects}
              className="min-h-10 rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950"
            >
              Applica effetti
            </button>
          )}
          {p.captureResult?.caughtPokemon && (
            <button
              type="button"
              onClick={p.onAddCaught}
              className="min-h-10 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950"
            >
              Aggiungi alla squadra
            </button>
          )}
          <button
            type="button"
            onClick={() => historyRef.current?.showModal()}
            className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#303a4f] px-3 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Cronologia &amp; Dadi
          </button>
        </div>
        {p.addedCaughtMsg && (
          <p className="mt-2 text-xs text-emerald-300">{p.addedCaughtMsg}</p>
        )}
      </section>

      {/* Fascia bassa: menu azioni */}
      <section aria-label="Menu azioni" className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            aria-expanded={panel === 'fight'}
            onClick={() => togglePanel('fight')}
            className={menuBtn('fight', 'border-[#e5484d] bg-[#e5484d]')}
          >
            <Swords className="mr-1 inline h-4 w-4" aria-hidden="true" />
            LOTTA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'capture'}
            onClick={() => togglePanel('capture')}
            className={menuBtn('capture', 'border-amber-500 bg-amber-500')}
          >
            <Backpack className="mr-1 inline h-4 w-4" aria-hidden="true" />
            CATTURA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'team'}
            onClick={() => togglePanel('team')}
            className={menuBtn('team', 'border-emerald-600 bg-emerald-600')}
          >
            <Users className="mr-1 inline h-4 w-4" aria-hidden="true" />
            SQUADRA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'actions'}
            onClick={() => togglePanel('actions')}
            className={menuBtn('actions', 'border-sky-600 bg-sky-600')}
          >
            <Zap className="mr-1 inline h-4 w-4" aria-hidden="true" />
            AZIONI
          </button>
        </div>

        {panel === 'fight' && (
          <div className="rounded-2xl border border-[#283142] bg-[#151922] p-3">
            {!p.attacker ? (
              <p className="text-sm text-slate-400">
                Scegli un attaccante con SQUADRA.
              </p>
            ) : moves.length === 0 ? (
              <p className="text-sm text-slate-400">
                Questo Pokémon non conosce nessuna mossa.
              </p>
            ) : (
              <>
                <ul className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1">
                  {moves.map((id) => {
                    const mv = p.data.movesMap[id];
                    if (!mv) return null;
                    const color = p.data.typeChart[mv.type]?.color ?? '#94a3b8';
                    const selected = id === p.activeMoveId;
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => p.onSelectMove(id)}
                          style={{
                            borderColor: color,
                            backgroundColor: selected ? `${color}55` : `${color}1f`,
                          }}
                          className="flex min-h-14 w-full flex-col items-start justify-center rounded-xl border-2 px-2.5 py-1.5 text-left"
                        >
                          <span className="w-full truncate text-sm font-bold text-slate-50">
                            {mv.nameIt}
                          </span>
                          <span className="text-[11px] text-slate-300">
                            {CATEGORY_LABEL[mv.category] ?? mv.category} •{' '}
                            {mv.category === 'Support'
                              ? '—'
                              : `Pot ${mv.power}`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {p.selectedMove && (
                  <button
                    type="button"
                    onClick={() => {
                      p.onUseMove();
                      setPanel(null);
                    }}
                    className="mt-3 min-h-12 w-full rounded-xl bg-[#e5484d] px-4 text-sm font-extrabold text-white hover:bg-[#f0585d]"
                  >
                    Usa {p.selectedMove.nameIt}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {panel === 'capture' && (
          <div className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            {p.sceneClock && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-300">
                <span>
                  Scena:{' '}
                  <strong className="text-slate-100">
                    G{p.sceneClock.day} •{' '}
                    {TIME_OF_DAY_LABELS_IT[p.sceneClock.timeOfDay]} •{' '}
                    {SCENE_ENVIRONMENT_LABELS_IT[p.sceneClock.environment]}
                  </strong>
                </span>
                {p.hasCaptureEnvOverride && p.onResetCaptureFlags && (
                  <button
                    type="button"
                    onClick={p.onResetCaptureFlags}
                    className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Ripristina da Scena
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {BALL_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={p.ballId === id}
                  onClick={() => p.onSelectBall(id)}
                  className={`min-h-11 rounded-lg border px-1.5 text-[11px] font-semibold ${
                    p.ballId === id
                      ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                      : 'border-[#303a4f] bg-[#10141c] text-slate-300'
                  }`}
                >
                  {POKEBALL_CONFIGS[id].nameIt}
                </button>
              ))}
            </div>
            {p.onSetCaptureFlag &&
              (p.ballId === 'dusk-ball' || p.ballId === 'dive-ball') && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  {p.ballId === 'dusk-ball' && (
                    <>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(p.inCave)}
                          onChange={(e) =>
                            p.onSetCaptureFlag?.('inCave', e.target.checked)
                          }
                          className="h-4 w-4 rounded accent-amber-400"
                        />
                        <span>Caverna (+4)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(p.isNight)}
                          onChange={(e) =>
                            p.onSetCaptureFlag?.('isNight', e.target.checked)
                          }
                          className="h-4 w-4 rounded accent-amber-400"
                        />
                        <span>Notte (+5)</span>
                      </label>
                    </>
                  )}
                  {p.ballId === 'dive-ball' && (
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(p.inWater)}
                        onChange={(e) =>
                          p.onSetCaptureFlag?.('inWater', e.target.checked)
                        }
                        className="h-4 w-4 rounded accent-sky-400"
                      />
                      <span>In Acqua (+4 dadi)</span>
                    </label>
                  )}
                </div>
              )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={p.onRollThrow}
                className="min-h-11 flex-1 rounded-lg border border-[#303a4f] px-3 text-sm font-semibold text-slate-100 hover:bg-[#1c222e]"
              >
                <Dices className="mr-1 inline h-4 w-4" aria-hidden="true" />
                Tira il lancio
              </button>
              <button
                type="button"
                onClick={p.onAttemptCapture}
                disabled={!p.defender}
                className="min-h-11 flex-1 rounded-lg bg-amber-400 px-3 text-sm font-extrabold text-slate-950 disabled:opacity-50"
              >
                Lancia {POKEBALL_CONFIGS[p.ballId].nameIt}!
              </button>
            </div>
            {p.throwResult && (
              <p className="text-xs text-slate-300">
                Lancio di {p.throwResult.throwerName}: {p.throwResult.pool} d6
                → {p.throwResult.successes} successi
              </p>
            )}
          </div>
        )}

        {panel === 'team' && (
          <div className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            <div
              role="group"
              aria-label="Slot da cambiare"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#10141c] p-1"
            >
              {(['attacker', 'defender'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={teamSide === s}
                  onClick={() => setTeamSide(s)}
                  className={`min-h-10 rounded-md text-sm font-semibold ${
                    teamSide === s
                      ? 'bg-[#303a4f] text-white'
                      : 'text-slate-400'
                  }`}
                >
                  {s === 'attacker' ? 'Attaccante' : 'Difensore'}
                </button>
              ))}
            </div>
            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {p.groups.length === 0 && (
                <p className="text-sm text-slate-400">
                  Nessun Pokémon disponibile.
                </p>
              )}
              {p.groups.map((g) => (
                <div key={g.key}>
                  <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {g.label}
                  </h3>
                  <ul className="grid grid-cols-2 gap-2">
                    {g.items.map((it) => {
                      const current =
                        teamSide === 'attacker'
                          ? p.attackerRefId
                          : p.defenderRefId;
                      const sp = p.data.speciesMap[it.pokemon.speciesId];
                      return (
                        <li key={it.refId}>
                          <button
                            type="button"
                            aria-pressed={current === it.refId}
                            onClick={() => p.onSelectCombatant(teamSide, it.refId)}
                            className={`flex min-h-12 w-full items-center gap-2 rounded-lg border px-2 py-1 text-left text-sm font-semibold ${
                              current === it.refId
                                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                                : 'border-[#303a4f] bg-[#10141c] text-slate-200'
                            }`}
                          >
                            <PokemonSprite
                              species={sp}
                              speciesId={it.pokemon.speciesId}
                              name={sp?.name ?? it.pokemon.nickname}
                              typeChart={p.data.typeChart}
                              size="xs"
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {it.pokemon.nickname}
                              <span className="block truncate text-[10px] font-normal text-slate-400">
                                {RANK_CONFIGS[it.pokemon.rank].nameIt}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={p.onSwap}
              className="min-h-10 w-full rounded-lg border border-[#303a4f] text-sm font-semibold text-slate-200 hover:bg-[#1c222e]"
            >
              Scambia Attaccante ↔ Difensore
            </button>
          </div>
        )}

        {panel === 'actions' && (
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            <button
              type="button"
              disabled={!p.accuracyResult || !hit}
              onClick={() => p.onReaction('evasion')}
              className="min-h-12 rounded-lg border border-sky-400/50 bg-sky-500/10 text-sm font-bold text-sky-200 disabled:opacity-40"
            >
              Schiva
            </button>
            <button
              type="button"
              disabled={!p.accuracyResult || !hit || !p.hasClashMove}
              onClick={() => p.onReaction('clash')}
              className="min-h-12 rounded-lg border border-violet-400/50 bg-violet-500/10 text-sm font-bold text-violet-200 disabled:opacity-40"
            >
              Contrasta
            </button>
            <button
              type="button"
              disabled={pain === 0 || !p.attacker || p.attacker.currentWill <= 0}
              onClick={p.onSpendWill}
              className="min-h-12 rounded-lg border border-pink-400/50 bg-pink-500/10 text-sm font-bold text-pink-200 disabled:opacity-40"
            >
              <Shield className="mr-1 inline h-4 w-4" aria-hidden="true" />
              Resisti al Dolore (PV)
            </button>
            <button
              type="button"
              disabled={!p.attacker}
              onClick={() => p.onRollInitiative('attacker')}
              className="min-h-12 rounded-lg border border-amber-400/50 bg-amber-500/10 text-sm font-bold text-amber-200 disabled:opacity-40"
            >
              <Zap className="mr-1 inline h-4 w-4" aria-hidden="true" />
              Tira Iniziativa
              {p.attackerInit ? ` (${p.attackerInit.total})` : ''}
            </button>
            <button
              type="button"
              onClick={p.onEndRound}
              className="col-span-2 min-h-12 rounded-lg bg-[#303a4f] text-sm font-extrabold text-white hover:bg-[#3b4760]"
            >
              Fine Round {p.arena.round}
            </button>
          </div>
        )}

        {/* Modificatori & Opzioni Avanzate: chiuso di default */}
        <details className="advanced-disclosure rounded-2xl border border-[#283142] bg-[#151922]">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-semibold text-slate-200">
            <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
            Modificatori &amp; Opzioni Avanzate
          </summary>
          <div className="space-y-4 border-t border-[#283142] p-4 text-xs">
            <label className="flex items-center justify-between gap-3 text-slate-300">
              Meteo
              <select
                value={p.activeWeather}
                onChange={(e) => p.onWeather(e.target.value as WeatherId)}
                className="min-h-10 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 text-slate-100"
              >
                <option value="none">Normale</option>
                <option value="sunny">Sole</option>
                <option value="rain">Pioggia</option>
                <option value="sandstorm">Terrempesta</option>
                <option value="hail">Grandine</option>
              </select>
            </label>

            <div className="flex flex-wrap items-center gap-4 text-slate-300">
              <label className="flex min-h-10 items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.holdBackHalf}
                  onChange={(e) =>
                    p.onPatchBattle({ holdBackHalf: e.target.checked })
                  }
                />
                Trattieni i colpi
              </label>
              <label className="flex min-h-10 items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.shieldActive}
                  onChange={(e) =>
                    p.onPatchBattle({ shieldActive: e.target.checked })
                  }
                />
                Protezione attiva
              </label>
              <label className="flex items-center gap-2">
                Dadi extra
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={p.extraDice}
                  onChange={(e) =>
                    p.onPatchBattle({
                      extraDice: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="font-mono-num min-h-10 w-16 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 text-slate-100"
                />
              </label>
            </div>

            {(['attacker', 'defender'] as const).map((side) => {
              const mods =
                side === 'attacker'
                  ? p.arena.attackerModifiers
                  : p.arena.defenderModifiers;
              const actionNumber =
                side === 'attacker'
                  ? p.arena.attackerActionNumber
                  : p.arena.defenderActionNumber;
              return (
                <div key={side} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-200">
                      {side === 'attacker' ? 'Attaccante' : 'Difensore'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => p.onResetModifiers(side)}
                      className="min-h-8 px-2 text-slate-400 underline"
                    >
                      Azzera
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-slate-400">Azione:</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={actionNumber === n}
                        onClick={() => p.onActionNumber(side, n)}
                        className={`font-mono-num min-h-9 min-w-9 rounded-md border text-xs font-semibold ${
                          actionNumber === n
                            ? 'border-[#e5484d] bg-[#e5484d] text-white'
                            : 'border-[#303a4f] bg-[#10141c] text-slate-300'
                        }`}
                      >
                        {n}ª
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MODIFIER_KEYS.map(({ key, label }) => {
                      const val = mods[key] ?? 0;
                      return (
                        <div
                          key={key}
                          className="flex flex-col items-center rounded-lg border border-[#283142] bg-[#10141c] py-1"
                        >
                          <span className="text-[10px] text-slate-400">
                            {label}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Riduci ${label}`}
                              onClick={() => p.onModifier(side, key, val - 1)}
                              className="h-8 w-8 rounded bg-[#1c222e] font-bold text-slate-200"
                            >
                              −
                            </button>
                            <span className="font-mono-num w-6 text-center font-bold text-slate-100">
                              {val > 0 ? `+${val}` : val}
                            </span>
                            <button
                              type="button"
                              aria-label={`Aumenta ${label}`}
                              onClick={() => p.onModifier(side, key, val + 1)}
                              className="h-8 w-8 rounded bg-[#1c222e] font-bold text-slate-200"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      </section>

      {/* Cronologia & Dadi */}
      <dialog
        ref={historyRef}
        aria-label="Cronologia e Dadi"
        className="w-[min(92vw,40rem)] rounded-2xl border border-[#303a4f] bg-[#151922] p-0 text-slate-100"
        onClick={(e) => {
          if (e.target === historyRef.current) historyRef.current?.close();
        }}
      >
        <div className="max-h-[80dvh] space-y-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Cronologia &amp; Dadi</h2>
            <button
              type="button"
              onClick={() => historyRef.current?.close()}
              className="min-h-10 rounded-lg border border-[#303a4f] px-3 text-sm"
            >
              Chiudi
            </button>
          </div>

          {p.accuracyResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.accuracyResult.diceRoll.dice}
                label="Precisione"
              />
              <p className="text-xs text-slate-300">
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
              <p className="text-xs text-slate-300">
                {p.reactionResult.summaryText}
              </p>
            </div>
          )}
          {p.damageResult && (
            <div className="space-y-1">
              <DiceTray dice={p.damageResult.diceRoll.dice} label="Danno" />
              <p className="text-xs text-slate-300">
                {p.damageResult.formulaSummaryText}
              </p>
            </div>
          )}
          {p.captureResult && (
            <div className="space-y-1">
              <DiceTray dice={p.captureResult.roll.dice} label="Cattura" />
              <p className="text-xs text-slate-300">
                {p.captureResult.summaryText}
              </p>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-bold">Registro completo</h3>
              <button
                type="button"
                onClick={p.onClearLog}
                className="min-h-8 px-2 text-xs text-slate-400 underline"
              >
                Pulisci
              </button>
            </div>
            {p.arena.combatLog.length === 0 ? (
              <p className="text-xs text-slate-400">Nessuna azione registrata.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {p.arena.combatLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-[#202736] bg-[#10141c] px-3 py-1.5"
                  >
                    <span className="font-mono-num mr-2 text-slate-400">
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
