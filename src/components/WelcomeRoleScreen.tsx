import { useId, useState } from 'react';
import { Crown, Gamepad2, UserRound } from 'lucide-react';
import startersSketchImg from '../assets/corebook/sketches/starters.webp';
import squirtleSketchImg from '../assets/corebook/sketches/squirtle.webp';
import { isPlaceholderTrainerName } from '../services/roomHelpers/shared';
import { useGameStore } from '../store/useGameStore';
import { LanguageSwitch } from './LanguageSwitch';
import {
  D6SuccessIcon,
  HpHeartIcon,
  PokeballIcon,
  RankIcon,
} from './icons';

export function WelcomeRoleScreen() {
  const nameInputId = useId();
  const trainerName = useGameStore((s) => s.trainer.name);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const setUiRole = useGameStore((s) => s.setUiRole);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const setRoomDialogOpen = useGameStore((s) => s.setRoomDialogOpen);
  const teamEmpty = useGameStore((s) => s.team.length === 0);

  const [nameInput, setNameInput] = useState(() =>
    isPlaceholderTrainerName(trainerName) ? '' : trainerName.trim(),
  );

  const cleanName = nameInput.trim();
  const isNameInvalid = isPlaceholderTrainerName(cleanName);

  const handleChoose = (role: 'player' | 'master', openRoom = false) => {
    if (isNameInvalid) return;
    updateTrainer({ name: cleanName });
    setUiRole(role);
    setActiveTab(role === 'master' ? 'master' : 'team');
    if (openRoom) {
      setRoomDialogOpen(true);
    }
  };

  return (
    <section
      aria-labelledby="welcome-title"
      className="mx-auto max-w-4xl px-2 py-4 sm:px-6 sm:py-10"
    >
      {/* Full-viewport paper-sketch backdrops framing the page edges */}
      <img
        src={startersSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-left pr-sketch-backdrop-hero"
      />
      <img
        src={squirtleSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-right pr-sketch-backdrop-hero"
      />

      {/* Hero Cover Header */}
      <div className="pr-card-editorial pr-paper-surface mx-auto max-w-3xl overflow-hidden text-center">
        <div className="relative bg-[#3C3C3B] px-5 py-3 text-center text-white sm:px-7">
          <div className="absolute right-3 top-3 sm:right-4 sm:top-4">
            <LanguageSwitch />
          </div>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-[#B82525] text-white shadow-xs">
            <PokeballIcon size={28} className="shrink-0" />
          </div>
          <p className="mt-2.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#F9EAC7]">
            Corebook 3.0 • Edizione Companion
          </p>
          <h1
            id="welcome-title"
            className="font-display mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
          >
            Benvenuto in Pokérole 3.0 Companion
          </h1>
        </div>
        <div className="px-5 py-3.5 sm:px-7">
          <p className="mx-auto max-w-xl text-sm text-[var(--pr-text-muted)]">
            Inserisci il tuo nome e scegli come vuoi giocare. Potrai cambiare ruolo
            dalla barra in alto quando non sei in una Stanza Live.
          </p>
        </div>
      </div>

      {/* Trainer Name Input Card */}
      <div
        className="mt-5 rounded-2xl border bg-[var(--pr-surface)] p-4 sm:p-5"
        style={{
          boxShadow: 'var(--pr-shadow-card)',
          borderColor: isNameInvalid
            ? 'color-mix(in oklab, var(--pr-accent-crimson) 52%, var(--pr-border))'
            : 'color-mix(in oklab, var(--pr-accent-teal) 58%, var(--pr-border))',
        }}
      >
        <label
          htmlFor={nameInputId}
          className="flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]"
        >
          <UserRound
            className="h-4 w-4 shrink-0"
            style={{
              color: isNameInvalid
                ? 'var(--pr-accent-crimson)'
                : 'var(--pr-accent-teal)',
            }}
            aria-hidden="true"
          />
          <span>Come ti chiami? (Nome Allenatore o Master)</span>
        </label>
        <input
          id={nameInputId}
          type="text"
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder="Es. Marco, Giulia, Prof. Oak..."
          autoComplete="nickname"
          aria-invalid={isNameInvalid}
          aria-describedby={`${nameInputId}-hint`}
          className="mt-2.5 w-full rounded-xl border bg-[var(--pr-surface-inset)] px-3.5 py-2.5 text-sm text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] transition-colors"
          style={{
            borderColor: isNameInvalid
              ? 'color-mix(in oklab, var(--pr-accent-crimson) 50%, var(--pr-border-strong))'
              : 'color-mix(in oklab, var(--pr-accent-teal) 60%, var(--pr-border-strong))',
          }}
        />
        {isNameInvalid ? (
          <p
            id={`${nameInputId}-hint`}
            className="mt-2 text-xs font-medium"
            style={{
              color:
                'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
            }}
          >
            Inserisci un nome personale (min. 2 caratteri, evita &apos;Alex&apos; o
            &apos;Allenatore&apos;) per evitare duplicati nelle Stanze Live.
          </p>
        ) : (
          <p
            id={`${nameInputId}-hint`}
            className="mt-2 text-xs font-semibold"
            style={{
              color:
                'color-mix(in oklab, var(--pr-accent-teal) 80%, var(--pr-text))',
            }}
          >
            Perfetto, {cleanName}! Ora scegli il tuo ruolo qui sotto.
          </p>
        )}
      </div>

      {/* Role Cards */}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {/* Player Card */}
        <div className="pr-card-editorial flex flex-col">
          <div className="flex flex-1 flex-col p-5">
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-xl border text-[var(--pr-accent-teal)]"
                style={{
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-teal) 14%, var(--pr-surface-alt))',
                  borderColor:
                    'color-mix(in oklab, var(--pr-accent-teal) 42%, var(--pr-border))',
                }}
              >
                <PokeballIcon size={24} className="shrink-0" />
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                <HpHeartIcon
                  size={13}
                  className="shrink-0 text-[var(--pr-accent-emerald)]"
                />
                <span>Giocatore</span>
              </div>
            </div>

            <h2 className="font-display mt-3.5 flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
              <Gamepad2
                className="h-5 w-5 shrink-0 text-[var(--pr-accent-teal)]"
                aria-hidden="true"
              />
              <span>Sono un Giocatore</span>
            </h2>
            <p className="mt-1.5 flex-1 text-sm text-[var(--pr-text-muted)]">
              Interfaccia semplice in stile videogioco Pokémon: schede di
              riepilogo, menu di battaglia a 4 azioni.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={isNameInvalid}
                onClick={() => handleChoose('player', false)}
                className="min-h-11 rounded-xl px-4 text-sm font-bold text-[var(--pr-on-teal)] shadow-xs transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ backgroundColor: 'var(--pr-accent-teal)' }}
              >
                {teamEmpty ? 'Inizia: aggiungi il primo Pokémon' : 'Inizia come Giocatore'}
              </button>
              <button
                type="button"
                disabled={isNameInvalid}
                onClick={() => handleChoose('player', true)}
                className="min-h-11 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-4 text-sm font-semibold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Entra in Stanza Live
              </button>
            </div>
          </div>
        </div>

        {/* Master Card */}
        <div className="pr-card-editorial flex flex-col">
          <div className="flex flex-1 flex-col p-5">
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-xl border text-[var(--pr-accent-crimson-text)]"
                style={{
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-crimson) 14%, var(--pr-surface-alt))',
                  borderColor:
                    'color-mix(in oklab, var(--pr-accent-crimson) 42%, var(--pr-border))',
                }}
              >
                <D6SuccessIcon size={24} className="shrink-0" />
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                <RankIcon
                  rank="master"
                  size={13}
                  className="shrink-0 text-[var(--pr-accent-gold)]"
                />
                <span>Master</span>
              </div>
            </div>

            <h2 className="font-display mt-3.5 flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
              <Crown
                className="h-5 w-5 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>Sono il Master</span>
            </h2>
            <p className="mt-1.5 flex-1 text-sm text-[var(--pr-text-muted)]">
              Interfaccia completa e tattica con Pannello Master, generatore di
              incontri e tutti i controlli visibili.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={isNameInvalid}
                onClick={() => handleChoose('master', false)}
                className="min-h-11 rounded-xl bg-[var(--pr-accent-crimson)] px-4 text-sm font-bold text-[var(--pr-on-crimson)] shadow-xs transition-colors hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Inizia come Master
              </button>
              <button
                type="button"
                disabled={isNameInvalid}
                onClick={() => handleChoose('master', true)}
                className="min-h-11 rounded-xl border px-4 text-sm font-semibold transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  borderColor:
                    'color-mix(in oklab, var(--pr-accent-gold) 55%, var(--pr-border-strong))',
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface-alt))',
                  color:
                    'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
                }}
              >
                Crea Stanza Live
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
