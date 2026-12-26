import { describe, expect, it } from 'vitest';
import type { MoveData, PokemonInstance } from '../../types';
import {
  getMoveMultiTargetBadge,
  resolveItemStatusIconId,
  resolvePlayerViewOwnerBadge,
} from './helpers';

function makeMove(overrides: Partial<MoveData>): MoveData {
  return {
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

describe('playerArena canonical helpers', () => {
  describe('resolveItemStatusIconId', () => {
    it('resolves canonical StatusAilmentId directly from curesStatuses without inspecting effectIt', () => {
      expect(resolveItemStatusIconId({ curesStatuses: ['burn1', 'burn2'] })).toBe(
        'burn1',
      );
      expect(resolveItemStatusIconId({ curesStatuses: ['paralysis'] })).toBe(
        'paralysis',
      );
      expect(resolveItemStatusIconId({ curesStatuses: ['poison'] })).toBe(
        'poison',
      );
      expect(resolveItemStatusIconId({ curesStatuses: 'all' })).toBe(
        'confusion',
      );
      expect(resolveItemStatusIconId({})).toBeNull();
      expect(resolveItemStatusIconId({ curesStatuses: [] })).toBeNull();
    });
  });

  describe('getMoveMultiTargetBadge', () => {
    it('classifies redirection and ally-shield moves by canonical move ID regardless of localized nameIt', () => {
      const followMe = getMoveMultiTargetBadge(
        makeMove({ id: 'follow-me', nameIt: 'Follow Me (EN)' }),
      );
      expect(followMe?.label).toContain('Attira attacchi');

      const sonoqui = getMoveMultiTargetBadge(
        makeMove({ id: 'sonoqui', nameIt: 'Localized Name' }),
      );
      expect(sonoqui?.label).toContain('Attira attacchi');

      const ragePowder = getMoveMultiTargetBadge(
        makeMove({ id: 'polverabbia', nameIt: 'Rage Powder (EN)' }),
      );
      expect(ragePowder?.label).toContain('Attira attacchi');

      const bodyguard = getMoveMultiTargetBadge(
        makeMove({ id: 'bodyguard', nameIt: 'Bodyguard (EN)' }),
      );
      expect(bodyguard?.label).toContain('Scudo Alleato');

      const fakeNamedMove = getMoveMultiTargetBadge(
        makeMove({ id: 'custom-move', nameIt: 'Sonoqui finto' }),
      );
      expect(fakeNamedMove).toBeNull();
    });
  });

  describe('resolvePlayerViewOwnerBadge', () => {
    it('determines wild badge strictly from canonical group.key instead of Italian label text', () => {
      const dummyPokemon = {} as PokemonInstance;
      const wildGroup = {
        key: 'wild',
        label: 'Wild',
        items: [{ refId: 'wild:1', pokemon: dummyPokemon }],
      };
      const trainerNamedSelvatico = {
        key: 'player:p1',
        label: 'Selvatico',
        items: [{ refId: 'player:p1:1', pokemon: dummyPokemon }],
      };

      expect(resolvePlayerViewOwnerBadge('wild:1', [wildGroup]).kind).toBe(
        'wild',
      );
      expect(
        resolvePlayerViewOwnerBadge('player:p1:1', [trainerNamedSelvatico]).kind,
      ).toBe('trainer');
    });
  });
});
