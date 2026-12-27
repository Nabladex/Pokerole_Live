import { DEFAULT_ROOM_PLAYER_MONEY } from '../../services/roomHelpers';
import { RefreshCw } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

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

export function LiveTradeSection({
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
  return (
    <>
      {/* Scambio Pokédollari, Oggetti & Pokémon nella Stanza Live */}
      {isLive && roomPlayers && Object.keys(roomPlayers).length >= 2 && (
        <section className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <RefreshCw className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
            Trasferimenti Rapidi (₽ &amp; Oggetti) e Scambio Pokémon nella Stanza Live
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
                    aria-label="Da Giocatore"
                    value={pA.playerId}
                    onChange={(e) => setTradeFromId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    {players.map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        Da: {p.trainerName} (₽
                        {(p.money ?? DEFAULT_ROOM_PLAYER_MONEY).toLocaleString(
                          'it-IT',
                        )}
                        )
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="A Giocatore"
                    value={pB.playerId}
                    onChange={(e) => setTradeToId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    {players.map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        A: {p.trainerName} (₽
                        {(p.money ?? DEFAULT_ROOM_PLAYER_MONEY).toLocaleString(
                          'it-IT',
                        )}
                        )
                      </option>
                    ))}
                  </select>
                </div>

                {isSameTradePlayer && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    Seleziona due giocatori diversi per effettuare un trasferimento o uno scambio.
                  </p>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* Trasferisci Pokédollari */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      <span>Trasferisci ₽</span>
                      <span className="font-mono-num text-[var(--pr-accent-gold)]">
                        ₽{pAMoney} → ₽{pBMoney}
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
                        aria-label="Importo Pokédollari da trasferire"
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
                              const msg = `💸 Trasferimento: ${pA.trainerName} invia ₽${tradeMoneyAmount.toLocaleString('it-IT')} a ${pB.trainerName}.`;
                              showMasterToast(msg);
                              void appendRoomLog('info', msg);
                            } else {
                              showMasterToast(
                                res.errorIt ??
                                  'Trasferimento Pokédollari fallito.',
                                'error',
                              );
                            }
                          });
                        }}
                        className="pr-btn-compact rounded-lg bg-[var(--pr-chip-gold-bg)] px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Invia ₽
                      </button>
                    </div>
                  </div>

                  {/* Trasferisci Oggetti con quantità */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Trasferisci Oggetti (qty)
                    </div>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Oggetto da scambiare"
                        value={tradeItemId}
                        onChange={(e) => setTradeItemId(e.target.value)}
                        className="min-h-6 min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      >
                        {data.items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.nameIt} (disp.: {pA.inventory?.[it.id] ?? 0})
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
                        aria-label="Quantità oggetto da trasferire"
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
                                data.itemsMap[tradeItemId]?.nameIt ??
                                tradeItemId;
                              const msg = `🎒 Scambio: ${pA.trainerName} passa ${tradeItemQty}× ${itemName} a ${pB.trainerName}.`;
                              showMasterToast(msg);
                              void appendRoomLog('info', msg);
                            } else {
                              showMasterToast(
                                res.errorIt ?? 'Scambio fallito.',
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
                      Scambia Pokémon (con check Evoluzione da Scambio)
                    </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Pokémon Giocatore A"
                      value={pkmnA?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnAId(e.target.value)}
                      className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {pATeam.length === 0 ? (
                        <option value="" disabled>
                          — Nessun Pokémon in squadra —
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
                      aria-label="Pokémon Giocatore B"
                      value={pkmnB?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnBId(e.target.value)}
                      className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {pBTeam.length === 0 ? (
                        <option value="" disabled>
                          — Nessun Pokémon in squadra —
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
                              ? ` ✨ EVOLUZIONE DA SCAMBIO SBLOCCATA per: ${res.tradeEvoNames.join(', ')}!`
                              : '';
                          const msg = `🔄 Scambio Pokémon: ${pA.trainerName} (${pkmnA.nickname}) ⇄ ${pB.trainerName} (${pkmnB.nickname}).${evoNote}`;
                          showMasterToast(msg);
                          void appendRoomLog('info', msg);
                        } else {
                          showMasterToast(
                            res.errorIt ?? 'Scambio Pokémon fallito.',
                            'error',
                          );
                        }
                      });
                    }}
                    className="w-full rounded-lg bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Esegui Scambio Pokémon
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
}
