import { Archive, ArrowUpCircle, Check, Pencil, Sparkles, Swords } from 'lucide-react';
import {
  STATUS_LABELS_IT,
  getEffectiveAttributeMax,
  getEffectiveAttributeMin,
  type EvolutionReadinessResult,
  type calculateDerivedStats,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import type {
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  PokemonType,
  SocialAttributeKey,
} from '../types';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';
import {
  COREBOOK_TYPE_COLORS,
  MoveCategoryIcon,
  MoveEffectIcon,
  MoveTargetIcon,
  StatusIcon,
  normalizeMoveTargetId,
} from './icons';

type Derived = ReturnType<typeof calculateDerivedStats>;

const CATEGORY_LABEL: Record<string, string> = {
  Physical: 'Fisica',
  Special: 'Speciale',
  Support: 'Supporto',
};

const ATTR_SHORT_LABEL: Record<string, string> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
};

const SKILL_SHORT_LABEL: Record<string, string> = {
  brawl: 'Rissa',
  channel: 'Incanalare',
  clash: 'Contrasto',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  allure: 'Fascino',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
};

function WhiteDotTrack({
  value,
  max,
  limit,
  darkBg = false,
}: {
  value: number;
  max: number;
  limit?: number;
  darkBg?: boolean;
}) {
  const total = Math.max(max, limit ?? max, value, 5);
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1"
      aria-label={`${value} su ${max}`}
    >
      {Array.from({ length: total }, (_, idx) => {
        const n = idx + 1;
        const filled = n <= value;
        const withinCap = n <= max;
        return (
          <span
            key={n}
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 rounded-full border ${
              filled
                ? darkBg
                  ? 'border-white bg-white'
                  : 'border-[#232323] bg-[#232323]'
                : withinCap
                  ? darkBg
                    ? 'border-white/65 bg-black/25'
                    : 'border-[var(--pr-border-strong)] bg-transparent'
                  : darkBg
                    ? 'border-white/20 bg-black/20 opacity-45'
                    : 'border-[var(--pr-border)] bg-transparent opacity-40'
            }`}
          />
        );
      })}
    </span>
  );
}

interface PlayerSummarySheetProps {
  data: GameData;
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  derived: Derived;
  skillLimit: number;
  physicalAttrs: Array<{ key: PhysicalAttributeKey; label: string }>;
  socialAttrs: Array<{ key: SocialAttributeKey; label: string }>;
  skillGroups: Array<{
    title: string;
    items: Array<{ key: PokemonSkillKey; label: string }>;
  }>;
  evolutionReadiness?: EvolutionReadinessResult | null;
  onOpenEvolution?: () => void;
  onDepositToBox?: () => void;
  canDepositToBox?: boolean;
  isInArena?: boolean;
  sendToArenaDisabled?: boolean;
  sendToArenaTitle?: string;
  onSendToArena: () => void;
  onEdit: () => void;
}

export function PlayerSummarySheet({
  data,
  pokemon,
  species,
  derived,
  skillLimit,
  physicalAttrs,
  socialAttrs,
  skillGroups,
  evolutionReadiness,
  onOpenEvolution,
  onDepositToBox,
  canDepositToBox = true,
  isInArena = false,
  sendToArenaDisabled = false,
  sendToArenaTitle,
  onSendToArena,
  onEdit,
}: PlayerSummarySheetProps) {
  const statuses = pokemon.statuses ?? [];
  const knownMoveIds = pokemon.knownMoveIds ?? [];
  const skills = pokemon.skills ?? {};
  const socialAttributes = pokemon.socialAttributes ?? {
    tough: 1,
    cool: 1,
    beauty: 1,
    cute: 1,
    clever: 1,
  };
  const safeMaxHp = Math.max(0, derived.maxHp);
  const clampedHp = Math.min(safeMaxHp, Math.max(0, pokemon.currentHp));
  const ability = data.abilitiesMap[pokemon.abilityId];
  const heldItem = pokemon.heldItem ? data.itemsMap[pokemon.heldItem] : null;
  const allSkills = skillGroups.flatMap((g) => g.items);

  // Compute defensive weaknesses from typeChart for the summary pill box
  const weaknesses: PokemonType[] = (() => {
    const typeKeys = Object.keys(data.typeChart) as PokemonType[];
    return typeKeys.filter((atkType) => {
      let mult = 1;
      for (const defType of species.types) {
        const defEntry = data.typeChart[defType];
        if (!defEntry) continue;
        if (defEntry.immunities?.includes(atkType)) return false;
        if (defEntry.weaknesses?.includes(atkType)) mult *= 2;
        if (defEntry.resistances?.includes(atkType)) mult *= 0.5;
      }
      return mult > 1;
    });
  })();

  const evasionPool = derived.evasionPool;
  const clashPool = derived.clashPhysicalPool;
  const initPool = derived.baseInitiative;

  return (
    <section
      aria-label={`Riepilogo di ${pokemon.nickname}`}
      className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]"
    >
      {/* ================================================================= */}
      {/* LEFT COLUMN — Red Pokédex Hardware Chassis + Corebook Ability Box */}
      {/* ================================================================= */}
      <div className="space-y-4">
        <div className="pr-pokedex-chassis space-y-3 p-3.5">
          {/* Top LED hardware bezel */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="h-6 w-6 rounded-full border-2 border-white bg-[#38B6C9] shadow-inner" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FF5A5A]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FFDD00]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#4ADE80]" />
            </div>
            <span className="font-display text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#F9EAC7]">
              Scheda Pokémon
            </span>
          </div>

          {/* Inner Display Screen */}
          <div className="pr-pokedex-screen space-y-2.5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Nome / Specie
                </p>
                <h2 className="font-display truncate text-lg font-extrabold leading-tight text-[var(--pr-text)]">
                  <span className="font-mono-num mr-1.5 text-sm text-[var(--pr-text-muted)]">
                    #{String(species.dexNumber).padStart(3, '0')}
                  </span>
                  {pokemon.nickname}
                </h2>
                {pokemon.nickname !== species.name && (
                  <p className="text-[11px] font-medium text-[var(--pr-text-muted)]">
                    {species.name}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                {species.types.map((t) => (
                  <TypeBadge key={t} type={t} typeChart={data.typeChart} size="xs" />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-[104px_1fr] items-center gap-3">
              <div className="flex items-center justify-center rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2">
                <PokemonSprite
                  species={species}
                  typeChart={data.typeChart}
                  size="xl"
                />
              </div>
              <div className="min-w-0 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-1">
                  <span className="text-[10px] font-bold uppercase text-[var(--pr-text-muted)]">
                    Abilità
                  </span>
                  <span className="truncate font-bold text-[var(--pr-text)]">
                    {ability?.nameIt ?? pokemon.abilityId}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-1">
                  <span className="text-[10px] font-bold uppercase text-[var(--pr-text-muted)]">
                    Natura
                  </span>
                  <span className="truncate font-bold text-[var(--pr-text)]">
                    {pokemon.nature || '—'}
                  </span>
                </div>
                {pokemon.notes ? (
                  <p className="line-clamp-2 text-[11px] leading-snug text-[var(--pr-text-muted)]">
                    {pokemon.notes}
                  </p>
                ) : (
                  <p className="text-[11px] italic text-[var(--pr-text-subtle)]">
                    Specie registrata nel Pokédex.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 3 Primary Vitals Tiles: PS / PV / RANGO */}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.35fr)] gap-2 text-center">
            <div className="min-w-0 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-2 text-[var(--pr-text)] shadow-xs">
              <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                PS
              </p>
              <p className="font-mono-num text-sm font-extrabold">
                {clampedHp} / {safeMaxHp}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-2 text-[var(--pr-text)] shadow-xs">
              <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                PV
              </p>
              <p className="font-mono-num text-sm font-extrabold">
                {pokemon.currentWill} / {derived.maxWill}
              </p>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1 py-1.5 text-[var(--pr-text)] shadow-xs">
              <p className="mb-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Rango
              </p>
              <RankBadge rank={pokemon.rank} size="sm" />
            </div>
          </div>

          {/* 6 Compact Info Pills */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Strumento
              </span>
              <span className="truncate font-bold">
                {heldItem?.nameIt ?? '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Iniziativa
              </span>
              <span className="font-mono-num font-extrabold">{initPool}</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Stato
              </span>
              {statuses.length === 0 ? (
                <span className="inline-flex items-center gap-0.5 rounded bg-[#1E6B40] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  In Salute
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 truncate rounded bg-[#D99B26] px-1.5 py-0.5 text-[10px] font-bold text-[#1C1C1B]">
                  <StatusIcon status={statuses[0].id} size={10} />
                  {STATUS_LABELS_IT[statuses[0].id] ?? statuses[0].id}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Dif / Sp
              </span>
              <span className="font-mono-num font-extrabold">
                {derived.effectiveDefense} / {derived.effectiveSpDefense}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Schivata
              </span>
              <span className="font-mono-num font-extrabold">{evasionPool} d6</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Contrasto
              </span>
              <span className="font-mono-num font-extrabold">{clashPool} d6</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              disabled={sendToArenaDisabled}
              title={sendToArenaTitle}
              onClick={onSendToArena}
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#232323] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#3C3C3B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isInArena ? 'Vai in Arena' : 'Invia in Arena'}</span>
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-white/30 bg-white/95 px-2.5 py-1.5 text-xs font-bold text-[#232323] transition-colors hover:bg-white"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Modifica</span>
            </button>
            {evolutionReadiness?.isReady && onOpenEvolution && (
              <button
                type="button"
                onClick={onOpenEvolution}
                className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-[#D99B26] px-2.5 py-1.5 text-xs font-extrabold text-[#1C1C1B] hover:bg-[#E8B13E]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Evolvi</span>
              </button>
            )}
            {onDepositToBox && (
              <button
                type="button"
                disabled={!canDepositToBox}
                onClick={onDepositToBox}
                title="Deposita nel Box PC"
                aria-label="Deposita nel Box PC"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/30 bg-black/20 px-2 py-1.5 text-white transition-colors hover:bg-black/35 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Corebook 3.0 Ability Box (matching Stitch bottom-left) */}
        {ability && (
          <div className="pr-ability-box overflow-hidden">
            <div className="flex items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-1.5 text-white">
              <span className="font-display inline-flex items-center gap-1.5 text-xs font-extrabold">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#B82525]"
                />
                {ability.nameIt}
              </span>
              <span className="text-[10px] font-semibold text-[#D3D3CE]">
                Abilità Attiva
              </span>
            </div>
            <div className="space-y-1.5 p-3 text-xs">
              {ability.descriptionIt && (
                <p className="italic text-[var(--pr-text-muted)]">
                  {ability.descriptionIt}
                </p>
              )}
              <p className="font-semibold leading-snug text-[var(--pr-text)]">
                {ability.effectIt}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* RIGHT COLUMN — Attr/Skill Pokédex Panel + Moves + Social/Details  */}
      {/* ================================================================= */}
      <div className="space-y-4">
        {/* Red Pokédex Attribute & Skill Module */}
        <div className="pr-pokedex-chassis grid grid-cols-1 gap-3 p-3.5 md:grid-cols-[1.15fr_1fr]">
          {/* Left: 5 Solid Teal Attribute Bars */}
          <div className="space-y-2">
            <p className="font-display text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#F9EAC7]">
              Finestra di Attributi
            </p>
            <div className="space-y-1.5">
              {physicalAttrs.map(({ key, label }) => {
                const value = pokemon.attributes?.[key] ?? 1;
                const min = getEffectiveAttributeMin(pokemon, species, key);
                const max = getEffectiveAttributeMax(
                  species,
                  pokemon.rank,
                  key,
                  pokemon,
                );
                return (
                  <div
                    key={key}
                    className="pr-attr-bar flex items-center justify-between gap-2 px-3 py-2 shadow-2xs"
                  >
                    <span className="font-display text-xs font-extrabold uppercase tracking-wider text-white">
                      {label}
                    </span>
                    <WhiteDotTrack
                      value={value}
                      max={Math.max(max, min)}
                      darkBg
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Deep Crimson Skills Panel */}
          <div className="pr-skill-panel space-y-1.5 p-3">
            <p className="font-display border-b border-white/20 pb-1 text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#F9EAC7]">
              Abilità (Limite {skillLimit})
            </p>
            <div className="grid grid-cols-1 gap-1 pt-0.5 text-[11px]">
              {allSkills.map(({ key, label }) => {
                const val = skills[key] ?? 0;
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-semibold text-white/95">
                      {label}
                    </span>
                    <WhiteDotTrack
                      value={val}
                      max={skillLimit}
                      limit={5}
                      darkBg
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mosse Conosciute — Corebook Move Cards */}
        <div className="pr-paper-surface rounded-2xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-3.5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-2">
            <h3 className="font-display text-sm font-extrabold uppercase tracking-wide text-[var(--pr-text)]">
              Mosse Conosciute ({knownMoveIds.length})
            </h3>
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
            >
              <ArrowUpCircle className="h-3 w-3" aria-hidden="true" />
              Gestisci
            </button>
          </div>

          {knownMoveIds.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] p-4 text-center text-xs text-[var(--pr-text-muted)]">
              Nessuna mossa assegnata. Clicca &quot;Modifica&quot; per aggiungerne.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {knownMoveIds.map((moveId) => {
                const mv = data.movesMap[moveId];
                if (!mv) return null;
                const moveColor = COREBOOK_TYPE_COLORS[mv.type] ?? '#7D8591';
                const accText = [
                  ...mv.accuracyAttributes.map((a) => ATTR_SHORT_LABEL[a] ?? a),
                  ...mv.accuracySkills.map((s) => SKILL_SHORT_LABEL[s] ?? s),
                ].join(' + ');
                const dmgText =
                  mv.category === 'Support'
                    ? '—'
                    : [
                        ...(mv.damageAttributes ?? []).map(
                          (a) => ATTR_SHORT_LABEL[a] ?? a,
                        ),
                        mv.power > 0 ? `+ ${mv.power}` : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                const targetIconId = normalizeMoveTargetId(mv.target);
                const hasStatUp = Boolean(
                  mv.statChanges?.some((sc) => sc.delta > 0),
                );
                const hasStatDown = Boolean(
                  mv.statChanges?.some((sc) => sc.delta < 0),
                );
                const hasChance = Boolean(
                  mv.chanceEffects?.some((ce) => (ce.dice ?? 0) > 0),
                );

                return (
                  <div
                    key={moveId}
                    className="flex flex-col overflow-hidden rounded-xl border-2 shadow-2xs"
                    style={{
                      borderColor: `color-mix(in oklab, ${moveColor} 65%, var(--pr-border-strong))`,
                      backgroundColor: `color-mix(in oklab, ${moveColor} 14%, var(--pr-surface))`,
                    }}
                  >
                    {/* Move Card Charcoal Header */}
                    <div className="flex items-center justify-between gap-2 bg-[#3C3C3B] px-2.5 py-1.5 text-white">
                      <span className="font-display truncate text-xs font-extrabold">
                        {mv.nameIt}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-num text-[10px] font-extrabold text-[#F1F1F3]">
                          {mv.category === 'Support' ? 'POT −' : `POT ${mv.power}`}
                        </span>
                        <MoveCategoryIcon
                          category={mv.category}
                          size={14}
                          className="rounded-[2px] border border-white/25"
                          title={CATEGORY_LABEL[mv.category] ?? mv.category}
                        />
                      </div>
                    </div>

                    {/* Move Card Body */}
                    <div className="flex flex-1 items-start justify-between gap-2 px-2.5 py-2 text-[11px]">
                      <div className="min-w-0 flex-1 space-y-0.5 text-[var(--pr-text)]">
                        <p className="leading-snug">
                          <span className="font-extrabold uppercase text-[10px] text-[var(--pr-text-muted)]">
                            Precisione:{' '}
                          </span>
                          <span className="font-semibold">{accText || '—'}</span>
                        </p>
                        <p className="leading-snug">
                          <span className="font-extrabold uppercase text-[10px] text-[var(--pr-text-muted)]">
                            Danno:{' '}
                          </span>
                          <span className="font-semibold">{dmgText}</span>
                        </p>
                        {mv.effectIt && (
                          <p className="line-clamp-2 pt-0.5 text-[10px] leading-snug text-[var(--pr-text-muted)]">
                            {mv.effectIt}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex items-center gap-1">
                          <MoveTargetIcon target={targetIconId} size={21} />
                          {mv.neverMiss && (
                            <MoveEffectIcon effect="neverMiss" size={21} />
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {(mv.category === 'Special' || mv.isRanged) && (
                            <MoveEffectIcon effect="ranged" size={19} />
                          )}
                          {hasChance && (
                            <MoveEffectIcon effect="chance" size={19} />
                          )}
                          {hasStatUp && (
                            <MoveEffectIcon effect="statUp" size={19} />
                          )}
                          {hasStatDown && (
                            <MoveEffectIcon effect="statDown" size={19} />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Move Card Footer */}
                    <div className="flex items-center justify-between gap-2 border-t border-black/10 px-2.5 py-1 text-[10px]">
                      <span className="font-semibold text-[var(--pr-text-muted)]">
                        {mv.isRanged || mv.category === 'Special'
                          ? 'A Distanza'
                          : mv.category === 'Support'
                            ? 'Supporto'
                            : 'Contatto'}
                      </span>
                      <TypeBadge type={mv.type} typeChart={data.typeChart} size="xs" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Attributi Sociali & Dettagli */}
        <div className="pr-paper-surface grid grid-cols-1 gap-3 rounded-2xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-3.5 shadow-xs md:grid-cols-2">
          <div className="space-y-1.5">
            <p className="font-display text-[11px] font-extrabold uppercase tracking-[0.1em] text-[var(--pr-text-muted)]">
              Attributi Sociali
            </p>
            {socialAttrs.map(({ key, label }) => {
              const val = socialAttributes[key] ?? 1;
              return (
                <div
                  key={key}
                  className="pr-social-bar flex items-center justify-between gap-2 px-3 py-1.5 shadow-2xs"
                >
                  <span className="font-display text-[11px] font-extrabold uppercase tracking-wider text-white">
                    {label}
                  </span>
                  <WhiteDotTrack value={val} max={5} darkBg />
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 content-start">
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Natura
              </p>
              <p className="font-display text-xs font-extrabold text-[var(--pr-text)]">
                {pokemon.nature || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Punti Allenam.
              </p>
              <p className="font-mono-num text-xs font-extrabold text-[var(--pr-text)]">
                {pokemon.trainingPoints ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Felicità
              </p>
              <p className="font-mono-num text-xs font-extrabold text-[var(--pr-text)]">
                {pokemon.happiness ?? 0} / 5
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                Lealtà
              </p>
              <p className="font-mono-num text-xs font-extrabold text-[var(--pr-text)]">
                {pokemon.loyalty ?? 0} / 5
              </p>
            </div>
            {weaknesses.length > 0 && (
              <div className="col-span-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
                <p className="mb-1.5 text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                  Debolezze ({species.types.map((t) => data.typeChart[t]?.nameIt ?? t).join(' / ')})
                </p>
                <div className="flex flex-wrap gap-1">
                  {weaknesses.map((wType) => (
                    <TypeBadge
                      key={wType}
                      type={wType}
                      typeChart={data.typeChart}
                      size="xs"
                      showIcon={false}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
