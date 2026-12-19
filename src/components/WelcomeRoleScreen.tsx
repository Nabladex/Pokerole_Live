import { useId, useState } from 'react';
import { Crown, Gamepad2, UserRound } from 'lucide-react';
import { isPlaceholderTrainerName } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';

export function WelcomeRoleScreen() {
  const nameInputId = useId();
  const trainerName = useGameStore((s) => s.trainer.name);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const setUiRole = useGameStore((s) => s.setUiRole);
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
    if (openRoom) {
      setRoomDialogOpen(true);
    }
  };

  return (
    <section
      aria-labelledby="welcome-title"
      className="mx-auto max-w-3xl py-4 sm:py-10"
    >
      <div className="text-center">
        <h1
          id="welcome-title"
          className="font-display text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl"
        >
          Benvenuto in Pokérole 3.0 Companion
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Inserisci il tuo nome e scegli come vuoi giocare. Potrai cambiare ruolo
          dalla barra in alto quando non sei in una Stanza Live.
        </p>
      </div>

      <div className="mt-6 rounded-2xl border border-[#283142] bg-[#151922] p-4 sm:p-5">
        <label
          htmlFor={nameInputId}
          className="flex items-center gap-2 text-sm font-bold text-slate-100"
        >
          <UserRound className="h-4 w-4 text-sky-400" aria-hidden="true" />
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
          className={`mt-2 w-full rounded-xl border bg-[#10141c] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
            isNameInvalid
              ? 'border-amber-500/50 focus:ring-amber-400/50'
              : 'border-emerald-500/50 focus:ring-emerald-400/50'
          }`}
        />
        {isNameInvalid ? (
          <p
            id={`${nameInputId}-hint`}
            className="mt-2 text-xs font-medium text-amber-200/90"
          >
            Inserisci un nome personale (min. 2 caratteri, evita &apos;Alex&apos; o
            &apos;Allenatore&apos;) per evitare duplicati nelle Stanze Live.
          </p>
        ) : (
          <p
            id={`${nameInputId}-hint`}
            className="mt-2 text-xs font-medium text-emerald-300/90"
          >
            Perfetto, {cleanName}! Ora scegli il tuo ruolo qui sotto.
          </p>
        )}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col rounded-2xl border border-[#283142] bg-[#151922] p-5">
          <Gamepad2 className="h-8 w-8 text-emerald-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-slate-100">
            Sono un Giocatore
          </h2>
          <p className="mt-1 flex-1 text-sm text-slate-400">
            Interfaccia semplice in stile videogioco Pokémon: schede di
            riepilogo, menu di battaglia a 4 azioni.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={isNameInvalid}
              onClick={() => handleChoose('player', false)}
              className="min-h-11 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {teamEmpty ? 'Inizia: aggiungi il primo Pokémon' : 'Inizia come Giocatore'}
            </button>
            <button
              type="button"
              disabled={isNameInvalid}
              onClick={() => handleChoose('player', true)}
              className="min-h-11 rounded-lg border border-[#303a4f] px-4 text-sm font-semibold text-slate-200 transition-colors hover:bg-[#1c222e] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Entra in Stanza Live
            </button>
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-[#283142] bg-[#151922] p-5">
          <Crown className="h-8 w-8 text-amber-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-slate-100">
            Sono il Master
          </h2>
          <p className="mt-1 flex-1 text-sm text-slate-400">
            Interfaccia completa e tattica con Pannello Master, generatore di
            incontri e tutti i controlli visibili.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={isNameInvalid}
              onClick={() => handleChoose('master', false)}
              className="min-h-11 rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Inizia come Master
            </button>
            <button
              type="button"
              disabled={isNameInvalid}
              onClick={() => handleChoose('master', true)}
              className="min-h-11 rounded-lg border border-amber-400/50 px-4 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/10 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Crea Stanza Live
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
