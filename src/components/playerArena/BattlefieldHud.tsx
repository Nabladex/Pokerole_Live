import { History } from 'lucide-react';
import {
  getGigamaxFormsForSpecies,
  getMegaFormsForSpecies,
  hasAbility,
} from '../../engine';
import { isAirBalloonActive } from '../../engine/heldItems';
import {
  getLocalizedItemName,
  getLocalizedMoveName,
  getLocalizedSpeciesName,
  getLocalizedStatModifierLabel,
  getLocalizedStatModifierShortLabel,
  getLocalizedStatusLabel,
  getLocalizedStatusShortLabel,
  getLocalizedTerrainLabel,
  getLocalizedTypeLabel,
  getLocalizedWeatherLabel,
  useI18n,
  type AppLanguage,
} from '../../i18n';
import {
  D6SuccessIcon,
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
  WillShieldIcon,
} from '../icons';
import { ValueDotTrack } from '../icons/CorebookSymbols';
import { resolveAbilityName } from '../arena/helpers';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import type {
  PlayerArenaViewProps,
  HudCardProps,
} from './types';
import {
  MODIFIER_KEYS,
  resolveEffectiveMaxHpForPokemon,
  hpFillVar,
  hpTextClass,
  formatDisplayName,
  resolvePlayerViewOwnerBadge,
  ownerBadgeIcon,
  ownerBadgeClass,
  getRedirectionBadgesForSlot,
  getReactionChipMeta,
} from './helpers';
import type { PlayerArenaCtx } from './usePlayerArenaController';

function resolveTrackedMoveName(
  data: HudCardProps['data'],
  ref: { moveId: string; moveNameIt: string },
  lang: AppLanguage,
): string {
  const move = data.movesMap[ref.moveId];
  if (move) {
    return getLocalizedMoveName(move, lang);
  }
  return getLocalizedMoveName(
    { id: ref.moveId, name: '', nameIt: ref.moveNameIt },
    lang,
  );
}

function HudCard({
  ownerBadge,
  roleTag,
  emptyLabel,
  pokemon,
  species,
  allSpecies,
  derived,
  ignoredPain,
  transform,
  modifiers,
  data,
  hideNumbers = false,
  isActiveTurn = false,
}: HudCardProps) {
  const { t, lang } = useI18n();
  if (!pokemon || !species || !derived) {
    return (
      <div className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-4 text-sm text-[var(--pr-text-muted)]">
        {t('playerArena.hud.emptySlotPrefix', { label: emptyLabel })}{' '}
        <strong className="text-[var(--pr-text)]">
          {t('playerArena.menu.team')}
        </strong>{' '}
        {t('playerArena.hud.emptySlotSuffix')}
      </div>
    );
  }
  const cleanName = formatDisplayName(pokemon.nickname);
  const effectiveMaxHp =
    resolveEffectiveMaxHpForPokemon(
      pokemon,
      species,
      derived.maxHp,
      transform,
    ) ?? derived.maxHp;
  const ratio =
    effectiveMaxHp > 0
      ? Math.max(0, Math.min(1, pokemon.currentHp / effectiveMaxHp))
      : 0;
  const painActive = Math.max(0, derived.pain.penalty - ignoredPain) > 0;
  const isMega = transform?.kind === 'mega';
  const isGigamax = transform?.kind === 'gigamax';
  const isDynamax = transform?.kind === 'dynamax';
  const isTera = transform?.kind === 'terastallize' && Boolean(transform.teraType);

  const megaForm = isMega
    ? getMegaFormsForSpecies(species, allSpecies)[0]
    : undefined;
  const gmaxForm = isGigamax
    ? getGigamaxFormsForSpecies(species, allSpecies)[0]
    : undefined;
  const copiedSpecies = pokemon.transformedState
    ? data.speciesMap[pokemon.transformedState.copiedSpeciesId]
    : undefined;
  const transformedDisplayName = pokemon.transformedState
    ? copiedSpecies
      ? getLocalizedSpeciesName(copiedSpecies, lang)
      : pokemon.transformedState.copiedName
    : '';
  const displaySpecies = megaForm ?? gmaxForm ?? copiedSpecies ?? species;
  const effectiveTypes =
    pokemon.transformedState?.copiedTypes &&
    pokemon.transformedState.copiedTypes.length > 0
      ? pokemon.transformedState.copiedTypes
      : displaySpecies.types;
  const trappedRounds = pokemon.trappedRounds ?? 0;
  const substituteHp = pokemon.substituteHp ?? 0;
  const perishSongRounds = pokemon.perishSongRounds ?? 0;

  return (
    <div
      className={`pr-card p-3 transition-shadow ${
        isActiveTurn
          ? 'border-2 border-[var(--pr-accent-emerald)] ring-2 ring-[var(--pr-accent-emerald)]/25'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {isActiveTurn && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-[var(--pr-on-emerald)]">
              {t('playerArena.hud.activeTurnBadge')}
            </span>
          )}
          <span
            className={`inline-flex max-w-[180px] items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${ownerBadgeClass(ownerBadge.kind)}`}
          >
            <span aria-hidden="true">{ownerBadgeIcon(ownerBadge.kind)}</span>
            <span className="truncate">{ownerBadge.label}</span>
          </span>
          <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--pr-text-muted)]">
            {roleTag}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {pokemon.transformedState && (
            <span className="rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--pr-accent-violet-text)]">
              {t('playerArena.hud.transformedChip', {
                name: transformedDisplayName,
              })}
            </span>
          )}
          {isMega && (
            <span className="rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-violet-text)]">
              MEGA
            </span>
          )}
          {isGigamax && (
            <span className="rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-crimson-text)]">
              G-MAX
              {transform?.roundsRemaining
                ? ` • ${t('playerArena.hud.roundsShort', { rounds: transform.roundsRemaining })}`
                : ''}
            </span>
          )}
          {isDynamax && (
            <span className="rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-crimson-text)]">
              DYNAMAX
              {transform?.roundsRemaining
                ? ` • ${t('playerArena.hud.roundsShort', { rounds: transform.roundsRemaining })}`
                : ''}
            </span>
          )}
          {isTera && transform?.teraType && (
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--pr-accent-sky-text)]">
              {t('playerArena.hud.teraTag', {
                type: getLocalizedTypeLabel(transform.teraType, lang),
              })}
            </span>
          )}
          <RankBadge rank={pokemon.rank} />
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <PokemonSprite
          species={displaySpecies}
          speciesId={pokemon.transformedState?.copiedSpeciesId ?? displaySpecies.id}
          typeChart={data.typeChart}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-lg font-bold text-[var(--pr-text)]">
            {cleanName}
          </h2>
          {megaForm && (
            <p className="truncate text-[11px] font-semibold text-[var(--pr-accent-violet)]">
              {getLocalizedSpeciesName(megaForm, lang)}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {isTera && transform?.teraType ? (
              <TypeBadge
                type={transform.teraType}
                typeChart={data.typeChart}
                size="sm"
              />
            ) : (
              effectiveTypes.map((t) => (
                <TypeBadge
                  key={t}
                  type={t}
                  typeChart={data.typeChart}
                  size="sm"
                />
              ))
            )}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 font-bold text-[var(--pr-text-muted)]">
            <HpHeartIcon
              size={13}
              className={`shrink-0 ${hideNumbers ? 'text-[var(--pr-text-subtle)]' : hpTextClass(ratio)}`}
            />
            {t('playerArena.hud.hpShort')}
          </span>
          <span className="font-mono-num font-bold text-[var(--pr-text)]">
            {hideNumbers ? '???' : `${pokemon.currentHp}/${effectiveMaxHp}`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('playerArena.hud.hpBarAria', { name: cleanName })}
          aria-valuemin={hideNumbers ? undefined : 0}
          aria-valuemax={hideNumbers ? undefined : effectiveMaxHp}
          aria-valuenow={
            hideNumbers
              ? undefined
              : Math.max(0, Math.min(effectiveMaxHp, pokemon.currentHp))
          }
          aria-valuetext={
            hideNumbers
              ? pokemon.currentHp <= 0
                ? t('playerArena.badge.ko')
                : t('playerArena.hud.hpHidden')
              : undefined
          }
          className="pr-hp-track mt-1 !h-3"
        >
          <div
            className="pr-hp-fill transition-[width] duration-500 motion-reduce:transition-none"
            style={{
              width: hideNumbers
                ? pokemon.currentHp <= 0
                  ? '0%'
                  : '100%'
                : `${ratio * 100}%`,
              backgroundColor: hideNumbers
                ? 'var(--pr-text-subtle)'
                : hpFillVar(ratio),
            }}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {!hideNumbers && (
          <ValueDotTrack
            value={pokemon.currentWill}
            max={derived.maxWill}
            tone="violet"
            dotsGapClassName="gap-0.5"
            ariaLabel={t('playerArena.hud.willAria', {
              current: pokemon.currentWill,
              max: derived.maxWill,
            })}
            leadingIcon={
              <WillShieldIcon
                size={14}
                className="shrink-0 text-[var(--pr-accent-violet)]"
              />
            }
          />
        )}
        {(pokemon.statuses ?? []).map((st) => {
          const statusLabel = getLocalizedStatusLabel(st.id, lang);
          return (
            <span
              key={st.id}
              title={statusLabel}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]"
            >
              <StatusIcon status={st.id} size={12} className="shrink-0" />
              {getLocalizedStatusShortLabel(st.id, lang)}
            </span>
          );
        })}
        {pokemon.flinched && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
            <StatusIcon status="flinch" size={12} className="shrink-0" />
            {t('playerArena.hud.flinch')}
          </span>
        )}
        {trappedRounds > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-violet-text)]">
            <StatusIcon status="trapped" size={12} className="shrink-0" />
            {t('playerArena.hud.trapped', { rounds: trappedRounds })}
          </span>
        )}
        {substituteHp > 0 && (
          <span
            title={
              hideNumbers
                ? t('playerArena.hud.substituteActive')
                : t('playerArena.hud.substituteActiveHp', { hp: substituteHp })
            }
            className="rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-sky-text)]"
          >
            {hideNumbers
              ? t('playerArena.hud.substituteChip')
              : t('playerArena.hud.substituteChipHp', { hp: substituteHp })}
          </span>
        )}
        {perishSongRounds > 0 && (
          <span
            title={t('playerArena.hud.perishSongTitle')}
            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${
              perishSongRounds <= 1
                ? 'pr-pulse-once border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)]/22 text-[var(--pr-accent-crimson-text)] ring-1 ring-[var(--pr-accent-crimson)]/50'
                : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
            }`}
          >
            {t('playerArena.hud.perishSongChip', { rounds: perishSongRounds })}
          </span>
        )}
        {pokemon.chargingMove && (
          <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
            {t('playerArena.hud.chargingChip', {
              move: resolveTrackedMoveName(data, pokemon.chargingMove, lang),
            })}
          </span>
        )}
        {pokemon.outOfRange && (
          <span className="rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-sky-text)]">
            {t('playerArena.hud.outOfRangeChip', {
              move: resolveTrackedMoveName(data, pokemon.outOfRange, lang),
            })}
          </span>
        )}
        {!hideNumbers && painActive && (
          <span className="rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-crimson-text)]">
            {t('playerArena.hud.painChip', {
              penalty: Math.max(0, derived.pain.penalty - ignoredPain),
            })}
          </span>
        )}
        {!hideNumbers &&
          modifiers &&
          MODIFIER_KEYS.map(({ key }) => {
            const val = modifiers[key] ?? 0;
            if (!val) return null;
            const isBuff = val > 0;
            const formatted = isBuff ? `+${val}` : `${val}`;
            const shortLabel = getLocalizedStatModifierShortLabel(key, lang);
            const fullLabel = getLocalizedStatModifierLabel(key, lang);
            return (
              <span
                key={`mod-${key}`}
                title={`${fullLabel} ${formatted}`}
                className={`font-mono-num rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                  isBuff
                    ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                }`}
              >
                {shortLabel} {formatted}
              </span>
            );
          })}
        {pokemon.itemKnockedOff && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
            <span>{t('playerArena.hud.itemKnockedOff')}</span>
            {pokemon.heldItem && (
              <span className="line-through opacity-75">
                {getLocalizedItemName(data.itemsMap[pokemon.heldItem], lang) ||
                  pokemon.heldItem}
              </span>
            )}
          </span>
        )}
        {isAirBalloonActive(pokemon, data.itemsMap) && (
          <span className="rounded-md border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
            {t('playerArena.hud.airBalloon')}
          </span>
        )}
        {pokemon.isSeeded && (
          <span className="rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
            {t('playerArena.hud.leechSeed')}
          </span>
        )}
        {pokemon.isCursed && (
          <span className="rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
            {t('playerArena.hud.cursed')}
          </span>
        )}
        {hasAbility(pokemon, 'fantasmanto', 'disguise') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.disguiseBroken
                ? 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                : 'border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
            }`}
          >
            {pokemon.disguiseBroken
              ? t('playerArena.hud.disguiseBroken')
              : t('playerArena.hud.disguiseIntact')}
          </span>
        )}
        {hasAbility(pokemon, 'gelofaccia', 'ice-face') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.iceFaceBroken
                ? 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
            }`}
          >
            {pokemon.iceFaceBroken
              ? t('playerArena.hud.iceFaceBroken')
              : t('playerArena.hud.iceFaceIntact')}
          </span>
        )}
        {hasAbility(pokemon, 'accendilotta', 'stance-change') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.bladeFormeActive
                ? 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/14 text-[var(--pr-accent-crimson-text)]'
                : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
            }`}
          >
            {pokemon.bladeFormeActive
              ? t('playerArena.hud.bladeForme')
              : t('playerArena.hud.shieldForme')}
          </span>
        )}
        {pokemon.volatileAbilityId && (
          <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-teal-text)]">
            {t('playerArena.hud.tracedAbility', {
              ability: resolveAbilityName(data, pokemon.volatileAbilityId, lang),
            })}
          </span>
        )}
      </div>
    </div>
  );
}

export function BattlefieldFieldSection({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const {
    allSpecies,
    isEnemyDetailsHiddenForRef,
    turnTracker,
    attackerOwnerBadge,
    defenderOwnerBadge,
    isMultiBattle,
    foeSlots,
    allySlots,
    activeTargetIdSet,
    manualTargetIdSet,
    activeRedirections,
  } = ctx;

  return (
    <>
      {/* Fascia alta: il Campo */}
      {((p.battlefield.attackerTailwindRounds ?? 0) > 0 ||
        (p.battlefield.defenderTailwindRounds ?? 0) > 0) && (
        <div
          role="group"
          aria-label={t('playerArena.field.activeEffectsAria')}
          className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--pr-accent-teal)]/40 bg-[var(--pr-chip-teal-bg)] px-3 py-1.5 text-[11px] font-bold text-[var(--pr-accent-teal-text)]"
        >
          {(p.battlefield.attackerTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-surface)] px-2 py-0.5">
              {t('playerArena.field.tailwindAttackerPrefix')}
              <span className="font-mono-num">
                {p.battlefield.attackerTailwindRounds}
              </span>{' '}
              {t('playerArena.field.roundsUnit')}
            </span>
          )}
          {(p.battlefield.defenderTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-surface)] px-2 py-0.5">
              {t('playerArena.field.tailwindDefenderPrefix')}
              <span className="font-mono-num">
                {p.battlefield.defenderTailwindRounds}
              </span>{' '}
              {t('playerArena.field.roundsUnit')}
            </span>
          )}
        </div>
      )}
      {isMultiBattle ? (
        <section
          aria-label={t('playerArena.field.sectionAria')}
          className="pr-card-editorial bg-[var(--pr-bg-elevated)]"
        >
          <div className="space-y-3 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-display font-extrabold uppercase tracking-wider text-[var(--pr-text)]">
                {p.battleSides?.format === 'horde'
                  ? t('playerArena.field.hordeTitle')
                  : t('playerArena.field.doublesTitle')}
              </span>
              <span className="text-[var(--pr-text-muted)]">
                {t('playerArena.field.multiTargetHint')}
              </span>
            </div>

            {/* Fila superiore — Avversari / Orda */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-crimson-text)]">
                {t('playerArena.field.foesHeader', { count: foeSlots.length })}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {foeSlots.map((slot) => {
                  const isKo = slot.pokemon.currentHp <= 0;
                  const isTarget = activeTargetIdSet.has(slot.refId);
                  const isActiveTurn = Boolean(
                    turnTracker?.active &&
                      turnTracker.activeTurnRefId === slot.refId &&
                      !isKo,
                  );
                  const hideHp = isEnemyDetailsHiddenForRef(
                    slot.refId,
                    slot.pokemon,
                  );
                  const hpRatio =
                    slot.maxHp > 0
                      ? Math.max(0, Math.min(1, slot.pokemon.currentHp / slot.maxHp))
                      : 0;
                  const hpPct = hpRatio * 100;
                  const badges = getRedirectionBadgesForSlot(
                    slot.refId,
                    slot.pokemon,
                    activeRedirections,
                    lang,
                  );
                  const slotStatuses = slot.pokemon.statuses ?? [];
                  const isManualTarget = manualTargetIdSet.has(slot.refId);
                  const slotCopiedSpecies = slot.pokemon.transformedState
                    ? p.data.speciesMap[
                        slot.pokemon.transformedState.copiedSpeciesId
                      ]
                    : undefined;
                  const slotCopiedName = slot.pokemon.transformedState
                    ? slotCopiedSpecies
                      ? getLocalizedSpeciesName(slotCopiedSpecies, lang)
                      : slot.pokemon.transformedState.copiedName
                    : '';
                  const slotSubstituteHp = slot.pokemon.substituteHp ?? 0;
                  const slotPerishRounds = slot.pokemon.perishSongRounds ?? 0;
                  const slotDisplayName = formatDisplayName(slot.displayName);
                  const slotOwnerBadge = resolvePlayerViewOwnerBadge(
                    slot.refId,
                    p.groups,
                    lang,
                  );
                  return (
                    <button
                      key={`foe-slot-${slot.refId}`}
                      type="button"
                      disabled={isKo}
                      aria-pressed={isTarget}
                      onClick={() => p.onToggleTargetRef?.(slot.refId)}
                      className={`flex flex-col gap-1.5 rounded-xl border-2 p-2 text-left transition-all disabled:cursor-not-allowed ${
                        isTarget
                          ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)]/14 ring-2 ring-[var(--pr-accent-crimson)]/35'
                          : isActiveTurn
                            ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/10 ring-2 ring-[var(--pr-accent-emerald)]/30'
                            : isKo
                              ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-60'
                              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] hover:border-[var(--pr-accent-crimson)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <PokemonSprite
                          species={slotCopiedSpecies ?? slot.species}
                          speciesId={
                            slot.pokemon.transformedState?.copiedSpeciesId ??
                            slot.pokemon.speciesId
                          }
                          name={slotDisplayName}
                          typeChart={p.data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display truncate text-xs font-extrabold text-[var(--pr-text)]">
                            {slotDisplayName}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {isActiveTurn && (
                              <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-emerald)]">
                                {t('playerArena.hud.activeTurnBadge')}
                              </span>
                            )}
                            <span
                              className={`inline-flex max-w-full items-center gap-0.5 truncate rounded border px-1 py-0.5 text-[9px] font-bold ${ownerBadgeClass(slotOwnerBadge.kind)}`}
                            >
                              <span aria-hidden="true">
                                {ownerBadgeIcon(slotOwnerBadge.kind)}
                              </span>
                              <span className="truncate">
                                {slotOwnerBadge.label}
                              </span>
                            </span>
                            {isTarget && (
                              <span
                                title={
                                  isManualTarget
                                    ? t('playerArena.field.targetManualTitle')
                                    : t('playerArena.field.targetAutoTitle')
                                }
                                className="rounded bg-[var(--pr-accent-crimson)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-crimson)]"
                              >
                                {isManualTarget
                                  ? t('playerArena.field.targetChipManual')
                                  : t('playerArena.field.targetChip')}
                              </span>
                            )}
                            {isKo && (
                              <span className="rounded bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-crimson-text)]">
                                {t('playerArena.field.koBadge')}
                              </span>
                            )}
                            {!isKo && slotStatuses.length > 0 && (
                              <>
                                {slotStatuses.slice(0, 2).map((st) => {
                                  const fullLabel = getLocalizedStatusLabel(
                                    st.id,
                                    lang,
                                  );
                                  return (
                                    <span
                                      key={st.id}
                                      title={fullLabel}
                                      className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold-text)]"
                                    >
                                      <StatusIcon
                                        status={st.id}
                                        size={10}
                                        className="shrink-0"
                                      />
                                      {getLocalizedStatusShortLabel(st.id, lang)}
                                    </span>
                                  );
                                })}
                                {slotStatuses.length > 2 && (
                                  <span
                                    title={slotStatuses
                                      .map((s) =>
                                        getLocalizedStatusLabel(s.id, lang),
                                      )
                                      .join(', ')}
                                    className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold-text)]"
                                  >
                                    +{slotStatuses.length - 2}
                                  </span>
                                )}
                              </>
                            )}
                            {slot.pokemon.transformedState && !isKo && (
                              <span
                                title={t('playerArena.hud.transformedTitle', {
                                  name: slotCopiedName,
                                })}
                                className="rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                              >
                                🎭 {slotCopiedName}
                              </span>
                            )}
                            {slotSubstituteHp > 0 && !isKo && (
                              <span className="rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky-text)]">
                                {hideHp
                                  ? t('playerArena.hud.substituteChip')
                                  : t('playerArena.hud.substituteChipHp', {
                                      hp: slotSubstituteHp,
                                    })}
                              </span>
                            )}
                            {slotPerishRounds > 0 && !isKo && (
                              <span
                                title={t('playerArena.hud.perishSongTitle')}
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                  slotPerishRounds <= 1
                                    ? 'pr-pulse-once border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)]/22 text-[var(--pr-accent-crimson-text)] ring-1 ring-[var(--pr-accent-crimson)]/50'
                                    : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                }`}
                              >
                                {t('playerArena.hud.perishSongChip', {
                                  rounds: slotPerishRounds,
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-0.5 font-bold text-[var(--pr-text-muted)]">
                            <HpHeartIcon
                              size={10}
                              className={`shrink-0 ${hideHp ? 'text-[var(--pr-text-subtle)]' : hpTextClass(hpRatio)}`}
                            />
                            {t('playerArena.hud.hpShort')}
                          </span>
                          <span className="font-mono-num font-bold text-[var(--pr-text)]">
                            {hideHp ? '???' : `${slot.pokemon.currentHp}/${slot.maxHp}`}
                          </span>
                        </div>
                        <div className="pr-hp-track !h-1.5">
                          <div
                            className="pr-hp-fill"
                            style={{
                              width: hideHp
                                ? isKo
                                  ? '0%'
                                  : '100%'
                                : `${hpPct}%`,
                              backgroundColor: hideHp
                                ? 'var(--pr-text-subtle)'
                                : hpFillVar(hpRatio),
                            }}
                          />
                        </div>
                      </div>
                      {badges.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {badges.map((b) => (
                            <span
                              key={`${slot.refId}-${b.label}`}
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${b.className}`}
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fila inferiore — Alleati */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                {t('playerArena.field.alliesHeader', { count: allySlots.length })}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {allySlots.map((slot) => {
                  const isKo = slot.pokemon.currentHp <= 0;
                  const isAttacker = slot.refId === p.attackerRefId;
                  const isTarget = activeTargetIdSet.has(slot.refId);
                  const isActiveTurn = Boolean(
                    turnTracker?.active &&
                      turnTracker.activeTurnRefId === slot.refId &&
                      !isKo,
                  );
                  const isMine =
                    !p.isLive ||
                    (Boolean(p.roomPlayerId) && slot.ownerId === p.roomPlayerId) ||
                    p.ownTeam.some((it) => it.refId === slot.refId);
                  const hpRatio =
                    slot.maxHp > 0
                      ? Math.max(0, Math.min(1, slot.pokemon.currentHp / slot.maxHp))
                      : 0;
                  const hpPct = hpRatio * 100;
                  const badges = getRedirectionBadgesForSlot(
                    slot.refId,
                    slot.pokemon,
                    activeRedirections,
                    lang,
                  );
                  const slotStatuses = slot.pokemon.statuses ?? [];
                  const isManualTarget = manualTargetIdSet.has(slot.refId);
                  const slotCopiedSpecies = slot.pokemon.transformedState
                    ? p.data.speciesMap[
                        slot.pokemon.transformedState.copiedSpeciesId
                      ]
                    : undefined;
                  const slotCopiedName = slot.pokemon.transformedState
                    ? slotCopiedSpecies
                      ? getLocalizedSpeciesName(slotCopiedSpecies, lang)
                      : slot.pokemon.transformedState.copiedName
                    : '';
                  const slotSubstituteHp = slot.pokemon.substituteHp ?? 0;
                  const slotPerishRounds = slot.pokemon.perishSongRounds ?? 0;
                  const slotDisplayName = formatDisplayName(slot.displayName);
                  const slotOwnerBadge = resolvePlayerViewOwnerBadge(
                    slot.refId,
                    p.groups,
                    lang,
                  );
                  return (
                    <div
                      key={`ally-slot-${slot.refId}`}
                      className={`flex flex-col gap-1.5 rounded-xl border-2 p-2 text-left transition-all ${
                        isActiveTurn
                          ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12 ring-2 ring-[var(--pr-accent-emerald)]/35'
                          : isAttacker
                            ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)]/12 ring-2 ring-[var(--pr-accent-sky)]/35'
                            : isTarget
                              ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12 ring-2 ring-[var(--pr-accent-emerald)]/35'
                              : isKo
                                ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-65'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isKo}
                        aria-pressed={isTarget}
                        onClick={() => p.onToggleTargetRef?.(slot.refId)}
                        className="pr-target-min flex w-full items-center gap-2 text-left disabled:cursor-not-allowed"
                      >
                        <PokemonSprite
                          species={slotCopiedSpecies ?? slot.species}
                          speciesId={
                            slot.pokemon.transformedState?.copiedSpeciesId ??
                            slot.pokemon.speciesId
                          }
                          name={slotDisplayName}
                          typeChart={p.data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display truncate text-xs font-extrabold text-[var(--pr-text)]">
                            {slotDisplayName}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {isActiveTurn && (
                              <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-emerald)]">
                                {t('playerArena.hud.activeTurnBadge')}
                              </span>
                            )}
                            <span
                              className={`inline-flex max-w-full items-center gap-0.5 truncate rounded border px-1 py-0.5 text-[9px] font-bold ${ownerBadgeClass(slotOwnerBadge.kind)}`}
                            >
                              <span aria-hidden="true">
                                {ownerBadgeIcon(slotOwnerBadge.kind)}
                              </span>
                              <span className="truncate">
                                {slotOwnerBadge.label}
                              </span>
                            </span>
                            {isMine && (
                              <span className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold-text)]">
                                {t('playerArena.field.yoursBadge')}
                              </span>
                            )}
                            {isAttacker && (
                              <span className="rounded bg-[var(--pr-accent-sky)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-sky)]">
                                {t('playerArena.field.activeRoleTag')}
                              </span>
                            )}
                            {isTarget && (
                              <span
                                title={
                                  isManualTarget
                                    ? t('playerArena.field.targetManualTitle')
                                    : t('playerArena.field.targetAutoTitle')
                                }
                                className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-emerald)]"
                              >
                                {isManualTarget
                                  ? t('playerArena.field.targetChipManual')
                                  : t('playerArena.field.targetChip')}
                              </span>
                            )}
                            {isKo && (
                              <span className="rounded bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-crimson-text)]">
                                {t('playerArena.field.koBadge')}
                              </span>
                            )}
                            {!isKo && slotStatuses.length > 0 && (
                              <>
                                {slotStatuses.slice(0, 2).map((st) => {
                                  const fullLabel = getLocalizedStatusLabel(
                                    st.id,
                                    lang,
                                  );
                                  return (
                                    <span
                                      key={st.id}
                                      title={fullLabel}
                                      className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold-text)]"
                                    >
                                      <StatusIcon
                                        status={st.id}
                                        size={10}
                                        className="shrink-0"
                                      />
                                      {getLocalizedStatusShortLabel(st.id, lang)}
                                    </span>
                                  );
                                })}
                                {slotStatuses.length > 2 && (
                                  <span
                                    title={slotStatuses
                                      .map((s) =>
                                        getLocalizedStatusLabel(s.id, lang),
                                      )
                                      .join(', ')}
                                    className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold-text)]"
                                  >
                                    +{slotStatuses.length - 2}
                                  </span>
                                )}
                              </>
                            )}
                            {slot.pokemon.transformedState && !isKo && (
                              <span
                                title={t('playerArena.hud.transformedTitle', {
                                  name: slotCopiedName,
                                })}
                                className="rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                              >
                                🎭 {slotCopiedName}
                              </span>
                            )}
                            {slotSubstituteHp > 0 && !isKo && (
                              <span className="rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky-text)]">
                                {t('playerArena.hud.substituteChipHp', {
                                  hp: slotSubstituteHp,
                                })}
                              </span>
                            )}
                            {slotPerishRounds > 0 && !isKo && (
                              <span
                                title={t('playerArena.hud.perishSongTitle')}
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                  slotPerishRounds <= 1
                                    ? 'pr-pulse-once border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)]/22 text-[var(--pr-accent-crimson-text)] ring-1 ring-[var(--pr-accent-crimson)]/50'
                                    : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                }`}
                              >
                                {t('playerArena.hud.perishSongChip', {
                                  rounds: slotPerishRounds,
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-0.5 font-bold text-[var(--pr-text-muted)]">
                            <HpHeartIcon
                              size={10}
                              className={`shrink-0 ${hpTextClass(hpRatio)}`}
                            />
                            {t('playerArena.hud.hpShort')}
                          </span>
                          <span className="font-mono-num font-bold text-[var(--pr-text)]">
                            {slot.pokemon.currentHp}/{slot.maxHp}
                          </span>
                        </div>
                        <div className="pr-hp-track !h-1.5">
                          <div
                            className="pr-hp-fill"
                            style={{
                              width: `${hpPct}%`,
                              backgroundColor: hpFillVar(hpRatio),
                            }}
                          />
                        </div>
                      </div>
                      {badges.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {badges.map((b) => (
                            <span
                              key={`${slot.refId}-${b.label}`}
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${b.className}`}
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                      )}
                      {isMine && !isAttacker && !isKo && p.onSelectAttackerRef && (
                        <button
                          type="button"
                          onClick={() => p.onSelectAttackerRef?.(slot.refId)}
                          className="mt-0.5 min-h-8 w-full rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/22"
                        >
                          {t('playerArena.field.actButton')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section
          aria-label={t('playerArena.field.sectionAria')}
          className="overflow-hidden rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm"
        >
          <div className="flex items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-1.5 text-white">
            <span className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
              {t('playerArena.field.stadiumTitle')}
            </span>
            <span className="font-mono-num rounded bg-[#232323]/60 px-2 py-0.5 text-[11px] font-bold text-[#F9EAC7]">
              1 vs 1
            </span>
          </div>

          {(() => {
            const hasWeather = p.activeWeather !== 'none';
            const hasTerrain = Boolean(
              p.battlefield.terrain && p.battlefield.terrain !== 'none',
            );
            const hasTailwind =
              (p.battlefield.attackerTailwindRounds ?? 0) > 0 ||
              (p.battlefield.defenderTailwindRounds ?? 0) > 0;
            const trickRoomActive = Boolean(
              p.trickRoomActive ?? p.battlefield.trickRoomActive,
            );
            if (!hasWeather && !hasTerrain && !trickRoomActive && !hasTailwind) {
              return null;
            }
            const weatherLabel = getLocalizedWeatherLabel(p.activeWeather, lang);
            const terrainLabel = getLocalizedTerrainLabel(
              p.battlefield.terrain ?? 'none',
              lang,
            );
            return (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/60 px-3 py-1.5 text-[11px]">
                {hasWeather && (
                  <span className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 font-bold text-[var(--pr-text)]">
                    {t('playerArena.field.weatherChip', {
                      weather: weatherLabel,
                    })}
                  </span>
                )}
                {hasTerrain && (
                  <span className="rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-emerald-text)]">
                    {t('playerArena.field.terrainChip', {
                      terrain: terrainLabel,
                    })}
                  </span>
                )}
                {trickRoomActive && (
                  <span className="rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-violet-text)]">
                    {t('playerArena.field.trickRoomChip')}
                  </span>
                )}
                {hasTailwind && (
                  <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-teal-text)]">
                    {t('playerArena.field.tailwindChip')}
                  </span>
                )}
              </div>
            );
          })()}

          <div className="grid gap-2.5 p-2.5 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch sm:p-3">
            <HudCard
              ownerBadge={attackerOwnerBadge}
              roleTag={t('playerArena.field.activeRoleTag')}
              emptyLabel={t('playerArena.field.emptyActiveLabel')}
              pokemon={p.attacker}
              species={p.attackerSpecies}
              allSpecies={allSpecies}
              derived={p.attackerDerived}
              ignoredPain={p.attackerIgnoredPain}
              transform={p.battlefield.attackerTransform}
              modifiers={p.arena.attackerModifiers}
              data={p.data}
              hideNumbers={isEnemyDetailsHiddenForRef(p.attackerRefId, p.attacker)}
              isActiveTurn={Boolean(
                turnTracker?.active &&
                  p.attackerRefId &&
                  turnTracker.activeTurnRefId === p.attackerRefId &&
                  (p.attacker?.currentHp ?? 0) > 0,
              )}
            />

            {/* Central Stadio Lotta Pitch Emblem (matching screen.png) */}
            <div
              aria-hidden="true"
              className="hidden flex-col items-center justify-center rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2.5 py-2 sm:flex"
            >
              <span className="mb-1.5 text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('playerArena.field.stadiumShort')}
              </span>
              <svg
                viewBox="0 0 96 60"
                className="h-14 w-24 rounded-md border border-[#232323]/40 shadow-2xs"
                fill="none"
              >
                <rect x="0" y="0" width="96" height="60" fill="#1E8A28" />
                <rect x="2" y="2" width="92" height="56" rx="2" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.9" />
                <line x1="48" y1="2" x2="48" y2="58" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.9" />
                <rect x="2" y="18" width="14" height="24" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.85" />
                <rect x="80" y="18" width="14" height="24" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.85" />
                <circle cx="48" cy="30" r="10" fill="#FFFFFF" fillOpacity="0.9" stroke="#3C3C3B" strokeWidth="1.5" />
                <line x1="38" y1="30" x2="58" y2="30" stroke="#3C3C3B" strokeWidth="1.5" />
                <circle cx="48" cy="30" r="3.2" fill="#ECECE8" stroke="#3C3C3B" strokeWidth="1.2" />
              </svg>
              <div className="mt-1.5 flex items-center gap-1.5 font-mono-num text-[10px] font-bold">
                <span className="rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[var(--pr-accent-emerald-text)]">
                  1
                </span>
                <span className="rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 text-[var(--pr-accent-crimson-text)]">
                  1
                </span>
              </div>
            </div>

            <HudCard
              ownerBadge={defenderOwnerBadge}
              roleTag={t('playerArena.field.targetChip')}
              emptyLabel={t('playerArena.field.emptyTargetLabel')}
              pokemon={p.defender}
              species={p.defenderSpecies}
              allSpecies={allSpecies}
              derived={p.defenderDerived}
              ignoredPain={p.defenderIgnoredPain}
              transform={p.battlefield.defenderTransform}
              modifiers={p.arena.defenderModifiers}
              data={p.data}
              hideNumbers={isEnemyDetailsHiddenForRef(p.defenderRefId, p.defender)}
              isActiveTurn={Boolean(
                turnTracker?.active &&
                  p.defenderRefId &&
                  turnTracker.activeTurnRefId === p.defenderRefId &&
                  (p.defender?.currentHp ?? 0) > 0,
              )}
            />
          </div>
        </section>
      )}
    </>
  );
}

export function BattlefieldDialogueBox({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const {
    setHitExceptionsOpenScope,
    isAddingCaught,
    openHistoryDialog,
    handleAddCaughtClick,
    controlsAttacker,
    hitExceptionsScopeKey,
    showHitExceptions,
    hit,
    canApplyDamage,
    canApplyEffects,
    isSelectedMoveNeverMiss,
    message,
    allBatchReactions,
    primaryWaitingReaction,
    showGlobalReactionButtons,
    hasParallelReactionSummary,
    resolvedBatchReactionsCount,
    isSupportOrZeroPowerMove,
  } = ctx;

  const catcherPlayerId =
    typeof p.captureResult?.catcherPlayerId === 'string' &&
    p.captureResult.catcherPlayerId.trim().length > 0
      ? p.captureResult.catcherPlayerId.trim()
      : null;
  const canClaimCaught =
    p.captureResult?.outcome === 'caught' &&
    Boolean(p.captureResult.caughtPokemon) &&
    (!p.isLive ||
      Boolean(p.isRoomMaster) ||
      !catcherPlayerId ||
      catcherPlayerId === p.roomPlayerId);

  // Fascia centrale: box di dialogo
  return (
    <section
        aria-label={t('playerArena.dialogue.sectionAria')}
        className="pr-card-editorial border-2 border-[var(--pr-border-strong)]"
      >
        <div className="p-4">
          <p
            aria-live="polite"
            className="min-h-[3rem] text-base font-medium leading-snug text-[var(--pr-text)]"
          >
            {message}
          </p>
          {p.ballFetchMsg &&
            p.captureResult &&
            !p.captureResult.caughtPokemon && (
              <div
                role="status"
                className="mt-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)]"
              >
                🎾 {p.ballFetchMsg.replace(/^[🐾🎾]\s*/u, '')}
              </div>
            )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {showGlobalReactionButtons && (
              <>
                <button
                  type="button"
                  disabled={isSelectedMoveNeverMiss}
                  onClick={() => p.onReaction('evasion')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] px-3 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <D6SuccessIcon size={14} className="shrink-0" />
                  {t('playerArena.dialogue.dodgeButton')}
                </button>
                {p.hasClashMove && (
                  <button
                    type="button"
                    disabled={isSelectedMoveNeverMiss}
                    onClick={() => p.onReaction('clash')}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] px-3 text-xs font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <D6SuccessIcon size={14} className="shrink-0" />
                    {t('playerArena.dialogue.clashButton')}
                  </button>
                )}
              </>
            )}
            {hasParallelReactionSummary ? (
              <div
                role="status"
                aria-label={t('playerArena.dialogue.reactionsSummaryAria')}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-text)]"
              >
                <span className="font-extrabold text-[var(--pr-accent-gold-text)]">
                  {t('playerArena.dialogue.reactionsSummaryPrefix')}{' '}
                  <span className="font-mono-num">
                    {resolvedBatchReactionsCount}/{allBatchReactions.length}
                  </span>{' '}
                  {t('playerArena.dialogue.reactionsResolvedSuffix')}
                </span>
                {allBatchReactions.map((pr) => {
                  const chip = getReactionChipMeta(pr, lang);
                  return (
                    <span
                      key={`chip-${pr.id}`}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${chip.className}`}
                    >
                      {chip.text}
                    </span>
                  );
                })}
              </div>
            ) : (
              primaryWaitingReaction && (
                <span
                  role="status"
                  className="inline-flex min-h-10 items-center rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 text-xs font-semibold text-[var(--pr-accent-gold-text)]"
                >
                  {t('playerArena.dialogue.waitingReaction', {
                    owner:
                      primaryWaitingReaction.permission.waitingForLabel ||
                      t('playerArena.shell.defenderFallback'),
                    defender: primaryWaitingReaction.prompt.defenderName,
                  })}
                </span>
              )
            )}
            {hit &&
              controlsAttacker &&
              (p.onResolveHitOneTap ? (
              <>
                {p.hitResolved ? (
                  <div className="inline-flex flex-wrap items-center gap-2">
                    <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] px-3 text-xs font-extrabold text-[var(--pr-accent-emerald-text)]">
                      {t('playerArena.dialogue.hitResolved')}
                    </span>
                    {p.onUnlockHitResolved && (
                      <button
                        type="button"
                        onClick={p.onUnlockHitResolved}
                        className="min-h-9 px-1.5 text-xs font-semibold text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                      >
                        {t('playerArena.dialogue.unlockHitResolved')}
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={p.reactionResult?.succeeded ?? false}
                    onClick={p.onResolveHitOneTap}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-extrabold shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                      isSupportOrZeroPowerMove
                        ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                        : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                    }`}
                  >
                    <D6SuccessIcon size={14} className="shrink-0" />
                    {p.reactionResult?.succeeded
                      ? t('playerArena.dialogue.attackAvoidedByReaction')
                      : isSupportOrZeroPowerMove
                        ? t('playerArena.dialogue.resolveMove')
                        : t('playerArena.dialogue.resolveHit')}
                  </button>
                )}
                {p.hitChecklist && p.onChangeHitChecklist && (
                  <button
                    type="button"
                    onClick={() =>
                      setHitExceptionsOpenScope((prev) =>
                        prev === hitExceptionsScopeKey
                          ? null
                          : hitExceptionsScopeKey,
                      )
                    }
                    aria-expanded={showHitExceptions}
                    className="pr-btn-secondary min-h-10 px-2.5 py-1.5 text-xs"
                  >
                    {t('playerArena.dialogue.exceptionsButton')}{' '}
                    {showHitExceptions ? '▴' : '▾'}
                  </button>
                )}
              </>
            ) : (
              <>
                {canApplyDamage && p.damageResult && (
                  <button
                    type="button"
                    onClick={p.onApplyDamage}
                    className="pr-btn-primary min-h-10 px-3 py-1.5 text-xs"
                  >
                    {t('playerArena.dialogue.applyDamagePrefix')}{' '}
                    <span className="font-mono-num">
                      {p.damageResult.finalDamage}
                    </span>{' '}
                    {t('playerArena.dialogue.applyDamageSuffix')}
                  </button>
                )}
                {canApplyEffects && (
                  <button
                    type="button"
                    onClick={p.onApplyEffects}
                    className="min-h-10 rounded-lg border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/18 px-3 text-xs font-extrabold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/28"
                  >
                    {t('playerArena.dialogue.applyEffects')}
                  </button>
                )}
              </>
            ))}
            {canClaimCaught && (
                <button
                  type="button"
                  disabled={isAddingCaught}
                  onClick={() => void handleAddCaughtClick()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <PokeballIcon size={14} className="shrink-0" />
                  {isAddingCaught
                    ? t('playerArena.dialogue.addingCaught')
                    : t('playerArena.dialogue.addToTeam')}
                </button>
              )}
            <button
              type="button"
              onClick={openHistoryDialog}
              className="pr-btn-secondary ml-auto min-h-10 px-3 py-1.5 text-xs"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              {t('playerArena.history.title')}
            </button>
          </div>

          {/* Mini-Checklist Eccezioni (chiusa di default) */}
          {hit &&
            controlsAttacker &&
            showHitExceptions &&
            p.hitChecklist &&
            p.onChangeHitChecklist && (
              <div className="pr-panel-inset mt-2.5 space-y-1.5 p-3 text-xs text-[var(--pr-text)]">
                <label className="flex min-h-6 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyDamageAndRecoil}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyDamageAndRecoil: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>{t('playerArena.dialogue.checklist.damageRecoil')}</span>
                </label>
                <label className="flex min-h-6 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyMoveEffectsAndChance}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyMoveEffectsAndChance: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>{t('playerArena.dialogue.checklist.moveEffects')}</span>
                </label>
                <label className="flex min-h-6 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyFieldDrainAndPivot}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyFieldDrainAndPivot: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>
                    {t('playerArena.dialogue.checklist.fieldDrainPivot')}
                  </span>
                </label>
                <label className="flex min-h-6 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.spendWillPoint}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        spendWillPoint: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>{t('playerArena.dialogue.checklist.spendWill')}</span>
                </label>
                <label className="flex min-h-6 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyContactAndBerries}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyContactAndBerries: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>
                    {t('playerArena.dialogue.checklist.contactBerries')}
                  </span>
                </label>
              </div>
            )}

          {/* Azioni manuali singole residue in dettaglio secondario */}
          {hit &&
            controlsAttacker &&
            p.onResolveHitOneTap &&
            (canApplyDamage || canApplyEffects) && (
              <details className="pr-panel-inset mt-2 px-3 py-1.5 text-xs text-[var(--pr-text-muted)]">
                <summary className="cursor-pointer font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                  {t('playerArena.dialogue.manualActionsTitle')}
                </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2 pb-1">
                  {canApplyDamage && p.damageResult && (
                    <button
                      type="button"
                      onClick={p.onApplyDamage}
                      className="pr-btn-primary min-h-9 px-3 py-1 text-xs"
                    >
                      {t('playerArena.dialogue.applyOnlyDamage', {
                        damage: p.damageResult.finalDamage,
                      })}
                    </button>
                  )}
                  {canApplyEffects && (
                    <button
                      type="button"
                      onClick={p.onApplyEffects}
                      className="min-h-9 rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/16 px-3 text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/24"
                    >
                      {t('playerArena.dialogue.applyOnlyEffects')}
                    </button>
                  )}
                </div>
              </details>
            )}
          {p.addedCaughtMsg && (
            <div
              role="status"
              className={`mt-2.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                p.addedCaughtDestination === 'sent_to_pc'
                  ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                  : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
              }`}
            >
              {p.addedCaughtMsg}
            </div>
          )}
        </div>
      </section>
  );
}
