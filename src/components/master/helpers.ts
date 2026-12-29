import { getLanguage, translate, type AppLanguage } from '../../i18n';
import type { MasterActionRequest } from '../../types';
import {
  getLocalizedAllSkillLabels,
  getLocalizedArenaReactionLabel,
  getLocalizedAttributeOrTraitOptions,
  getLocalizedItemOrRestLabel,
  getLocalizedSwitchPokemonLabel,
} from './constants';

export function hpFillColor(pct: number): string {
  if (pct > 50) return 'var(--pr-hp-high)';
  if (pct > 20) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

export function formatMasterRequestSummary(
  req: MasterActionRequest,
  lang: AppLanguage = getLanguage(),
): string {
  const subj = translate(
    req.subject === 'trainer'
      ? 'master.toolkit.subject.trainer'
      : 'master.toolkit.subject.pokemon',
    undefined,
    lang,
  );
  if (req.kind === 'skill_check') {
    const attributeOptions = getLocalizedAttributeOrTraitOptions(lang);
    const allSkillLabels = getLocalizedAllSkillLabels(lang);
    const attrLabel = req.attribute
      ? (attributeOptions.find((a) => a.key === req.attribute)?.label ??
        req.attribute)
      : '';
    const skillLabel = req.skill ? (allSkillLabels[req.skill] ?? req.skill) : '';
    const combo =
      [attrLabel, skillLabel].filter(Boolean).join(' + ') ||
      translate('master.toolkit.req.summary.checkFallback', undefined, lang);
    const mod =
      req.modifier && req.modifier !== 0
        ? ` (${req.modifier > 0 ? `+${req.modifier}` : req.modifier})`
        : '';
    const opp = req.opposed
      ? req.opposedLabel
        ? translate(
            'master.toolkit.req.summary.opposedWithLabel',
            { label: req.opposedLabel },
            lang,
          )
        : translate('master.toolkit.req.summary.opposed', undefined, lang)
      : '';
    return translate(
      'master.toolkit.req.summary.skillCheck',
      { subject: subj, combo, mod, opp },
      lang,
    );
  }
  if (req.kind === 'arena_reaction') {
    return translate(
      'master.toolkit.req.summary.arenaReaction',
      { subject: subj, label: getLocalizedArenaReactionLabel(req.reaction, lang) },
      lang,
    );
  }
  if (req.kind === 'item_or_rest') {
    return translate(
      'master.toolkit.req.summary.itemOrRest',
      { subject: subj, label: getLocalizedItemOrRestLabel(req.action, lang) },
      lang,
    );
  }
  return translate(
    'master.toolkit.req.summary.switchPokemon',
    { subject: subj, label: getLocalizedSwitchPokemonLabel(req.action, lang) },
    lang,
  );
}
