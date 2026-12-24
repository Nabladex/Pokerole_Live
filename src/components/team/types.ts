import type { GameData } from '../../hooks/useGameData';

export interface TeamTabProps {
  data: GameData;
}

export type TeamSubTabId = 'squadra' | 'box' | 'uova' | 'compagni';

export interface CorebookStatRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  bonus?: number;
  helperText?: string;
  icon?: React.ReactNode;
  canIncrement: boolean;
  onIncrement: () => void;
  onDecrement: () => void;
  onSelect?: (nextValue: number) => void;
}

