import { describe, expect, it } from 'vitest';
import liveRoomDialogSource from './LiveRoomDialog.tsx?raw';
import masterItemRestDialogSource from './MasterItemRestDialog.tsx?raw';
import shopBagDialogSource from './ShopBagDialog.tsx?raw';
import skillCheckDialogSource from './SkillCheckDialog.tsx?raw';
import trainerDialogSource from './TrainerDialog.tsx?raw';
import addPokemonModalSource from './team/AddPokemonModal.tsx?raw';
import evolutionModalSource from './team/EvolutionModal.tsx?raw';
import manageMovesModalSource from './team/ManageMovesModal.tsx?raw';
import { useRoomStore } from '../store/useRoomStore';

function extractDialogOpeningTags(source: string): string[] {
  const tags: string[] = [];
  const startRegex = /<dialog\b/g;
  let match: RegExpExecArray | null;
  while ((match = startRegex.exec(source)) !== null) {
    let i = match.index + match[0].length;
    let braceDepth = 0;
    let quote: string | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(match.index, i + 1));
        break;
      }
      i += 1;
    }
  }
  return tags;
}

describe('Modal <dialog> backdrop click dismissal', () => {
  const modalCases: Array<{
    name: string;
    source: string;
    expectedPattern: RegExp;
  }> = [
    {
      name: 'LiveRoomDialog',
      source: liveRoomDialogSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*handleClose\(\);\s*\}\}/,
    },
    {
      name: 'TrainerDialog',
      source: trainerDialogSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*onClose\(\);\s*\}\}/,
    },
    {
      name: 'ShopBagDialog',
      source: shopBagDialogSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*onClose\(\);\s*\}\}/,
    },
    {
      name: 'SkillCheckDialog',
      source: skillCheckDialogSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*onClose\(\);\s*\}\}/,
    },
    {
      name: 'MasterItemRestDialog',
      source: masterItemRestDialogSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(!busy\s*&&\s*e\.target\s*===\s*e\.currentTarget\)\s*onClose\(\);\s*\}\}/,
    },
    {
      name: 'AddPokemonModal',
      source: addPokemonModalSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*setAddModalOpen\(false\);\s*\}\}/,
    },
    {
      name: 'ManageMovesModal',
      source: manageMovesModalSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*setMovesModalOpen\(false\);\s*\}\}/,
    },
    {
      name: 'EvolutionModal',
      source: evolutionModalSource,
      expectedPattern:
        /onClick=\{\(e\)\s*=>\s*\{\s*if\s*\(!evolveBusy\s*&&\s*e\.target\s*===\s*e\.currentTarget\)\s*\{\s*setEvolveModalOpen\(false\);\s*\}\s*\}\}/,
    },
  ];

  for (const { name, source, expectedPattern } of modalCases) {
    it(`${name} binds backdrop click dismissal on its <dialog> element`, () => {
      const dialogTags = extractDialogOpeningTags(source);
      expect(dialogTags.length).toBeGreaterThan(0);
      expect(dialogTags.some((tag) => expectedPattern.test(tag))).toBe(true);
    });
  }
});

describe('LiveRoomDialog stale error clearing', () => {
  it('calls clearError() and clearPendingNameConflict() inside handleClose', () => {
    const handleCloseMatch = liveRoomDialogSource.match(
      /const handleClose = \(\) => \{[\s\S]*?\};/,
    );
    expect(handleCloseMatch).not.toBeNull();
    const body = handleCloseMatch?.[0] ?? '';
    expect(body).toContain('clearError()');
    expect(body).toContain('clearPendingNameConflict()');
    expect(body).toContain('onClose()');
  });

  it('useRoomStore.clearError resets errorMessage to null', () => {
    useRoomStore.setState({ errorMessage: 'Stanza non trovata.' });
    expect(useRoomStore.getState().errorMessage).toBe('Stanza non trovata.');
    useRoomStore.getState().clearError();
    expect(useRoomStore.getState().errorMessage).toBeNull();
  });
});
