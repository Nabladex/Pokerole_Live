import { memo } from 'react';
import {
  formatLocalizedNumber,
  getLocalizedItemName,
  useI18n,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import { DEFAULT_ROOM_PLAYER_MONEY } from '../../services/roomHelpers';
import { RefreshCw } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

function localizeTradeError(
  errorIt: string | undefined,
  fallback: string,
  lang: AppLanguage,
  t: (key: TranslationKey, params?: TranslationParams) => string,
): string {
  if (!errorIt) return fallback;
  if (lang === 'it') return errorIt;
  if (errorIt === 'Stanza non trovata.') {
    return t('master.players.trade.errRoomNotFound');
  }
  if (errorIt === 'Seleziona due partecipanti diversi.') {
    return t('master.players.trade.errSameParticipants');
  }
  if (errorIt === 'Inserisci un importo valido maggiore di ₽0.') {
    return t('master.players.trade.errInvalidMoney');
  }
  if (errorIt === 'Inserisci una quantità valida (almeno 1).') {
    return t('master.players.trade.errInvalidQty');
  }
  if (errorIt === 'ID oggetto non valido.') {
    return t('master.players.trade.errInvalidItemId');
  }
  const fundsMatch = errorIt.match(
    /^(.+) non ha abbastanza Pokédollari \(disp\.: ₽(\d+)\)\.$/,
  );
  if (fundsMatch?.[1] && fundsMatch[2]) {
    return t('master.players.trade.errInsufficientFunds', {
      trainer: fundsMatch[1],
      available: formatLocalizedNumber(Number(fundsMatch[2]), undefined, lang),
    });
  }
  const itemsMatch = errorIt.match(
    /^(.+) non possiede abbastanza unità \(disp\.: (\d+)\)\.$/,
  );
  if (itemsMatch?.[1] && itemsMatch[2]) {
    return t('master.players.trade.errInsufficientItems', {
      trainer: itemsMatch[1],
      available: formatLocalizedNumber(Number(itemsMatch[2]), undefined, lang),
    });
  }
  return errorIt;
}

export type LiveTradeSectionProps = Pick<
  MasterTabCtx,
  | 'appendRoomLog'
  | 'data'
  | 'isActionBusy'
  | 'isLive'
  | 'roomPlayers'
  | 'runBusyAction'
  | 'setTradeFromId'
  | 'setTradeItemId'
  | 'setTradeItemQty'
  | 'setTradeMoneyAmount'
  | 'setTradePkmnAId'
  | 'setTradePkmnBId'
  | 'setTradeToId'
  | 'showMasterToast'
  | 'tradeFromId'
  | 'tradeItemId'
  | 'tradeItemQty'
  | 'tradeMoneyAmount'
  | 'tradePkmnAId'
  | 'tradePkmnBId'
  | 'tradeRoomItem'
  | 'tradeRoomMoney'
  | 'tradeRoomPokemon'
  | 'tradeToId'
>;

export const LiveTradeSection = memo(function LiveTradeSection({
  appendRoomLog,
  data,
  isActionBusy,
  isLive,
  roomPlayers,
  runBusyAction,
  setTradeFromId,
  setTradeItemId,
  setTradeItemQty,
  setTradeMoneyAmount,
  setTradePkmnAId,
  setTradePkmnBId,
  setTradeToId,
  showMasterToast,
  tradeFromId,
  tradeItemId,
  tradeItemQty,
  tradeMoneyAmount,
  tradePkmnAId,
  tradePkmnBId,
  tradeRoomItem,
  tradeRoomMoney,
  tradeRoomPokemon,
  tradeToId,
}: LiveTradeSectionProps) {
  const { t, lang } = useI18n();

  return (
    <>
      {/* Scambio Pokédollari, Oggetti & Pokémon nella Stanza Live */}
      {isLive && roomPlayers && Object.keys(roomPlayers).length >= 2 && (
        <section className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <RefreshCw className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
            {t('master.players.trade.title')}
          </h2>

          {(() => {
            const players = Object.values(roomPlayers);
            const pA =
              players.find((p) => p.playerId === tradeFromId) ?? players[0];
            const pB =
              players.find((p) => p.playerId === tradeToId) ??
              players.find((p) => p.playerId !== pA?.playerId) ??
              players[1];
            if (!pA || !pB) return null;
            const pATeam = pA.team ?? [];
            const pBTeam = pB.team ?? [];
            const pkmnA =
              pATeam.find((x) => x.instanceId === tradePkmnAId) ?? pATeam[0];
            const pkmnB =
              pBTeam.find((x) => x.instanceId === tradePkmnBId) ?? pBTeam[0];
            const pAMoney = pA.money ?? DEFAULT_ROOM_PLAYER_MONEY;
            const pBMoney = pB.money ?? DEFAULT_ROOM_PLAYER_MONEY;
            const isSameTradePlayer = pA.playerId === pB.playerId;

            return (
              <div className="space-y-3">
                {/* Selettore condiviso Da -> A */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label={t('master.players.trade.fromPlayerAria')}
                    value={pA.playerId}
                    onChange={(e) => setTradeFromId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    {players.map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        {t('master.players.trade.fromOption', {
                          trainer: p.trainerName,
                          money: formatLocalizedNumber(
                            p.money ?? DEFAULT_ROOM_PLAYER_MONEY,
                            undefined,
                            lang,
                          ),
                        })}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t('master.players.trade.toPlayerAria')}
                    value={pB.playerId}
                    onChange={(e) => setTradeToId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    {players.map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        {t('master.players.trade.toOption', {
                          trainer: p.trainerName,
                          money: formatLocalizedNumber(
                            p.money ?? DEFAULT_ROOM_PLAYER_MONEY,
                            undefined,
                            lang,
                          ),
                        })}
                      </option>
                    ))}
                  </select>
                </div>

                {isSameTradePlayer && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    {t('master.players.trade.samePlayerAlert')}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* Trasferisci Pokédollari */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      <span>{t('master.players.trade.transferMoneyTitle')}</span>
                      <span className="font-mono-num text-[var(--pr-accent-gold)]">
                        ₽{formatLocalizedNumber(pAMoney, undefined, lang)} → ₽
                        {formatLocalizedNumber(pBMoney, undefined, lang)}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        step={50}
                        value={tradeMoneyAmount}
                        onChange={(e) =>
                          setTradeMoneyAmount(
                            Math.max(1, Math.trunc(Number(e.target.value) || 1)),
                          )
                        }
                        aria-label={t('master.players.trade.moneyAmountAria')}
                        className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      />
                      <button
                        type="button"
                        disabled={
                          isSameTradePlayer || isActionBusy('trade-money')
                        }
                        onClick={() => {
                          if (isSameTradePlayer) return;
                          void runBusyAction('trade-money', async () => {
                            const res = await tradeRoomMoney(
                              pA.playerId,
                              pB.playerId,
                              tradeMoneyAmount,
                            );
                            if (res.ok) {
                              const msg = t(
                                'master.players.trade.moneySuccessLog',
                                {
                                  from: pA.trainerName,
                                  amount: formatLocalizedNumber(
                                    tradeMoneyAmount,
                                    undefined,
                                    lang,
                                  ),
                                  to: pB.trainerName,
                                },
                              );
                              showMasterToast(msg);
                              void appendRoomLog('info', msg);
                            } else {
                              showMasterToast(
                                localizeTradeError(
                                  res.errorIt,
                                  t('master.players.trade.moneyFailed'),
                                  lang,
                                  t,
                                ),
                                'error',
                              );
                            }
                          });
                        }}
                        className="pr-btn-compact rounded-lg bg-[var(--pr-chip-gold-bg)] px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {t('master.players.trade.sendMoneyBtn')}
                      </button>
                    </div>
                  </div>

                  {/* Trasferisci Oggetti con quantità */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      {t('master.players.trade.transferItemsTitle')}
                    </div>
                    <div className="flex gap-1.5">
                      <select
                        aria-label={t('master.players.trade.itemSelectAria')}
                        value={tradeItemId}
                        onChange={(e) => setTradeItemId(e.target.value)}
                        className="min-h-6 min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      >
                        {data.items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {t('master.players.trade.itemOption', {
                              item: getLocalizedItemName(it, lang),
                              available: pA.inventory?.[it.id] ?? 0,
                            })}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={tradeItemQty}
                        onChange={(e) =>
                          setTradeItemQty(
                            Math.max(
                              1,
                              Math.min(99, Math.trunc(Number(e.target.value) || 1)),
                            ),
                          )
                        }
                        aria-label={t('master.players.trade.itemQtyAria')}
                        className="font-mono-num w-14 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      />
                      <button
                        type="button"
                        disabled={
                          isSameTradePlayer || isActionBusy('trade-item')
                        }
                        onClick={() => {
                          if (isSameTradePlayer) return;
                          void runBusyAction('trade-item', async () => {
                            const res = await tradeRoomItem(
                              pA.playerId,
                              pB.playerId,
                              tradeItemId,
                              tradeItemQty,
                            );
                            if (res.ok) {
                              const itemName =
                                getLocalizedItemName(
                                  data.itemsMap[tradeItemId],
                                  lang,
                                ) || tradeItemId;
                              const msg = t(
                                'master.players.trade.itemSuccessLog',
                                {
                                  from: pA.trainerName,
                                  qty: tradeItemQty,
                                  item: itemName,
                                  to: pB.trainerName,
                                },
                              );
                              showMasterToast(msg);
                              void appendRoomLog('info', msg);
                            } else {
                              showMasterToast(
                                localizeTradeError(
                                  res.errorIt,
                                  t('master.players.trade.itemFailed'),
                                  lang,
                                  t,
                                ),
                                'error',
                              );
                            }
                          });
                        }}
                        className="pr-btn-compact rounded-lg bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ×{tradeItemQty}
                      </button>
                    </div>
                  </div>

                  {/* Scambio Pokémon */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      {t('master.players.trade.tradePokemonTitle')}
                    </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label={t('master.players.trade.pokemonAAria')}
                      value={pkmnA?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnAId(e.target.value)}
                      className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {pATeam.length === 0 ? (
                        <option value="" disabled>
                          {t('master.players.trade.noPokemonOption')}
                        </option>
                      ) : (
                        pATeam.map((pk) => (
                          <option key={pk.instanceId} value={pk.instanceId}>
                            {pA.trainerName}: {pk.nickname}
                          </option>
                        ))
                      )}
                    </select>
                    <select
                      aria-label={t('master.players.trade.pokemonBAria')}
                      value={pkmnB?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnBId(e.target.value)}
                      className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {pBTeam.length === 0 ? (
                        <option value="" disabled>
                          {t('master.players.trade.noPokemonOption')}
                        </option>
                      ) : (
                        pBTeam.map((pk) => (
                          <option key={pk.instanceId} value={pk.instanceId}>
                            {pB.trainerName}: {pk.nickname}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={
                      isSameTradePlayer ||
                      !pkmnA ||
                      !pkmnB ||
                      isActionBusy('trade-pokemon')
                    }
                    onClick={() => {
                      if (isSameTradePlayer || !pkmnA || !pkmnB) return;
                      void runBusyAction('trade-pokemon', async () => {
                        const res = await tradeRoomPokemon(
                          pA.playerId,
                          pkmnA.instanceId,
                          pB.playerId,
                          pkmnB.instanceId,
                          data.speciesMap,
                        );
                        if (res.ok) {
                          const evoNote =
                            res.tradeEvoNames && res.tradeEvoNames.length > 0
                              ? t('master.players.trade.tradeEvoNote', {
                                  names: res.tradeEvoNames.join(', '),
                                })
                              : '';
                          const msg = t(
                            'master.players.trade.pokemonSuccessLog',
                            {
                              from: pA.trainerName,
                              pokemonA: pkmnA.nickname,
                              to: pB.trainerName,
                              pokemonB: pkmnB.nickname,
                              evoNote,
                            },
                          );
                          showMasterToast(msg);
                          void appendRoomLog('info', msg);
                        } else {
                          showMasterToast(
                            localizeTradeError(
                              res.errorIt,
                              t('master.players.trade.pokemonFailed'),
                              lang,
                              t,
                            ),
                            'error',
                          );
                        }
                      });
                    }}
                    className="w-full rounded-lg bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t('master.players.trade.executePokemonTradeBtn')}
                  </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
      )}
    </>
  );
});
