import { Crown, Shield, Swords, Users } from 'lucide-react';
import battleSketchImg from '../../assets/corebook/sketches/battle.webp';
import type { BattleFormat } from '../../types';

export interface ArenaIdleScreenProps {
  isLive: boolean;
  isMaster: boolean;
  onStartBattle: (format: BattleFormat) => void | Promise<void>;
  starting?: boolean;
}

export function ArenaIdleScreen({
  isLive,
  isMaster,
  onStartBattle,
  starting = false,
}: ArenaIdleScreenProps) {
  const isLivePlayer = isLive && !isMaster;

  if (isLivePlayer) {
    return (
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
        <h2 className="font-display mt-4 text-lg font-extrabold text-[var(--pr-text)] sm:text-xl">
          Nessuna battaglia in corso
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--pr-text-muted)]">
          In attesa che il Master avvii uno scontro in Arena. Appena inizierà una
          lotta, vedrai il pallino rosso pulsante sul tab Arena e il campo si
          aprirà automaticamente.
        </p>
      </section>
    );
  }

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
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson)]">
            <Swords className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-[var(--pr-text)]">
              Nessuna battaglia in corso
            </h2>
            <p className="mt-0.5 text-xs text-[var(--pr-text-muted)] sm:text-sm">
              Avvia uno scontro rapido in 1 clic oppure invia un selvatico,
              un&apos;orda o un PNG dal Pannello Master per aprire
              automaticamente l&apos;Arena.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          disabled={starting}
          onClick={() => void onStartBattle('1v1')}
          className="group flex flex-col items-start gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-surface-alt)] p-4 text-left transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--pr-accent-crimson)]/14 text-[var(--pr-accent-crimson)]">
            <Swords className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <span className="font-display block text-sm font-extrabold text-[var(--pr-text)]">
              Nuova Lotta 1v1
            </span>
            <span className="mt-0.5 block text-xs text-[var(--pr-text-muted)]">
              Duello classico uno contro uno.
            </span>
          </div>
        </button>

        <div className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-alt)] p-4 text-left">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]">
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
              onClick={() => void onStartBattle('2v2')}
              className="pr-btn-secondary min-h-8 flex-1 px-2.5 py-1 text-xs font-bold"
            >
              2v2
            </button>
            <button
              type="button"
              disabled={starting}
              onClick={() => void onStartBattle('horde')}
              className="pr-btn-secondary min-h-8 flex-1 px-2.5 py-1 text-xs font-bold"
            >
              Orda
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={starting}
          onClick={() => void onStartBattle('1v1')}
          className="group flex flex-col items-start gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] p-4 text-left transition-colors hover:border-[var(--pr-accent-gold)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--pr-accent-gold)]/14 text-[var(--pr-accent-gold)]">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <span className="font-display block text-sm font-extrabold text-[var(--pr-text)]">
              Arena Libera / Sandbox
            </span>
            <span className="mt-0.5 block text-xs text-[var(--pr-text-muted)]">
              Apri subito l&apos;Arena per test o scontri improvvisati.
            </span>
          </div>
        </button>
      </div>

      {isLive && (
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-[var(--pr-text-muted)]">
          <Crown className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
          I giocatori vedranno automaticamente la battaglia appena la avvii.
        </p>
      )}
    </section>
  );
}
