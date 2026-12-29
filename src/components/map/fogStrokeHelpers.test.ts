import { describe, expect, it } from 'vitest';
import {
  addFogStrokeCell,
  appendFogStrokeCell,
  applyFogPreviewToSet,
  createFogStroke,
  finalizeFogStrokePatch,
  forEachEffectiveFogCell,
  shouldResetFogStrokeOnToolOrRoleChange,
  startFogStroke,
} from './fogStrokeHelpers';

describe('fogStrokeHelpers', () => {
  it('buffers unique crossed cells per pointerId and deduplicates repeats', () => {
    const started = startFogStroke(7, 'cover', '0_0');
    expect(started.preview).toEqual({ mode: 'cover', keys: ['0_0'] });

    // Duplicate cell is ignored
    expect(appendFogStrokeCell(started.stroke, 7, '0_0')).toEqual({
      added: false,
      preview: null,
    });

    // Different pointerId is ignored
    expect(appendFogStrokeCell(started.stroke, 99, '1_0')).toEqual({
      added: false,
      preview: null,
    });

    // New cells on the active pointer are appended in order
    expect(appendFogStrokeCell(started.stroke, 7, '1_0')).toEqual({
      added: true,
      preview: { mode: 'cover', keys: ['0_0', '1_0'] },
    });
    expect(appendFogStrokeCell(started.stroke, 7, '2_0')).toEqual({
      added: true,
      preview: { mode: 'cover', keys: ['0_0', '1_0', '2_0'] },
    });
  });

  it('merges buffered preview into base fogSet and preserves reference identity when empty', () => {
    const base = new Set(['0_0', '1_0']);
    expect(applyFogPreviewToSet(base, null)).toBe(base);
    expect(applyFogPreviewToSet(base, { mode: 'cover', keys: [] })).toBe(base);

    const covered = applyFogPreviewToSet(base, {
      mode: 'cover',
      keys: ['1_0', '2_0'],
    });
    expect(Array.from(covered)).toEqual(['0_0', '1_0', '2_0']);

    const revealed = applyFogPreviewToSet(base, {
      mode: 'reveal',
      keys: ['0_0', '9_9'],
    });
    expect(Array.from(revealed)).toEqual(['1_0']);
  });

  it('computes minimal delta patches and returns null for no-op cover and reveal strokes', () => {
    const base = new Set(['0_0', '1_0']);

    // Cover stroke over already-covered cells with fogEnabled=true -> no-op
    expect(
      finalizeFogStrokePatch(
        { mode: 'cover', keys: new Set(['0_0', '1_0']) },
        base,
        true,
      ),
    ).toBeNull();

    // Cover stroke over already-covered cells when fogEnabled=false -> enables fog
    expect(
      finalizeFogStrokePatch(
        { mode: 'cover', keys: new Set(['0_0']) },
        base,
        false,
      ),
    ).toEqual({
      addKeys: [],
      removeKeys: [],
      fogEnabled: true,
    });

    // Cover stroke mixing existing and new cells -> emits only the new keys
    expect(
      finalizeFogStrokePatch(
        { mode: 'cover', keys: new Set(['0_0', '2_0', '3_0']) },
        base,
        true,
      ),
    ).toEqual({
      addKeys: ['2_0', '3_0'],
      removeKeys: [],
      fogEnabled: true,
    });

    // Reveal stroke over non-fogged cells -> no-op
    expect(
      finalizeFogStrokePatch(
        { mode: 'reveal', keys: new Set(['5_5', '6_6']) },
        base,
        true,
      ),
    ).toBeNull();

    // Reveal stroke mixing fogged and non-fogged cells -> emits only fogged keys
    expect(
      finalizeFogStrokePatch(
        { mode: 'reveal', keys: new Set(['1_0', '5_5']) },
        base,
        true,
      ),
    ).toEqual({
      addKeys: [],
      removeKeys: ['1_0'],
      fogEnabled: true,
    });

    // Reveal stroke when fogEnabled=false removes keys without unexpectedly enabling fog
    expect(
      finalizeFogStrokePatch(
        { mode: 'reveal', keys: new Set(['0_0']) },
        base,
        false,
      ),
    ).toEqual({
      addKeys: [],
      removeKeys: ['0_0'],
    });

    // Empty or null stroke -> no-op
    expect(finalizeFogStrokePatch(null, base, true)).toBeNull();
    expect(
      finalizeFogStrokePatch({ mode: 'cover', keys: new Set() }, base, false),
    ).toBeNull();
  });

  it('flags active fog strokes for reset when switching tools, losing master role, or disabling fog', () => {
    expect(shouldResetFogStrokeOnToolOrRoleChange('fog', true)).toBe(false);
    expect(shouldResetFogStrokeOnToolOrRoleChange('fog', true, true)).toBe(false);
    expect(shouldResetFogStrokeOnToolOrRoleChange('fog', true, false)).toBe(true);
    expect(shouldResetFogStrokeOnToolOrRoleChange('select', true)).toBe(true);
    expect(shouldResetFogStrokeOnToolOrRoleChange('ping', true)).toBe(true);
    expect(shouldResetFogStrokeOnToolOrRoleChange('fog', false)).toBe(true);
    expect(shouldResetFogStrokeOnToolOrRoleChange('fog', false, true)).toBe(true);
  });

  it('accumulates fog stroke cells incrementally without cloning baseFogSet', () => {
    const stroke = createFogStroke(5, 'cover', '0_0');
    expect(stroke.pointerId).toBe(5);
    expect(stroke.mode).toBe('cover');
    expect(Array.from(stroke.keys)).toEqual(['0_0']);

    // Ignores duplicates and wrong pointerId
    expect(addFogStrokeCell(stroke, 5, '0_0')).toBe(false);
    expect(addFogStrokeCell(stroke, 9, '1_0')).toBe(false);
    expect(addFogStrokeCell(null, 5, '1_0')).toBe(false);

    // Adds unique keys in-place
    expect(addFogStrokeCell(stroke, 5, '1_0')).toBe(true);
    expect(addFogStrokeCell(stroke, 5, '2_0')).toBe(true);
    expect(Array.from(stroke.keys)).toEqual(['0_0', '1_0', '2_0']);

    // Iterates effective fog cells for cover without double-visiting base cells
    const base = new Set(['0_0', '3_3']);
    const coveredVisited: string[] = [];
    forEachEffectiveFogCell(base, stroke, (key) => coveredVisited.push(key));
    expect(coveredVisited).toEqual(['0_0', '3_3', '1_0', '2_0']);

    // Iterates effective fog cells for reveal skipping revealed base cells
    const revealStroke = createFogStroke(6, 'reveal', '0_0');
    addFogStrokeCell(revealStroke, 6, '9_9');
    const revealedVisited: string[] = [];
    forEachEffectiveFogCell(base, revealStroke, (key) => revealedVisited.push(key));
    expect(revealedVisited).toEqual(['3_3']);

    // Null stroke visits base set directly
    const baseVisited: string[] = [];
    forEachEffectiveFogCell(base, null, (key) => baseVisited.push(key));
    expect(baseVisited).toEqual(['0_0', '3_3']);
  });
});
