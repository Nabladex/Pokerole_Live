import type { MasterActionRequest } from '../../types';
import {
  ALL_SKILL_LABELS,
  ARENA_REACTION_LABELS,
  ATTRIBUTE_OR_TRAIT_OPTIONS,
  ITEM_OR_REST_LABELS,
  SWITCH_POKEMON_LABELS,
} from './constants';

export function hpFillColor(pct: number): string {
  if (pct > 50) return 'var(--pr-hp-high)';
  if (pct > 20) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

export function formatMasterRequestSummary(req: MasterActionRequest): string {
  const subj = req.subject === 'trainer' ? 'Allenatore' : 'Pokémon';
  if (req.kind === 'skill_check') {
    const attrLabel = req.attribute
      ? (ATTRIBUTE_OR_TRAIT_OPTIONS.find((a) => a.key === req.attribute)?.label ??
        req.attribute)
      : '';
    const skillLabel = req.skill ? ALL_SKILL_LABELS[req.skill] ?? req.skill : '';
    const combo = [attrLabel, skillLabel].filter(Boolean).join(' + ') || 'Prova';
    const mod =
      req.modifier && req.modifier !== 0
        ? ` (${req.modifier > 0 ? `+${req.modifier}` : req.modifier})`
        : '';
    const opp = req.opposed
      ? ` • Contrapposta${req.opposedLabel ? `: ${req.opposedLabel}` : ''}`
      : '';
    return `Tiro ${subj}: ${combo}${mod}${opp}`;
  }
  if (req.kind === 'arena_reaction') {
    return `Arena (${subj}): ${ARENA_REACTION_LABELS[req.reaction]}`;
  }
  if (req.kind === 'item_or_rest') {
    return `Oggetto/Cura (${subj}): ${ITEM_OR_REST_LABELS[req.action]}`;
  }
  return `Squadra (${subj}): ${SWITCH_POKEMON_LABELS[req.action]}`;
}
