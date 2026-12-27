import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
    ) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import { LiveRoomDialog } from './LiveRoomDialog';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';

interface ParsedInput {
  id: string;
  ariaInvalid: string | undefined;
  ariaDescribedby: string | undefined;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAttr(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\b${escapeRegExp(name)}="([^"]*)"`));
  return match?.[1];
}

function extractTrainerNameInputs(html: string): ParsedInput[] {
  const inputs: ParsedInput[] = [];
  const regex = /<input\b[^>]*>/g;
  let match: RegExpExecArray | null = regex.exec(html);
  while (match) {
    const tag = match[0];
    const ariaInvalid = getAttr(tag, 'aria-invalid');
    if (ariaInvalid !== undefined) {
      inputs.push({
        id: getAttr(tag, 'id') ?? '',
        ariaInvalid,
        ariaDescribedby: getAttr(tag, 'aria-describedby'),
      });
    }
    match = regex.exec(html);
  }
  return inputs;
}

function extractParagraphTextById(html: string, id: string): string | null {
  const match = html.match(
    new RegExp(`<p\\b[^>]*\\bid="${escapeRegExp(id)}"[^>]*>([\\s\\S]*?)</p>`),
  );
  return match ? match[1].trim() : null;
}

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

afterEach(() => {
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

describe('LiveRoomDialog WCAG 2.2 SC 3.3.1 & SC 1.3.1 — invalid trainer name error hints', () => {
  it('links both master and join trainer name inputs to their validation hint paragraphs when invalid', () => {
    useGameStore.setState({
      trainer: {
        ...initialGameState.trainer,
        name: 'Allenatore',
      },
      roomDialogIntent: null,
    });
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
    });

    const html = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );

    const inputs = extractTrainerNameInputs(html);
    expect(inputs).toHaveLength(2);

    const [masterInput, joinInput] = inputs;
    expect(masterInput.id).not.toBe('');
    expect(joinInput.id).not.toBe('');
    expect(masterInput.id).not.toBe(joinInput.id);

    for (const input of [masterInput, joinInput]) {
      const expectedErrorId = `${input.id}-error`;
      expect(input.ariaInvalid).toBe('true');
      expect(input.ariaDescribedby).toBe(expectedErrorId);

      const hintText = extractParagraphTextById(html, expectedErrorId);
      expect(hintText).not.toBeNull();
      expect(hintText!.length).toBeGreaterThan(0);
    }
  });

  it('omits aria-describedby and error hint paragraphs for both inputs when trainer name is valid', () => {
    useGameStore.setState({
      trainer: {
        ...initialGameState.trainer,
        name: 'Rosso',
      },
      roomDialogIntent: null,
    });
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
    });

    const html = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );

    const inputs = extractTrainerNameInputs(html);
    expect(inputs).toHaveLength(2);

    for (const input of inputs) {
      const expectedErrorId = `${input.id}-error`;
      expect(input.id).not.toBe('');
      expect(input.ariaInvalid).toBe('false');
      expect(input.ariaDescribedby).toBeUndefined();
      expect(extractParagraphTextById(html, expectedErrorId)).toBeNull();
    }
  });
});
