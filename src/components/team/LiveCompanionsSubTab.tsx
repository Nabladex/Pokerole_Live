import { memo, useMemo } from 'react';
import { makeCombatantRef } from '../../services/roomHelpers';
import { Crown, Radio, Users } from 'lucide-react';
import { calculateDerivedStats } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  compareLocalizedText,
  getLocalizedStatusLabel,
  useI18n,
} from '../../i18n';
import { useRoomStore } from '../../store/useRoomStore';
import { HpHeartIcon, StatusIcon } from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { hpFillColor } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface LiveCompanionsSubTabProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export const LiveCompanionsSubTab = memo(function LiveCompanionsSubTab({
  ctx,
  data,
}: LiveCompanionsSubTabProps) {
  const { t, lang } = useI18n();
  const {
    activeDefenseMode,
    effectiveSubTab,
    isLive,
    roomCode,
    roomPlayerId,
    roomRole,
    setActiveTab,
    setRoomAttacker,
    setRoomDefender,
  } = ctx;
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const otherParticipants = useMemo(() => {
    if (!isLive || !roomPlayers) return [];
    return Object.values(roomPlayers)
      .filter((p) => p.playerId !== roomPlayerId)
      .sort((a, b) => {
        if (a.role === 'master' && b.role !== 'master') return -1;
        if (b.role === 'master' && a.role !== 'master') return 1;
        return compareLocalizedText(a.trainerName, b.trainerName, lang);
      });
  }, [isLive, roomPlayers, roomPlayerId, lang]);

  return (
    <>
      {/* Live Room Participants Teams */}
      {effectiveSubTab === 'compagni' && isLive && (
        <section
          aria-label={t('team.companions.sectionAria')}
          className="pr-card-editorial"
        >
          <div className="pr-sheet-header">
            <div className="flex items-center gap-2">
              <Radio
                className="h-4 w-4 pr-pulse-once text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                {t('team.companions.header', { roomCode: roomCode ?? '' })}
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-normal text-[var(--pr-text-muted)]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {otherParticipants.length === 0
                  ? t('team.companions.noOtherPlayers')
                  : t(
                      otherParticipants.length === 1
                        ? 'team.companions.participantOne'
                        : 'team.companions.participantMany',
                      { count: otherParticipants.length },
                    )}
              </span>
            </span>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
          {otherParticipants.length === 0 ? (
            <p className="text-xs text-[var(--pr-text-muted)]">
              {t('team.companions.emptyBeforeCode')}
              <code className="font-mono-num font-semibold text-[var(--pr-accent-emerald)]">{roomCode}</code>
              {t('team.companions.emptyAfterCode')}
            </p>
          ) : (
            <div className="space-y-4">
              {otherParticipants.map((participant) => {
                const roomDefMode = activeDefenseMode;
                return (
                  <div
                    key={participant.playerId}
                    className="pr-panel-inset space-y-3 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                          {participant.trainerName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                            participant.role === 'master'
                              ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                              : 'bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                          }`}
                        >
                          {participant.role === 'master' && (
                            <Crown className="h-3 w-3" aria-hidden="true" />
                          )}
                          {participant.role === 'master'
                            ? t('team.companions.roleMaster')
                            : t('team.companions.rolePlayer')}
                        </span>
                        <RankBadge rank={participant.trainerRank} />
                      </div>
                      <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                        {t('team.companions.pokemonCount', {
                          count: (participant.team ?? []).length,
                        })}
                      </span>
                    </div>

                    {(participant.team ?? []).length === 0 ? (
                      <p className="text-xs text-[var(--pr-text-subtle)]">
                        {t('team.companions.emptyTeam')}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {(participant.team ?? []).map((pkmn) => {
                          const sp = data.speciesMap[pkmn.speciesId];
                          const stats = sp
                            ? calculateDerivedStats(pkmn, sp, roomDefMode)
                            : null;
                          const maxHp = stats?.maxHp ?? Math.max(1, pkmn.currentHp);
                          const hpPct = Math.min(
                            100,
                            Math.max(0, Math.round((pkmn.currentHp / maxHp) * 100)),
                          );
                          const refId = makeCombatantRef(
                            participant.playerId,
                            pkmn.instanceId,
                          );

                          return (
                            <div
                              key={pkmn.instanceId}
                              className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3"
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <PokemonSprite
                                      species={sp}
                                      speciesId={pkmn.speciesId}
                                      name={sp?.name ?? pkmn.nickname}
                                      typeChart={data.typeChart}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                                        {pkmn.nickname}
                                      </div>
                                      <div className="truncate text-[11px] text-[var(--pr-text-muted)]">
                                        {sp?.name ?? pkmn.speciesId}
                                      </div>
                                    </div>
                                  </div>
                                  <RankBadge rank={pkmn.rank} />
                                </div>

                                {sp && (
                                  <div className="mt-1.5 flex flex-wrap gap-1">
                                    {sp.types.map((t) => (
                                      <TypeBadge
                                        key={t}
                                        type={t}
                                        typeChart={data.typeChart}
                                        size="sm"
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono-num inline-flex items-center gap-1 text-[var(--pr-text-muted)]">
                                    <HpHeartIcon size={11} className="shrink-0 text-[var(--pr-accent-crimson-text)]" />
                                    {t('team.squad.hpShort', {
                                      current: pkmn.currentHp,
                                      max: maxHp,
                                    })}
                                  </span>
                                  {(pkmn.statuses ?? []).length > 0 && (
                                    <span className="inline-flex items-center gap-1 text-[var(--pr-accent-gold)]">
                                      {(pkmn.statuses ?? [])
                                        .slice(0, 3)
                                        .map((st, idx) => (
                                          <StatusIcon
                                            key={`${st.id}-${idx}`}
                                            status={st.id}
                                            size={12}
                                            title={getLocalizedStatusLabel(
                                              st.id,
                                              lang,
                                            )}
                                          />
                                        ))}
                                    </span>
                                  )}
                                </div>
                                <div className="pr-hp-track h-1.5">
                                  <div
                                    className="pr-hp-fill"
                                    style={{
                                      width: `${hpPct}%`,
                                      backgroundColor: hpFillColor(hpPct),
                                    }}
                                  />
                                </div>

                                {roomRole === 'master' && (
                                  <div className="flex items-center gap-1.5 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void setRoomAttacker(refId);
                                        setActiveTab('arena');
                                      }}
                                      className="pr-btn-secondary flex-1 px-2 py-1 text-[11px]"
                                    >
                                      {t('team.companions.attackerButton')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void setRoomDefender(refId);
                                        setActiveTab('arena');
                                      }}
                                      className="pr-btn-secondary flex-1 px-2 py-1 text-[11px]"
                                    >
                                      {t('team.companions.defenderButton')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>
      )}

    </>
  );
});
