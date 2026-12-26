import type { HelpCheatSection, HelpNavTarget } from '../../components/helpEvents';

export type CheatEntryIconKind =
  | 'd6'
  | 'hp'
  | 'will'
  | 'status-burn'
  | 'status-paralysis'
  | 'status-poison'
  | 'status-sleep'
  | 'status-confusion'
  | 'status-frozen'
  | 'status-flinch'
  | 'status-trapped'
  | 'move-physical'
  | 'move-support'
  | 'move-special'
  | 'contest-tough'
  | 'contest-cool'
  | 'contest-clever'
  | 'pokeball'
  | 'rank-master';

export interface CheatEntry {
  iconKind?: CheatEntryIconKind;
  title: string;
  tag?: string;
  text: string;
  bullets?: string[];
}

export interface CheatSectionContent {
  id: HelpCheatSection;
  label: string;
  shortLabel: string;
  entries: CheatEntry[];
}

export interface GuideItem {
  title: string;
  where: string;
  target: HelpNavTarget;
}

export interface GuideGroup {
  heading: string;
  items: GuideItem[];
}

export interface HelpContentBundle {
  cheatSections: CheatSectionContent[];
  playerGuideGroups: GuideGroup[];
  masterGuideGroups: GuideGroup[];
}
