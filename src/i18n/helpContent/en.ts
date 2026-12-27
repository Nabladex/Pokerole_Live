import { RANK_ORDER } from '../../engine';
import { getLocalizedRankLabel } from '../index';
import type { HelpContentBundle } from './types';

export const enHelpContent: HelpContentBundle = {
  cheatSections: [
    {
      id: 'checks',
      label: 'Checks & Pain',
      shortLabel: 'Checks',
      entries: [
        {
          iconKind: 'd6',
          title: 'Check Difficulty (1–5+ successes)',
          tag: 'd6 • 4+ = success',
          text: 'Roll Attribute + Skill (+ any bonuses or penalties). Each die showing 4, 5, or 6 counts as 1 success.',
          bullets: [
            '1 success: Easy / routine task',
            '2 successes: Moderate / standard',
            '3 successes: Hard / risky',
            '4 successes: Extreme / heroic',
            '5+ successes: Legendary / nearly impossible',
          ],
        },
        {
          iconKind: 'hp',
          title: 'Pain Penalization',
          tag: 'Remaining HP',
          text: 'When a Pokémon or Trainer suffers heavy injuries, successes are removed from action rolls (you may ignore the penalty by spending up to 3 Will Points, 1 WP per removed success):',
          bullets: [
            '≤ ½ Max HP: −1 success removed (Mild Pain)',
            '1 HP remaining: −3 successes removed (Critical Injury)',
            '0 HP: Fainted / KO (cannot act)',
          ],
        },
        {
          iconKind: 'will',
          title: 'Spending Will Points (WP)',
          tag: 'Will',
          text: 'You can spend 1 WP to gain 1 automatic success or to resist mental effects and statuses that require it. Some abilities or moves require spending 1 WP to activate.',
        },
        {
          iconKind: 'd6',
          title: 'Multiple Actions per Round',
          tag: '1–5 successes',
          text: 'You may take up to 5 actions in the same round: required successes increase from 1 to 5 (1st action: 1 success, 2nd: 2 successes, …, 5th: 5 successes). Dodge and Clash are exempt from Multiple Action difficulty (they only use the attacker’s net successes), while Reaction Moves follow it normally.',
        },
      ],
    },
    {
      id: 'statuses',
      label: 'Status Ailments',
      shortLabel: 'Statuses',
      entries: [
        {
          iconKind: 'status-burn',
          title: 'Burn 1 / 2 / 3',
          tag: 'Persistent',
          text: 'Deals damage when applied and at the end of each round (ignores defenses): 1st degree = 1 Damage; 2nd degree = 2 Lethal Damage; 3rd degree = 3 Lethal Damage (+1 damage for each subsequent round).',
        },
        {
          iconKind: 'status-paralysis',
          title: 'Paralysis',
          tag: 'Persistent',
          text: '−2 Dexterity (minimum 0) for 12 hours. At 0 Dexterity the Pokémon is narratively immobilized, but as long as it has a dice pool it can still take actions.',
        },
        {
          iconKind: 'status-poison',
          title: 'Poison / Badly Poisoned',
          tag: 'Persistent',
          text: 'Poison deals 2 Damage when applied and at the end of each round (ignores defenses). Badly Poisoned deals 2 Lethal Damage when applied and at the end of each round, increasing by +1 for each round it remains uncured.',
        },
        {
          iconKind: 'status-sleep',
          title: 'Sleep',
          tag: 'Persistent',
          text: 'The target cannot act or dodge. At the start of its turn, it rolls Insight as an Action: it wakes up after accumulating 5 total successes.',
        },
        {
          iconKind: 'status-confusion',
          title: 'Confusion',
          tag: 'Volatile',
          text: 'Removes successes from rolls based on Rank (−1 Starter–Standard, −2 Advanced–Ace, −3 Master+). If the action fails, the target takes 1 Damage.',
        },
        {
          iconKind: 'status-frozen',
          title: 'Frozen',
          tag: 'Persistent',
          text: 'Traps the target in a block of ice with 5 HP, 2 Defense, and 2 Special Defense: it breaks when hit by Moves or instantly from any Move super effective against Ice.',
        },
        {
          iconKind: 'status-flinch',
          title: 'Flinch',
          tag: 'Volatile',
          text: 'The target loses its next action in that round if it has not acted yet.',
        },
        {
          iconKind: 'status-trapped',
          title: 'Trapped',
          tag: 'Volatile',
          text: 'Prevents fleeing and voluntary switching while the hold or technique lasts; often deals 1 damage at the end of the round.',
        },
      ],
    },
    {
      id: 'combat',
      label: 'Battle & Maneuvers',
      shortLabel: 'Battle',
      entries: [
        {
          iconKind: 'move-physical',
          title: 'Accuracy Roll',
          tag: 'Attack',
          text: 'Roll the move’s Attribute + listed Skill (e.g. Strength + Brawl). Extra successes beyond required Accuracy help overcome defense.',
        },
        {
          iconKind: 'move-support',
          title: 'Dodge vs Clash',
          tag: 'Reaction',
          text: 'Dodge: Dexterity + Evasion to avoid the hit completely. Clash: Strength + Clash (physical attacks) or Special + Clash (special attacks) to deflect or block the hit.',
        },
        {
          iconKind: 'move-special',
          title: 'Damage, STAB, Critical Hit & 0 Successes',
          tag: 'Damage Calc',
          text: 'Damage Pool = Strength/Special + Move Power (+1 STAB if matching type) − target’s Defense/Sp. Defense.',
          bullets: [
            'Critical Hit: +2 damage dice (or move/ability bonus)',
            'Super Effective: +1 extra damage (or +2 for double weakness) added after the roll, not extra dice',
            '0 Successes Rule: a hit that lands always deals at least 1 minimum damage (unless immune).',
          ],
        },
        {
          iconKind: 'contest-tough',
          title: 'Neutral Battle Maneuvers',
          tag: 'Tactical actions',
          text: 'Usable in the Arena even without offensive moves:',
          bullets: [
            'Help: grants +1d6 or support to an ally',
            'Take Cover: improves cover against incoming attacks',
            'Grapple: restrains the target and sets up follow-up actions',
            'Disarm: knocks away the target’s held item',
            'Shove: pushes the opponent or disrupts positioning',
            'Shield Ally: absorb an attack aimed at a nearby ally',
            'Stabilize: stops a 0 HP Pokémon from worsening',
          ],
        },
      ],
    },
    {
      id: 'capture',
      label: 'Capture & Poké Balls',
      shortLabel: 'Capture',
      entries: [
        {
          iconKind: 'pokeball',
          title: 'Throw Roll',
          tag: 'Base',
          text: 'Dexterity/Strength + Throw (use the higher value). The target must be hit by the throw to trigger the Ball’s seal roll.',
        },
        {
          iconKind: 'hp',
          title: 'HP Bonus & Status Bonus',
          tag: 'Modifiers',
          text: 'Modifiers stack to increase successes or lower the wild Pokémon’s resistance:',
          bullets: [
            '≤ ½ Max HP: +1 capture bonus',
            '1 HP remaining: +2 capture bonus',
            'Active Status Ailment: +1 for each active status ailment',
          ],
        },
        {
          title: 'Critical Failure',
          tag: 'Risk',
          text: 'On a critical failure (3 fewer successes than required), the Pokémon breaks free and the Poké Ball becomes unusable (it may also cause the Pokémon to flee or turn hostile).',
        },
        {
          iconKind: 'pokeball',
          title: 'Main Poké Balls & Environment',
          tag: 'Summary',
          text: 'Choose the right Ball for the situation to maximize your bonus:',
          bullets: [
            'Poké Ball: 4-dice seal',
            'Great Ball: 6-dice seal',
            'Ultra Ball: 8-dice seal',
            'Dive Ball / Net Ball: bonus in water or against Bug/Water',
            'Dusk Ball: bonus at night or in caves',
            'Quick Ball: strong bonus on round 1 of an encounter',
            'Repeat Ball / Timer Ball: bonus for an already-caught species or a long battle',
          ],
        },
      ],
    },
    {
      id: 'weather_ranks',
      label: 'Weather, Terrains & 8 Ranks',
      shortLabel: 'Weather/Ranks',
      entries: [
        {
          iconKind: 'contest-cool',
          title: 'Weather Conditions',
          tag: 'Field',
          text: 'Modify damage, Accuracy, or end-of-round effects for all Pokémon on the field:',
          bullets: [
            'Sunny: boosts Fire, weakens Water',
            'Rain: boosts Water, weakens Fire',
            'Sandstorm: damages non-Rock/Ground/Steel Pokémon at end of round',
            'Snow / Hail: favors Ice (Defense bonus or end-of-round damage)',
          ],
        },
        {
          iconKind: 'contest-clever',
          title: 'Terrains & Screens',
          tag: 'Area',
          text: 'Terrains boost specific types and protect grounded Pokémon (Grassy, Electric, Psychic, Misty). Screens (Reflect, Light Screen, Aurora Veil) reduce incoming damage while active.',
        },
        {
          iconKind: 'rank-master',
          title: 'The 8 Ranks of Pokérole 3.0',
          tag: 'Progression',
          text: 'The growth ladder for Trainers and Pokémon (from first journey to the League):',
          bullets: RANK_ORDER.map(
            (id, idx) => `${idx + 1}. ${getLocalizedRankLabel(id, 'en')}`,
          ),
        },
      ],
    },
  ],
  playerGuideGroups: [
    {
      heading: 'Team, Sheets & Progression',
      items: [
        {
          title: 'Team & PC Box',
          where:
            '"Team & Sheets" tab: manage your 6 active Pokémon, move between Box slots, and track HP/WP.',
          target: { kind: 'tab', tab: 'team' },
        },
        {
          title: 'Level Up, Evolutions & Vitamins',
          where:
            '"Team & Sheets" tab: open a Pokémon sheet for training, evolutions, and stat upgrades.',
          target: { kind: 'tab', tab: 'team' },
        },
        {
          title: 'Trainer Sheet, Badges & Ribbons',
          where:
            'Button with your name in the Navbar: edit Trainer details, rank, badges, and ribbons.',
          target: { kind: 'dialog', dialog: 'trainer' },
        },
        {
          title: 'Bag, Poké Mart & Crafting',
          where:
            '"Bag & Shop" button in the Navbar: use items, buy gear, and craft consumables.',
          target: { kind: 'dialog', dialog: 'shop' },
        },
      ],
    },
    {
      heading: 'Session, Battle & Live Tools',
      items: [
        {
          title: 'Checks & Opposed Rolls',
          where:
            '"Checks" button in the Navbar: roll standard, extended, or opposed skill checks.',
          target: { kind: 'dialog', dialog: 'checks' },
        },
        {
          title: 'Arena & Live Reactions',
          where:
            '"Arena" tab: a pulsing red dot indicates an active battle. When idle, you will see no battle in progress; as soon as the Master starts a clash, you can deploy your Pokémon, pick moves, and respond to Live Dodge/Clash prompts.',
          target: { kind: 'tab', tab: 'arena' },
        },
        {
          title: 'Pokémon Contests',
          where:
            '"Contests" tab: participate in performance rounds, appeal categories, and Live scoring.',
          target: { kind: 'tab', tab: 'contest' },
        },
        {
          title: 'Pokédex & Shared Journal',
          where:
            '"Pokédex" and "Journal" buttons in the Navbar: browse caught species and campaign objectives.',
          target: { kind: 'dialog', dialog: 'pokedex' },
        },
        {
          title: 'Multiplayer Live Room',
          where:
            '"Live Room" button in the Navbar: join with the Master’s room code or inspect connected participants.',
          target: { kind: 'dialog', dialog: 'room' },
        },
      ],
    },
  ],
  masterGuideGroups: [
    {
      heading: '1. Before the Session',
      items: [
        {
          title: 'Create or Manage a Live Room',
          where:
            '"Live Room" button in the Navbar: generate a room code and monitor the party.',
          target: { kind: 'dialog', dialog: 'room' },
        },
        {
          title: 'Prepare Objectives & Campaign Notes',
          where:
            '"Journal" button in the Navbar: set quests, notes, and the shared campaign board.',
          target: { kind: 'dialog', dialog: 'journal' },
        },
        {
          title: 'Review Teams and Players',
          where:
            '"Master Panel" tab (Players section): inspect Trainer sheets, Pokémon, and badges.',
          target: { kind: 'tab', tab: 'master', masterSection: 'players' },
        },
      ],
    },
    {
      heading: '2. Exploration & Campaign',
      items: [
        {
          title: 'Scene Clock, Day & Environment',
          where:
            '"Master Panel" tab (Scene section): advance day/night cycles and daily ability reminders.',
          target: { kind: 'tab', tab: 'master', masterSection: 'scene' },
        },
        {
          title: 'Request Checks & Extended Checks',
          where:
            '"Checks" button or "Master Panel" (Checks section): launch group skill challenges.',
          target: { kind: 'dialog', dialog: 'checks' },
        },
        {
          title: 'Generate Wild / NPC Encounters',
          where:
            '"Master Panel" tab (Encounters section): generate foes and send them straight to the Arena.',
          target: { kind: 'tab', tab: 'master', masterSection: 'encounters' },
        },
        {
          title: 'Pokémon Contests',
          where:
            '"Contests" tab: manage contest category, rounds, and judges for performances.',
          target: { kind: 'tab', tab: 'contest' },
        },
      ],
    },
    {
      heading: '3. In Combat',
      items: [
        {
          title: 'Run Arena, Turns & Reactions',
          where:
            '"Arena" tab: pulsing red dot when a battle is active. Start in 1 click (1v1, 2v2/Horde, Free Arena) or send wild/NPC foes from the Master Panel to activate it automatically. Wrap up cleanly with Reset Encounter, Award Rewards & End Battle, or Clear Arena after Fleeing.',
          target: { kind: 'tab', tab: 'arena' },
        },
        {
          title: 'Quick Requests (Items/Heal/Switch)',
          where:
            '"Master Panel" tab (Live Actions section): send targeted prompts to players.',
          target: { kind: 'tab', tab: 'master', masterSection: 'requests' },
        },
      ],
    },
    {
      heading: '4. End of Battle & End of Session',
      items: [
        {
          title: 'Award XP, Rewards & Pokémon',
          where:
            '"Master Panel" tab (Rewards section): grant Pokémon, items, or rest recovery.',
          target: { kind: 'tab', tab: 'master', masterSection: 'rewards' },
        },
        {
          title: 'Update Pokédex & Journal',
          where:
            '"Pokédex" and "Journal" buttons in the Navbar: mark progress and completed objectives.',
          target: { kind: 'dialog', dialog: 'journal' },
        },
      ],
    },
  ],
};
