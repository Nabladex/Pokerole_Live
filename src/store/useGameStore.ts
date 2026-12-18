import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_SCENE_CLOCK,
  applyNonStackingStatChange,
  applyRewardToTrainerAndTeam,
  createDefaultTurnTracker,
  normalizeSceneClock,
  normalizeTrainer,
  runPartyRest,
  type GroupRewardPayload,
} from '../engine';
import type {
  AppSavePayload,
  ArenaState,
  CombatLogEntry,
  MasterActionRequest,
  MasterActionRequestInput,
  MasterBattleOptions,
  DefenseRuleMode,
  DetailedStatModifiers,
  GroupRestMode,
  NpcTrainer,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
  SceneClock,
  StatModifiers,
  Trainer,
  TurnTrackerState,
  WeatherId,
} from '../types';
import {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  addCaughtOrObtainedPokemonToLists,
  completeMasterActionRequest,
  createMasterActionRequest,
  depositPokemonToPcBox,
  formatMasterRequestClosedLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestLog,
  normalizeArenaState,
  normalizeMasterBattleOptions,
  normalizePcBox,
  normalizePendingReaction,
  normalizeTurnTracker,
  removePokemonFromPcBox,
  swapTeamAndPcBoxPokemon,
  updatePokemonInPcBox,
  withdrawPokemonFromPcBox,
  type CaughtPokemonDestination,
} from '../services/roomHelpers';

export type AppTab = 'team' | 'arena' | 'master';
export type UiRole = 'player' | 'master';

/** Copia in memoria della sessione locale mentre si è dentro una Stanza Live. */
export interface LiveSessionBackup {
  team: PokemonInstance[];
  box: PokemonInstance[];
  selectedTeamId: string | null;
  trainer: Trainer;
  turnTracker?: TurnTrackerState;
  pendingReaction?: PendingReactionPrompt | null;
}

function createInitialTrainer(): Trainer {
  return normalizeTrainer({
    name: 'Alex',
    ageGroup: 'teen',
    rank: 'rookie',
    nature: 'Audace',
    concept: 'Allenatore Esploratore',
    dexterity: 2,
    strength: 2,
    vitality: 2,
    insight: 2,
    throwSkill: 2,
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 1,
      cute: 2,
      clever: 2,
    },
    skills: {
      throw: 2,
      alert: 2,
      athletic: 2,
      nature: 2,
      empathy: 2,
    },
    money: 2000,
    badges: 0,
  });
}

function createInitialTeam(): PokemonInstance[] {
  return [
    {
      instanceId: 'starter-bulbasaur',
      speciesId: 'bulbasaur',
      nickname: 'Bulbasaur',
      rank: 'rookie',
      abilityId: 'overgrow',
      nature: 'Calma',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 3,
        special: 3,
        insight: 2,
      },
      socialAttributes: {
        tough: 1,
        cool: 2,
        beauty: 1,
        cute: 1,
        clever: 2,
      },
      skills: {
        brawl: 2,
        channel: 2,
        nature: 2,
        athletic: 2,
        evasion: 2,
      },
      currentHp: 6,
      currentWill: 5,
      trainingPoints: 5,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle', 'growl', 'vine-whip', 'leech-seed'],
      statuses: [],
    },
    {
      instanceId: 'starter-pikachu',
      speciesId: 'pikachu',
      nickname: 'Sparky',
      rank: 'rookie',
      abilityId: 'static',
      nature: 'Allegra',
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 1,
        special: 3,
        insight: 2,
      },
      socialAttributes: {
        tough: 1,
        cool: 2,
        beauty: 1,
        cute: 2,
        clever: 1,
      },
      skills: {
        channel: 2,
        brawl: 2,
        evasion: 2,
        alert: 2,
        athletic: 2,
      },
      currentHp: 5,
      currentWill: 5,
      trainingPoints: 3,
      happiness: 3,
      loyalty: 3,
      knownMoveIds: ['thunder-shock', 'quick-attack', 'thunder-wave', 'growl'],
      statuses: [],
    },
  ];
}

function createInitialWildRoster(): PokemonInstance[] {
  return [
    {
      instanceId: 'wild-pidgey-initial',
      speciesId: 'pidgey',
      nickname: 'Pidgey Selvatico',
      rank: 'starter',
      abilityId: 'keen-eye',
      nature: 'Vivace',
      isWild: true,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 1,
        special: 1,
        insight: 1,
      },
      socialAttributes: {
        tough: 1,
        cool: 1,
        beauty: 1,
        cute: 1,
        clever: 1,
      },
      skills: {
        athletic: 1,
        evasion: 1,
        stealth: 1,
        alert: 1,
        brawl: 1,
      },
      currentHp: 4,
      currentWill: 4,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle', 'sand-attack'],
      statuses: [],
    },
  ];
}

function createInitialArena(): ArenaState {
  return {
    attackerId: 'starter-bulbasaur',
    defenderId: 'wild-pidgey-initial',
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    combatLog: [],
    turnTracker: createDefaultTurnTracker(1),
    pendingReaction: null,
    ...DEFAULT_MASTER_BATTLE_OPTIONS,
  };
}

interface GameStoreState {
  activeTab: AppTab;
  uiRole: UiRole | null;
  roomDialogOpen: boolean;
  liveBackup: LiveSessionBackup | null;
  defenseMode: DefenseRuleMode;
  weather: WeatherId;
  sceneClock: SceneClock;
  /** Richiesta attiva del Master (non persistita; sincronizzata dalla stanza). */
  activeMasterRequest: MasterActionRequest | null;
  trainer: Trainer;
  team: PokemonInstance[];
  box: PokemonInstance[];
  selectedTeamId: string | null;
  wildRoster: PokemonInstance[];
  npcRoster: NpcTrainer[];
  arena: ArenaState;

  setActiveTab: (tab: AppTab) => void;
  setUiRole: (role: UiRole) => void;
  setRoomDialogOpen: (open: boolean) => void;
  enterLiveSession: (params: {
    team: PokemonInstance[];
    pcBox?: PokemonInstance[];
    trainerName: string;
    trainerRank: Trainer['rank'];
    money?: number;
    inventory?: Record<string, number>;
    megaCharges?: number;
  }) => void;
  exitLiveSession: () => void;
  resetLocalSession: () => void;
  setDefenseMode: (mode: DefenseRuleMode) => void;
  setWeather: (weather: WeatherId) => void;
  updateSceneClock: (patch: Partial<SceneClock>) => void;
  updateTrainer: (patch: Partial<Trainer>) => void;
  applyLocalGroupReward: (reward: GroupRewardPayload) => void;
  applyLocalPartyRest: (
    speciesMap: Record<string, PokemonSpecies>,
    options?: { mode?: GroupRestMode; consumeFood?: boolean },
  ) => { foodConsumed: number; summaryText: string };

  setSelectedTeamId: (id: string | null) => void;
  addPokemonToTeam: (pokemon: PokemonInstance) => { ok: boolean; reason?: string };
  addCaughtOrObtainedPokemon: (
    pokemon: PokemonInstance,
  ) => { destination: CaughtPokemonDestination };
  addCapturedPokemon: (
    pokemon: PokemonInstance,
  ) => { destination: 'team' | 'box' };
  removePokemonFromTeam: (instanceId: string) => void;
  addPokemonToBox: (pokemon: PokemonInstance) => void;
  removePokemonFromBox: (instanceId: string) => void;
  updatePokemonInBox: (
    instanceId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  depositPokemonToPcBox: (
    instanceId: string,
  ) => { ok: boolean; reason?: string };
  movePokemonToBox: (instanceId: string) => { ok: boolean; reason?: string };
  withdrawPokemonFromPcBox: (
    instanceId: string,
  ) => { ok: boolean; reason?: string };
  movePokemonToTeam: (
    instanceId: string,
  ) => { ok: boolean; reason?: string };
  swapTeamAndPcBox: (
    teamInstanceId: string,
    pcBoxInstanceId: string,
  ) => { ok: boolean; reason?: string };
  updatePokemon: (
    instanceId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  saveNpcTrainer: (npc: NpcTrainer) => void;
  removeNpcTrainer: (npcId: string) => void;

  addWildPokemon: (pokemon: PokemonInstance) => void;
  removeWildPokemon: (instanceId: string) => void;

  setArenaAttacker: (instanceId: string | null) => void;
  setArenaDefender: (instanceId: string | null) => void;
  swapArenaCombatants: () => void;
  sendPokemonToArenaAsAttacker: (instanceId: string) => void;
  sendWildToArenaAsDefender: (pokemon: PokemonInstance) => void;
  setArenaActionNumber: (side: 'attacker' | 'defender', actionNum: number) => void;
  setArenaModifier: (
    side: 'attacker' | 'defender',
    key: keyof StatModifiers,
    value: number,
  ) => void;
  applyArenaMoveStatChange: (
    side: 'attacker' | 'defender',
    key: keyof StatModifiers,
    delta: number,
  ) => {
    changed: boolean;
    netValue: number;
    buff: number;
    debuff: number;
  };
  resetArenaModifiers: (side: 'attacker' | 'defender') => void;
  updateArenaBattlefield: (patch: Partial<import('../types').BattlefieldState>) => void;
  patchMasterBattleOptions: (patch: Partial<MasterBattleOptions>) => void;
  advanceArenaRound: () => void;
  resetArenaEncounter: () => void;
  setArenaTurnTracker: (tracker: TurnTrackerState) => void;
  patchArenaTurnTracker: (patch: Partial<TurnTrackerState>) => void;
  toggleArenaFreeplayPause: (paused?: boolean) => void;
  setArenaPendingReaction: (prompt: PendingReactionPrompt | null) => void;
  applyTurnSelectionToArena: (params: {
    tracker: TurnTrackerState;
    round?: number;
    attackerId?: string | null;
    defenderId?: string | null;
    attackerActionNumber?: number;
    defenderActionNumber?: number;
    clearPendingReaction?: boolean;
  }) => void;
  appendCombatLog: (
    kind: CombatLogEntry['kind'],
    text: string,
  ) => void;
  clearCombatLog: () => void;
  setActiveMasterRequest: (request: MasterActionRequest | null) => void;
  sendMasterRequest: (input: MasterActionRequestInput) => MasterActionRequest;
  completeMasterRequest: (
    playerId: string,
    playerName: string,
    outcome?: string,
  ) => void;
  clearMasterRequest: () => void;

  exportStateJson: () => string;
  importStateJson: (
    raw: string,
  ) => { ok: true; count: number } | { ok: false; error: string };
  resetToDefaults: () => void;
}

export function selectPersistedState(state: GameStoreState) {
  return {
    activeTab: state.activeTab,
    uiRole: state.uiRole,
    defenseMode: state.defenseMode,
    weather: state.weather,
    sceneClock: state.sceneClock,
    trainer: state.liveBackup?.trainer ?? state.trainer,
    team: state.liveBackup?.team ?? state.team,
    box: state.liveBackup?.box ?? state.box,
    selectedTeamId: state.liveBackup
      ? state.liveBackup.selectedTeamId
      : state.selectedTeamId,
    wildRoster: state.wildRoster,
    npcRoster: state.npcRoster,
    arena: state.liveBackup
      ? {
          ...state.arena,
          turnTracker:
            state.liveBackup.turnTracker ?? createDefaultTurnTracker(state.arena.round),
          pendingReaction: state.liveBackup.pendingReaction ?? null,
        }
      : state.arena,
  };
}

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => ({
      activeTab: 'team',
      uiRole: null,
      roomDialogOpen: false,
      liveBackup: null,
      defenseMode: 'videogame',
      weather: 'none',
      sceneClock: { ...DEFAULT_SCENE_CLOCK },
      activeMasterRequest: null,
      trainer: createInitialTrainer(),
      team: createInitialTeam(),
      box: [],
      selectedTeamId: 'starter-bulbasaur',
      wildRoster: createInitialWildRoster(),
      npcRoster: [],
      arena: createInitialArena(),

      saveNpcTrainer: (npc) =>
        set((state) => {
          const exists = state.npcRoster.some((n) => n.id === npc.id);
          return {
            npcRoster: exists
              ? state.npcRoster.map((n) => (n.id === npc.id ? npc : n))
              : [npc, ...state.npcRoster],
          };
        }),

      removeNpcTrainer: (npcId) =>
        set((state) => ({
          npcRoster: state.npcRoster.filter((n) => n.id !== npcId),
        })),

      setActiveTab: (tab) => set({ activeTab: tab }),
      setUiRole: (role) =>
        set((state) => ({
          uiRole: role,
          activeTab:
            role === 'player' && state.activeTab === 'master'
              ? 'team'
              : state.activeTab,
        })),
      setRoomDialogOpen: (open) => set({ roomDialogOpen: open }),

      // Isolamento Stanza Live: la squadra/profilo locali vengono messi da parte
      // (e restano quelli salvati in localStorage); dentro la stanza si vede
      // solo lo stato presente su Firestore.
      enterLiveSession: ({
        team,
        pcBox,
        trainerName,
        trainerRank,
        money,
        inventory,
        megaCharges,
      }) =>
        set((state) => {
          const normalizedBox = normalizePcBox(pcBox);
          const isFirstEntry = !state.liveBackup;
          return {
            liveBackup: state.liveBackup ?? {
              team: state.team,
              box: state.box,
              selectedTeamId: state.selectedTeamId,
              trainer: state.trainer,
              turnTracker: normalizeTurnTracker(
                state.arena.turnTracker,
                state.arena.round,
              ),
              pendingReaction: normalizePendingReaction(
                state.arena.pendingReaction,
              ),
            },
            team,
            box: normalizedBox,
            selectedTeamId: team[0]?.instanceId ?? null,
            trainer: {
              ...(state.liveBackup?.trainer ?? state.trainer),
              name: trainerName,
              rank: trainerRank,
              pcBox: normalizedBox,
              ...(money !== undefined ? { money } : {}),
              ...(inventory !== undefined ? { inventory } : {}),
              ...(megaCharges !== undefined ? { megaCharges } : {}),
            },
            ...(isFirstEntry
              ? {
                  arena: {
                    ...state.arena,
                    turnTracker: createDefaultTurnTracker(1),
                    pendingReaction: null,
                  },
                }
              : {}),
          };
        }),

      exitLiveSession: () =>
        set((state) =>
          state.liveBackup
            ? {
                team: state.liveBackup.team,
                box: state.liveBackup.box ?? [],
                selectedTeamId: state.liveBackup.selectedTeamId,
                trainer: state.liveBackup.trainer,
                arena: {
                  ...state.arena,
                  turnTracker: normalizeTurnTracker(
                    state.liveBackup.turnTracker,
                    state.arena.round,
                  ),
                  pendingReaction: normalizePendingReaction(
                    state.liveBackup.pendingReaction,
                  ),
                },
                liveBackup: null,
              }
            : {},
        ),

      resetLocalSession: () =>
        set({
          activeTab: 'team',
          uiRole: null,
          liveBackup: null,
          defenseMode: 'videogame',
          weather: 'none',
          sceneClock: { ...DEFAULT_SCENE_CLOCK },
          trainer: createInitialTrainer(),
          team: [],
          box: [],
          selectedTeamId: null,
          wildRoster: [],
          arena: {
            attackerId: null,
            defenderId: null,
            round: 1,
            attackerActionNumber: 1,
            defenderActionNumber: 1,
            attackerModifiers: {},
            defenderModifiers: {},
            attackerModifierChannels: {},
            defenderModifierChannels: {},
            combatLog: [],
            turnTracker: createDefaultTurnTracker(1),
            pendingReaction: null,
            ...DEFAULT_MASTER_BATTLE_OPTIONS,
          },
        }),
      setDefenseMode: (mode) => set({ defenseMode: mode }),
      setWeather: (weather) => set({ weather }),
      updateSceneClock: (patch) =>
        set((state) => ({
          sceneClock: normalizeSceneClock({
            ...normalizeSceneClock(state.sceneClock),
            ...patch,
          }),
        })),
      updateTrainer: (patch) =>
        set((state) => {
          const prev = normalizeTrainer(state.trainer);
          const mergedSkills = {
            ...(prev.skills ?? {}),
            ...(patch.skills ?? {}),
          };
          if (typeof patch.throwSkill === 'number' && patch.skills?.throw === undefined) {
            mergedSkills.throw = patch.throwSkill;
          }
          const nextThrow =
            typeof mergedSkills.throw === 'number'
              ? mergedSkills.throw
              : (patch.throwSkill ?? prev.throwSkill);
          const nextPcBox = normalizePcBox(
            patch.pcBox ?? prev.pcBox ?? state.box,
          );
          return {
            box: patch.pcBox ? nextPcBox : state.box,
            trainer: {
              ...normalizeTrainer({
                ...prev,
                ...patch,
                skills: mergedSkills,
                throwSkill: nextThrow,
              }),
              pcBox: nextPcBox,
            },
          };
        }),

      applyLocalGroupReward: (reward) =>
        set((state) => {
          const prev = normalizeTrainer(state.trainer);
          const res = applyRewardToTrainerAndTeam(prev, state.team, reward);
          return {
            trainer: {
              ...normalizeTrainer(res.updatedTrainer),
              pcBox: state.box,
            },
            team: res.updatedTeam,
          };
        }),

      applyLocalPartyRest: (speciesMap, options) => {
        const cur = get();
        const res = runPartyRest(
          cur.trainer,
          cur.team,
          speciesMap,
          cur.defenseMode,
          options,
        );
        set({
          trainer: {
            ...normalizeTrainer(res.updatedTrainer),
            pcBox: cur.box,
          },
          team: res.updatedTeam,
        });
        return {
          foodConsumed: res.foodConsumed,
          summaryText: res.summaryText,
        };
      },

      setSelectedTeamId: (id) => set({ selectedTeamId: id }),

      addPokemonToTeam: (pokemon) => {
        const current = get().team;
        if (current.length >= 6) {
          return {
            ok: false,
            reason: 'Squadra al completo (massimo 6 Pokémon in squadra secondo il manuale).',
          };
        }
        set({
          team: [...current, pokemon],
          selectedTeamId: pokemon.instanceId,
        });
        return { ok: true };
      },

      addCaughtOrObtainedPokemon: (pokemon) => {
        const state = get();
        const res = addCaughtOrObtainedPokemonToLists(
          state.team,
          state.box,
          pokemon,
        );
        set({
          team: res.team,
          box: res.pcBox,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          ...(res.destination === 'added_to_team'
            ? { selectedTeamId: pokemon.instanceId }
            : {}),
        });
        return { destination: res.destination };
      },

      addCapturedPokemon: (pokemon) => {
        const res = get().addCaughtOrObtainedPokemon(pokemon);
        return {
          destination: res.destination === 'added_to_team' ? 'team' : 'box',
        };
      },

      addPokemonToBox: (pokemon) =>
        set((state) => {
          const nextBox = [pokemon, ...state.box];
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      removePokemonFromBox: (instanceId) =>
        set((state) => {
          const nextBox = removePokemonFromPcBox(state.box, instanceId);
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      updatePokemonInBox: (instanceId, updater) =>
        set((state) => {
          const nextBox = updatePokemonInPcBox(state.box, instanceId, updater);
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      depositPokemonToPcBox: (instanceId) => {
        const state = get();
        const res = depositPokemonToPcBox(state.team, state.box, instanceId);
        if (!res.ok) {
          return { ok: false, reason: res.reason };
        }
        const nextSelected =
          state.selectedTeamId === instanceId
            ? (res.team[0]?.instanceId ?? null)
            : state.selectedTeamId;
        set({
          team: res.team,
          box: res.pcBox,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          selectedTeamId: nextSelected,
        });
        return { ok: true };
      },

      movePokemonToBox: (instanceId) => get().depositPokemonToPcBox(instanceId),

      withdrawPokemonFromPcBox: (instanceId) => {
        const state = get();
        const res = withdrawPokemonFromPcBox(state.team, state.box, instanceId);
        if (!res.ok) {
          return { ok: false, reason: res.reason };
        }
        set({
          box: res.pcBox,
          team: res.team,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          selectedTeamId: instanceId,
        });
        return { ok: true };
      },

      movePokemonToTeam: (instanceId) =>
        get().withdrawPokemonFromPcBox(instanceId),

      swapTeamAndPcBox: (teamInstanceId, pcBoxInstanceId) => {
        const state = get();
        const res = swapTeamAndPcBoxPokemon(
          state.team,
          state.box,
          teamInstanceId,
          pcBoxInstanceId,
        );
        if (!res.ok) {
          return { ok: false, reason: res.reason };
        }
        set({
          team: res.team,
          box: res.pcBox,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          selectedTeamId:
            state.selectedTeamId === teamInstanceId
              ? pcBoxInstanceId
              : state.selectedTeamId,
        });
        return { ok: true };
      },

      removePokemonFromTeam: (instanceId) =>
        set((state) => {
          const nextTeam = state.team.filter((p) => p.instanceId !== instanceId);
          const nextSelected =
            state.selectedTeamId === instanceId
              ? nextTeam[0]?.instanceId ?? null
              : state.selectedTeamId;
          const nextArena = { ...state.arena };
          if (nextArena.attackerId === instanceId) {
            nextArena.attackerId = nextTeam[0]?.instanceId ?? null;
          }
          if (nextArena.defenderId === instanceId) {
            nextArena.defenderId = state.wildRoster[0]?.instanceId ?? null;
          }
          return {
            team: nextTeam,
            selectedTeamId: nextSelected,
            arena: nextArena,
          };
        }),

      updatePokemon: (instanceId, updater) =>
        set((state) => {
          const apply = (p: PokemonInstance): PokemonInstance => {
            if (p.instanceId !== instanceId) return p;
            return typeof updater === 'function'
              ? updater(p)
              : { ...p, ...updater };
          };
          const nextBox = state.box.map(apply);
          return {
            team: state.team.map(apply),
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
            wildRoster: state.wildRoster.map(apply),
          };
        }),

      addWildPokemon: (pokemon) =>
        set((state) => ({
          wildRoster: [pokemon, ...state.wildRoster.slice(0, 14)],
        })),

      removeWildPokemon: (instanceId) =>
        set((state) => {
          const nextWild = state.wildRoster.filter(
            (w) => w.instanceId !== instanceId,
          );
          const nextArena = { ...state.arena };
          if (nextArena.defenderId === instanceId) {
            nextArena.defenderId = nextWild[0]?.instanceId ?? null;
          }
          if (nextArena.attackerId === instanceId) {
            nextArena.attackerId = state.team[0]?.instanceId ?? null;
          }
          return { wildRoster: nextWild, arena: nextArena };
        }),

      setArenaAttacker: (instanceId) =>
        set((state) => ({
          arena: {
            ...state.arena,
            attackerId: instanceId,
            attackerModifiers: {},
            attackerModifierChannels: {},
            attackerActionNumber: 1,
          },
        })),

      setArenaDefender: (instanceId) =>
        set((state) => ({
          arena: {
            ...state.arena,
            defenderId: instanceId,
            defenderModifiers: {},
            defenderModifierChannels: {},
            defenderActionNumber: 1,
          },
        })),

      swapArenaCombatants: () =>
        set((state) => ({
          arena: {
            ...state.arena,
            attackerId: state.arena.defenderId,
            defenderId: state.arena.attackerId,
            attackerModifiers: state.arena.defenderModifiers,
            defenderModifiers: state.arena.attackerModifiers,
            attackerModifierChannels: state.arena.defenderModifierChannels ?? {},
            defenderModifierChannels: state.arena.attackerModifierChannels ?? {},
            attackerActionNumber: state.arena.defenderActionNumber,
            defenderActionNumber: state.arena.attackerActionNumber,
          },
        })),

      sendPokemonToArenaAsAttacker: (instanceId) =>
        set((state) => ({
          activeTab: 'arena',
          arena: {
            ...state.arena,
            attackerId: instanceId,
            attackerModifiers: {},
            attackerModifierChannels: {},
            attackerActionNumber: 1,
          },
        })),

      sendWildToArenaAsDefender: (pokemon) =>
        set((state) => {
          const exists = state.wildRoster.some(
            (w) => w.instanceId === pokemon.instanceId,
          );
          const nextWild = exists
            ? state.wildRoster.map((w) =>
                w.instanceId === pokemon.instanceId ? pokemon : w,
              )
            : [pokemon, ...state.wildRoster.slice(0, 14)];

          return {
            activeTab: 'arena',
            wildRoster: nextWild,
            arena: {
              ...state.arena,
              defenderId: pokemon.instanceId,
              defenderModifiers: {},
              defenderModifierChannels: {},
              defenderActionNumber: 1,
              round: 1,
            },
          };
        }),

      setArenaActionNumber: (side, actionNum) =>
        set((state) => ({
          arena: {
            ...state.arena,
            [side === 'attacker'
              ? 'attackerActionNumber'
              : 'defenderActionNumber']: Math.min(5, Math.max(1, actionNum)),
          },
        })),

      setArenaModifier: (side, key, value) =>
        set((state) => {
          const modKey =
            side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
          const chanKey =
            side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const clamped = Math.min(3, Math.max(-3, value));
          const nextChannels: DetailedStatModifiers = {
            ...(state.arena[chanKey] ?? {}),
            [key]: {
              buff: Math.max(0, clamped),
              debuff: Math.max(0, -clamped),
            },
          };
          return {
            arena: {
              ...state.arena,
              [modKey]: {
                ...state.arena[modKey],
                [key]: clamped,
              },
              [chanKey]: nextChannels,
            },
          };
        }),

      applyArenaMoveStatChange: (side, key, delta) => {
        const state = get();
        const modKey =
          side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
        const chanKey =
          side === 'attacker'
            ? 'attackerModifierChannels'
            : 'defenderModifierChannels';
        const fallbackNet = state.arena[modKey][key] ?? 0;
        const result = applyNonStackingStatChange(
          state.arena[chanKey],
          key,
          delta,
          fallbackNet,
        );
        const nextChannels: DetailedStatModifiers = result.next;
        set((s) => ({
          arena: {
            ...s.arena,
            [modKey]: {
              ...s.arena[modKey],
              [key]: result.netValue,
            },
            [chanKey]: nextChannels,
          },
        }));
        return {
          changed: result.changed,
          netValue: result.netValue,
          buff: result.buff,
          debuff: result.debuff,
        };
      },

      resetArenaModifiers: (side) =>
        set((state) => ({
          arena: {
            ...state.arena,
            [side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers']:
              {},
            [side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels']: {},
          },
        })),

      updateArenaBattlefield: (patch) =>
        set((state) => {
          const prev = state.arena.battlefield ?? {
            terrain: 'none',
            attackerHazards: [],
            defenderHazards: [],
            attackerScreens: [],
            defenderScreens: [],
          };
          return {
            arena: {
              ...state.arena,
              battlefield: {
                ...prev,
                ...patch,
              },
            },
          };
        }),

      patchMasterBattleOptions: (patch) =>
        set((state) => {
          const current = normalizeMasterBattleOptions(state.arena);
          const next = normalizeMasterBattleOptions({ ...current, ...patch });
          return {
            arena: {
              ...state.arena,
              ...next,
            },
          };
        }),

      advanceArenaRound: () =>
        set((state) => ({
          arena: {
            ...state.arena,
            round: state.arena.round + 1,
            attackerActionNumber: 1,
            defenderActionNumber: 1,
          },
        })),

      resetArenaEncounter: () =>
        set((state) => ({
          arena: {
            ...state.arena,
            round: 1,
            attackerActionNumber: 1,
            defenderActionNumber: 1,
            attackerModifiers: {},
            defenderModifiers: {},
            attackerModifierChannels: {},
            defenderModifierChannels: {},
            turnTracker: createDefaultTurnTracker(1),
            pendingReaction: null,
          },
        })),

      setArenaTurnTracker: (tracker) =>
        set((state) => ({
          arena: {
            ...state.arena,
            turnTracker: normalizeTurnTracker(tracker, state.arena.round),
          },
        })),

      patchArenaTurnTracker: (patch) =>
        set((state) => {
          const current = normalizeTurnTracker(
            state.arena.turnTracker,
            state.arena.round,
          );
          return {
            arena: {
              ...state.arena,
              turnTracker: normalizeTurnTracker(
                { ...current, ...patch },
                state.arena.round,
              ),
            },
          };
        }),

      toggleArenaFreeplayPause: (paused) =>
        set((state) => {
          const current = normalizeTurnTracker(
            state.arena.turnTracker,
            state.arena.round,
          );
          const nextPaused =
            typeof paused === 'boolean' ? paused : !current.freeplayPaused;
          return {
            arena: {
              ...state.arena,
              turnTracker: {
                ...current,
                freeplayPaused: nextPaused,
              },
            },
          };
        }),

      setArenaPendingReaction: (prompt) =>
        set((state) => ({
          arena: {
            ...state.arena,
            pendingReaction: normalizePendingReaction(prompt),
          },
        })),

      applyTurnSelectionToArena: (params) =>
        set((state) => {
          const nextRound =
            params.round !== undefined
              ? Math.max(1, Math.floor(params.round))
              : state.arena.round;
          return {
            arena: {
              ...state.arena,
              round: nextRound,
              turnTracker: normalizeTurnTracker(params.tracker, nextRound),
              ...(params.attackerId !== undefined
                ? { attackerId: params.attackerId }
                : {}),
              ...(params.defenderId !== undefined
                ? { defenderId: params.defenderId }
                : {}),
              ...(params.attackerActionNumber !== undefined
                ? {
                    attackerActionNumber: Math.max(
                      1,
                      Math.floor(params.attackerActionNumber),
                    ),
                  }
                : {}),
              ...(params.defenderActionNumber !== undefined
                ? {
                    defenderActionNumber: Math.max(
                      1,
                      Math.floor(params.defenderActionNumber),
                    ),
                  }
                : {}),
              ...(params.clearPendingReaction ? { pendingReaction: null } : {}),
            },
          };
        }),

      appendCombatLog: (kind, text) =>
        set((state) => {
          const entry: CombatLogEntry = {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toLocaleTimeString('it-IT', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            round: state.arena.round,
            kind,
            text,
          };
          return {
            arena: {
              ...state.arena,
              combatLog: [entry, ...state.arena.combatLog].slice(0, 40),
            },
          };
        }),

      clearCombatLog: () =>
        set((state) => ({
          arena: { ...state.arena, combatLog: [] },
        })),

      setActiveMasterRequest: (request) => set({ activeMasterRequest: request }),

      sendMasterRequest: (input) => {
        const request = createMasterActionRequest(input);
        set({ activeMasterRequest: request });
        get().appendCombatLog('info', formatMasterRequestLog(request));
        return request;
      },

      completeMasterRequest: (playerId, playerName, outcome) => {
        const current = get().activeMasterRequest;
        if (!current || current.completedBy.includes(playerId)) return;
        set({
          activeMasterRequest: completeMasterActionRequest(current, playerId),
        });
        get().appendCombatLog(
          'check',
          formatMasterRequestCompletionLog(current, playerName, outcome),
        );
      },

      clearMasterRequest: () => {
        const current = get().activeMasterRequest;
        if (!current) return;
        set({ activeMasterRequest: null });
        get().appendCombatLog('info', formatMasterRequestClosedLog(current));
      },

      exportStateJson: () => {
        const state = get();
        const exportedBox = state.liveBackup?.box ?? state.box;
        const baseTrainer = state.liveBackup?.trainer ?? state.trainer;
        const payload: AppSavePayload = {
          version: 1,
          exportedAt: new Date().toISOString(),
          defenseMode: state.defenseMode,
          trainer: { ...baseTrainer, pcBox: exportedBox },
          team: state.liveBackup?.team ?? state.team,
          box: exportedBox,
          wildRoster: state.wildRoster,
          sceneClock: normalizeSceneClock(state.sceneClock),
        };
        return JSON.stringify(payload, null, 2);
      },

      importStateJson: (raw) => {
        try {
          const parsed = JSON.parse(raw) as Partial<AppSavePayload>;
          if (
            !parsed ||
            typeof parsed !== 'object' ||
            parsed.version !== 1 ||
            !parsed.trainer ||
            !Array.isArray(parsed.team)
          ) {
            return {
              ok: false,
              error:
                'File JSON non valido: struttura Pokérole 3.0 (versione 1) non riconosciuta.',
            };
          }

          for (const p of parsed.team) {
            if (
              !p ||
              typeof p.instanceId !== 'string' ||
              typeof p.speciesId !== 'string' ||
              !p.attributes ||
              !Array.isArray(p.knownMoveIds)
            ) {
              return {
                ok: false,
                error:
                  'Uno dei Pokémon nella squadra contiene dati incompleti o corrotti.',
              };
            }
          }

          const importedTeam = parsed.team.slice(0, 6);
          const importedBox = Array.isArray(parsed.box)
            ? parsed.box
            : Array.isArray(parsed.trainer?.pcBox)
              ? parsed.trainer.pcBox
              : [];
          const importedWild = Array.isArray(parsed.wildRoster)
            ? parsed.wildRoster
            : get().wildRoster;

          set((state) => ({
            defenseMode:
              parsed.defenseMode === 'tabletop' ? 'tabletop' : 'videogame',
            sceneClock: parsed.sceneClock
              ? normalizeSceneClock(parsed.sceneClock)
              : state.sceneClock,
            trainer: {
              ...normalizeTrainer({
                ...createInitialTrainer(),
                ...parsed.trainer,
              }),
              pcBox: importedBox,
            },
            team: importedTeam,
            box: importedBox,
            selectedTeamId: importedTeam[0]?.instanceId ?? null,
            wildRoster: importedWild,
            arena: normalizeArenaState({
              ...state.arena,
              attackerId: importedTeam[0]?.instanceId ?? null,
              defenderId: importedWild[0]?.instanceId ?? null,
              round: 1,
              attackerActionNumber: 1,
              defenderActionNumber: 1,
              attackerModifiers: {},
              defenderModifiers: {},
              attackerModifierChannels: {},
              defenderModifierChannels: {},
              turnTracker: createDefaultTurnTracker(1),
              pendingReaction: null,
            }),
          }));

          return { ok: true, count: importedTeam.length };
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error
                ? `JSON malformato: ${err.message}`
                : 'Errore nella lettura del JSON.',
          };
        }
      },

      resetToDefaults: () =>
        set({
          activeTab: 'team',
          defenseMode: 'videogame',
          weather: 'none',
          sceneClock: { ...DEFAULT_SCENE_CLOCK },
          trainer: createInitialTrainer(),
          team: createInitialTeam(),
          box: [],
          selectedTeamId: 'starter-bulbasaur',
          wildRoster: createInitialWildRoster(),
          arena: createInitialArena(),
        }),
    }),
    {
      name: 'pokerole-3-companion-v1',
      partialize: selectPersistedState,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GameStoreState>;
        return {
          ...current,
          ...p,
          box: Array.isArray(p.box)
            ? p.box
            : Array.isArray(p.trainer?.pcBox)
              ? p.trainer.pcBox
              : current.box,
          arena: normalizeArenaState({ ...current.arena, ...(p.arena ?? {}) }),
        };
      },
    },
  ),
);
