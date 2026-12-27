import { BellRing, CheckCircle2, Crown, Dices, Swords, Users, X } from 'lucide-react';
import { useState } from 'react';
import battleSketchImg from '../../assets/corebook/sketches/battle.webp';
import { useGameStore } from '../../store/useGameStore';
import type {
  BattleFormat,
  MasterArenaReactionRequest,
  MasterSwitchPokemonRequest,
  PokemonInstance,
} from '../../types';
import {
  ARENA_REACTION_LABELS,
  SWITCH_POKEMON_LABELS,
  formatDisplayName,
} from '../playerArena/helpers';

export interface ArenaIdleScreenProps {
  isLive: boolean;
  isMaster: boolean;
  onStartBattle: (format: BattleFormat) => void | Promise<void>;
  starting?: boolean;
  defaultAutoRollInitiative?: boolean;
  pendingMasterRequest?:
    | MasterArenaReactionRequest
    | MasterSwitchPokemonRequest
    | null;
  onCompleteMasterRequest?: (outcome: string) => void;
  onDismissMasterRequest?: () => void;
  trainerName?: string;
  ownTeam?: Array<{ refId: string; pokemon: PokemonInstance }>;
}

const AUTO_ROLL_INITIATIVE_KEY = Symbol.for(
  'pokerole.pendingAutoRollInitiative',
);

function setPendingAutoRollInitiative(value: boolean): void {
  (globalThis as Record<symbol, boolean>)[AUTO_ROLL_INITIATIVE_KEY] = value;
}

function MasterQuickStartSection({
  isLive,
  isMaster,
  onStartBattle,
  starting,
  defaultAutoRollInitiative = false,
}: {
  isLive: boolean;
  isMaster: boolean;
  onStartBattle: (format: BattleFormat) => void | Promise<void>;
  starting: boolean;
  defaultAutoRollInitiative?: boolean;
}) {
  const [autoRollInitiative, setAutoRollInitiative] = useState(
    defaultAutoRollInitiative,
  );
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const setPendingMasterSection = useGameStore(
    (s) => s.setPendingMasterSection,
  );

  const handleLaunchBattle = (format: BattleFormat) => {
    setPendingAutoRollInitiative(autoRollInitiative);
    void onStartBattle(format);
  };

  const handleOpenMasterSetup = (section: 'encounters' | 'npc') => {
    setPendingMasterSection(section);
    setActiveTab('master');
  };

  return (
    <section
      role="region"
      aria-label="Avvio rapido Arena"
      className="pr-card-editorial pr-sketch-container pr-paper-surface mx-auto max-w-3xl p-5 sm:p-6"
    >
      <img
        src={battleSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-watermark pr-sketch-subtle right-0 top-0 h-full w-64 object-contain"
      />
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson-text)]">
            <Swords className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-lg font-extrabold text-[var(--pr-text)]">
              Nessuna battaglia in corso
            </h1>
            <p className="mt-0.5 text-xs text-[var(--pr-text-muted)] sm:text-sm">
              Avvia uno scontro rapido in 1 clic oppure invia un selvatico,
              un&apos;orda o un PNG dal Pannello Master per aprire
              automaticamente l&apos;Arena.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5">
        <div className="flex items-start gap-2">
          <Dices
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
            aria-hidden="true"
          />
          <div className="text-left">
            <span className="block text-xs font-bold text-[var(--pr-text)]">
              Tira iniziativa automaticamente all&apos;avvio
            </span>
            <span className="block text-[11px] text-[var(--pr-text-muted)]">
              {autoRollInitiative
                ? 'Avvia subito il Round 1 ordinando i combattenti per Iniziativa.'
                : 'Disattivo: apre l\u2019Arena in preparazione libera prima di tirare l\u2019Iniziativa.'}
            </span>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoRollInitiative}
          aria-label={
            autoRollInitiative
              ? "Tira iniziativa automaticamente all'avvio: Attivo"
              : "Tira iniziativa automaticamente all'avvio: Manuale"
          }
          disabled={starting}
          onClick={() => setAutoRollInitiative((prev) => !prev)}
          className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            autoRollInitiative
              ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              autoRollInitiative
                ? 'bg-[var(--pr-accent-emerald)]'
                : 'bg-[var(--pr-border-strong)]'
            }`}
            aria-hidden="true"
          />
          <span>{autoRollInitiative ? 'Attivo' : 'Manuale'}</span>
        </button>
      </div>

      <div
        className={`mt-4 grid gap-3 ${isMaster ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
      >
        <button
          type="button"
          disabled={starting}
          onClick={() => handleLaunchBattle('1v1')}
          className="group flex flex-col items-start gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-surface-alt)] p-4 text-left transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--pr-accent-crimson)]/14 text-[var(--pr-accent-crimson-text)]">
            <Swords className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <span className="font-display block text-sm font-extrabold text-[var(--pr-text)]">
              Nuova Lotta 1v1
            </span>
            <span className="mt-0.5 block text-xs text-[var(--pr-text-muted)]">
              Duello classico uno contro uno o scontro rapido libero.
            </span>
          </div>
        </button>

        <div className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-alt)] p-4 text-left">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="font-display block text-sm font-extrabold text-[var(--pr-text)]">
                Nuova Lotta 2v2 / Orda
              </span>
              <span className="mt-0.5 block text-xs text-[var(--pr-text-muted)]">
                Doppio in coppia o scontro contro un&apos;orda.
              </span>
            </div>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              disabled={starting}
              onClick={() => handleLaunchBattle('2v2')}
              className="pr-btn-secondary min-h-8 flex-1 px-2.5 py-1 text-xs font-bold"
            >
              2v2
            </button>
            <button
              type="button"
              disabled={starting}
              onClick={() => handleLaunchBattle('horde')}
              className="pr-btn-secondary min-h-8 flex-1 px-2.5 py-1 text-xs font-bold"
            >
              Orda
            </button>
          </div>
        </div>

        {isMaster && (
          <div className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] p-4 text-left">
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]">
                <Crown className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <span className="font-display block text-sm font-extrabold text-[var(--pr-text)]">
                  Prepara Incontri Master
                </span>
                <span className="mt-0.5 block text-xs text-[var(--pr-text-muted)]">
                  Genera selvatici o schiera un Allenatore PNG dal Pannello
                  Master.
                </span>
              </div>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                disabled={starting}
                onClick={() => handleOpenMasterSetup('encounters')}
                className="pr-btn-secondary min-h-8 flex-1 px-2.5 py-1 text-xs font-bold"
              >
                Selvatici
              </button>
              <button
                type="button"
                disabled={starting}
                onClick={() => handleOpenMasterSetup('npc')}
                className="pr-btn-secondary min-h-8 flex-1 px-2.5 py-1 text-xs font-bold"
              >
                PNG
              </button>
            </div>
          </div>
        )}
      </div>

      {isLive && (
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-[var(--pr-text-muted)]">
          <Crown
            className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
            aria-hidden="true"
          />
          I giocatori vedranno automaticamente la battaglia appena la avvii.
        </p>
      )}
    </section>
  );
}

export function ArenaIdleScreen({
  isLive,
  isMaster,
  onStartBattle,
  starting = false,
  defaultAutoRollInitiative = false,
  pendingMasterRequest = null,
  onCompleteMasterRequest,
  onDismissMasterRequest,
  trainerName,
  ownTeam = [],
}: ArenaIdleScreenProps) {
  const isLivePlayer = isLive && !isMaster;

  const masterReqLabel = pendingMasterRequest
    ? pendingMasterRequest.kind === 'arena_reaction'
      ? ARENA_REACTION_LABELS[pendingMasterRequest.reaction]
      : SWITCH_POKEMON_LABELS[pendingMasterRequest.action]
    : null;

  const availableTeam = ownTeam.filter((entry) => entry.pokemon.currentHp > 0);
  const firstAvailablePokemon = availableTeam[0] ?? ownTeam[0] ?? null;
  const reactionActorName = pendingMasterRequest
    ? pendingMasterRequest.subject === 'trainer'
      ? trainerName?.trim() || 'Allenatore'
      : firstAvailablePokemon
        ? formatDisplayName(firstAvailablePokemon.pokemon.nickname)
        : null
    : null;

  const masterRequestCard = pendingMasterRequest && masterReqLabel && (
    <section
      role="region"
      aria-label="Richiesta del Master in Arena"
      className={`pr-card-editorial mx-auto border-2 border-[var(--pr-accent-gold)]/65 ${
        isLivePlayer ? 'max-w-2xl' : 'max-w-3xl'
      }`}
    >
      <div className="p-3.5 text-left text-xs text-[var(--pr-text)]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <BellRing
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[var(--pr-accent-gold)]">
                Richiesta del Master — {masterReqLabel} (
                {pendingMasterRequest.subject === 'trainer'
                  ? 'Allenatore'
                  : 'Pokémon'}
                )
              </p>
              {pendingMasterRequest.reason.trim() && (
                <p className="mt-0.5 text-[var(--pr-text)]">
                  {pendingMasterRequest.reason.trim()}
                </p>
              )}
            </div>
          </div>
          {onDismissMasterRequest && (
            <button
              type="button"
              onClick={onDismissMasterRequest}
              aria-label="Chiudi richiesta del Master"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {pendingMasterRequest.kind === 'arena_reaction' && (
          <div className="mt-2.5 space-y-2">
            <p className="text-[11px] leading-relaxed text-[var(--pr-text-muted)]">
              L&apos;Arena è in attesa: i tiri completi di combattimento non
              sono disponibili finché il Master non avvia una battaglia.
            </p>
            {onCompleteMasterRequest && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onCompleteMasterRequest(
                      `${masterReqLabel} eseguita${
                        reactionActorName ? ` (${reactionActorName})` : ''
                      }`,
                    )
                  }
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Conferma {masterReqLabel}
                </button>
              </div>
            )}
          </div>
        )}

        {pendingMasterRequest.kind === 'switch_pokemon' && (
          <div className="mt-2.5 space-y-2">
            {availableTeam.length > 0 ? (
              <>
                <p className="text-[11px] leading-relaxed text-[var(--pr-text-muted)]">
                  Scegli un Pokémon disponibile in squadra per completare la
                  richiesta del Master.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {availableTeam.map((entry) => {
                    const displayName = formatDisplayName(
                      entry.pokemon.nickname,
                    );
                    return (
                      <button
                        key={entry.refId}
                        type="button"
                        disabled={!onCompleteMasterRequest}
                        onClick={() =>
                          onCompleteMasterRequest?.(
                            `${masterReqLabel}: ${displayName}`,
                          )
                        }
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] px-3 text-xs font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{displayName}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-[11px] leading-relaxed text-[var(--pr-text-muted)]">
                Nessun Pokémon disponibile (non KO) in squadra al momento.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );

  if (isLivePlayer) {
    return (
      <div className="space-y-4">
        {masterRequestCard}
        <section
          role="region"
          aria-label="Stato Arena"
          className="pr-card-editorial pr-sketch-container pr-paper-surface mx-auto max-w-2xl p-6 text-center sm:p-8"
        >
          <img
            src={battleSketchImg}
            alt=""
            aria-hidden="true"
            className="pr-sketch-watermark pr-sketch-subtle right-2 top-1/2 w-56 -translate-y-1/2 object-contain"
          />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]">
            <Swords className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-lg font-extrabold text-[var(--pr-text)] sm:text-xl">
            Nessuna battaglia in corso
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--pr-text-muted)]">
            In attesa che il Master avvii uno scontro in Arena. Appena inizierà
            una lotta, vedrai il pallino rosso pulsante sul tab Arena e il campo
            si aprirà automaticamente.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {masterRequestCard}
      <MasterQuickStartSection
        isLive={isLive}
        isMaster={isMaster}
        onStartBattle={onStartBattle}
        starting={starting}
        defaultAutoRollInitiative={defaultAutoRollInitiative}
      />
    </div>
  );
}
