import { Radio, WifiOff } from 'lucide-react';
import { Suspense, lazy, useMemo } from 'react';
import { normalizeTrainer } from '../engine';
import { useI18n, useItalianFallbackLangProps } from '../i18n';
import { makeCombatantRef } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { BattleFormat, PokemonInstance } from '../types';
import { ArenaIdleScreen } from './arena/ArenaIdleScreen';
import type { ArenaTabProps } from './arena/types';
import { PokeballIcon } from './icons';

const PlayerArenaShell = lazy(() =>
  import('./arena/PlayerArenaShell').then((m) => ({
    default: m.PlayerArenaShell,
  })),
);

const MasterArenaShell = lazy(() =>
  import('./arena/MasterArenaShell').then((m) => ({
    default: m.MasterArenaShell,
  })),
);

function ArenaViewFallback() {
  const { t } = useI18n();
  const italianFallbackLangProps = useItalianFallbackLangProps();
  return (
    <output
      {...italianFallbackLangProps}
      aria-live="polite"
      className="pr-card flex min-h-[30dvh] flex-col items-center justify-center gap-2.5 py-10 text-[var(--pr-text-muted)]"
    >
      <PokeballIcon
        size={28}
        className="animate-pulse text-[var(--pr-accent-crimson-text)]"
      />
      <span className="text-xs font-medium">{t('arena.loadingView')}</span>
    </output>
  );
}

export function ArenaTab(props: ArenaTabProps) {
  const { t } = useI18n();
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const {
    pendingArenaRequest = null,
    onCompleteMasterRequest,
    onDismissMasterRequest,
  } = props;

  const uiRole = useGameStore((s) => s.uiRole);
  const trainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const localBattleStatus = useGameStore((s) => s.arena.battleStatus);
  const startArenaBattle = useGameStore((s) => s.startArenaBattle);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const roomIsOnline = useRoomStore((s) => s.isOnline);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomBattleStatus = useRoomStore((s) => s.roomDoc?.arena?.battleStatus);
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const startRoomArenaBattle = useRoomStore((s) => s.startRoomArenaBattle);

  const isLive = Boolean(
    roomCode &&
      hasRoomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isRoomMaster = roomRole === 'master';
  const isMasterViewAdmin = isLive ? isRoomMaster : true;
  const activeBattleStatus =
    (isLive ? roomBattleStatus : localBattleStatus) ?? 'idle';
  const isArenaIdle = activeBattleStatus === 'idle';

  const normPlayerTrainer = useMemo(() => normalizeTrainer(trainer), [trainer]);
  const playerOwnTeam = useMemo<
    Array<{ refId: string; pokemon: PokemonInstance }>
  >(() => {
    if (isLive) {
      if (!roomPlayerId) return [];
      const localTeam = roomPlayers?.[roomPlayerId]?.team ?? [];
      return localTeam.map((pokemon) => ({
        refId: makeCombatantRef(roomPlayerId, pokemon.instanceId),
        pokemon,
      }));
    }
    return team.map((pk) => ({ refId: pk.instanceId, pokemon: pk }));
  }, [isLive, roomPlayerId, roomPlayers, team]);

  if (isArenaIdle) {
    const handleStartArenaBattle = (format: BattleFormat) => {
      if (isLive) {
        void startRoomArenaBattle(format);
        return;
      }
      startArenaBattle(format);
    };

    return (
      <div {...italianFallbackLangProps} className="space-y-4">
        {isLive && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-3.5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
              {roomIsOnline ? (
                <Radio
                  className="h-3.5 w-3.5 text-[var(--pr-accent-emerald)]"
                  aria-hidden="true"
                />
              ) : (
                <WifiOff
                  className="h-3.5 w-3.5 text-[var(--pr-accent-crimson-text)]"
                  aria-hidden="true"
                />
              )}
              {t('arena.liveRoom', { code: roomCode ?? '' })}
            </span>
            <span className="text-[var(--pr-text-muted)]">
              {roomStatus === 'reconnecting'
                ? t('arena.status.reconnecting')
                : roomIsOnline
                  ? t('arena.status.connected')
                  : t('arena.status.offline')}
            </span>
          </div>
        )}
        <ArenaIdleScreen
          isLive={isLive}
          isMaster={isMasterViewAdmin}
          onStartBattle={handleStartArenaBattle}
          pendingMasterRequest={pendingArenaRequest}
          onCompleteMasterRequest={onCompleteMasterRequest}
          onDismissMasterRequest={onDismissMasterRequest}
          trainerName={normPlayerTrainer.name}
          ownTeam={playerOwnTeam}
        />
      </div>
    );
  }

  const isPlayerRole = uiRole === 'player' || (isLive && !isRoomMaster);

  return (
    <div {...italianFallbackLangProps}>
      <Suspense fallback={<ArenaViewFallback />}>
        {isPlayerRole ? (
          <PlayerArenaShell {...props} />
        ) : (
          <MasterArenaShell {...props} />
        )}
      </Suspense>
    </div>
  );
}
