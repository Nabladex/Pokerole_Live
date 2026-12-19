import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Loader2,
  LogOut,
  Radio,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  isPlaceholderTrainerName,
  normalizeRoomCode,
} from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { RankBadge } from './RankBadge';

interface LiveRoomDialogProps {
  open: boolean;
  onClose: () => void;
}

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function LiveRoomDialog({ open, onClose }: LiveRoomDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const joinNameInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const joinCodeId = useId();
  const joinNameId = useId();
  const masterNameId = useId();
  const copyTimerRef = useRef<number | null>(null);

  const trainer = useGameStore((s) => s.trainer);
  const updateTrainer = useGameStore((s) => s.updateTrainer);

  const status = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const role = useRoomStore((s) => s.role);
  const playerId = useRoomStore((s) => s.playerId);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const isOnline = useRoomStore((s) => s.isOnline);
  const errorMessage = useRoomStore((s) => s.errorMessage);
  const pendingNameConflict = useRoomStore((s) => s.pendingNameConflict);
  const clearError = useRoomStore((s) => s.clearError);
  const clearPendingNameConflict = useRoomStore(
    (s) => s.clearPendingNameConflict,
  );
  const createRoom = useRoomStore((s) => s.createRoom);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const initialCleanName = isPlaceholderTrainerName(trainer.name)
    ? ''
    : trainer.name.trim();
  const [masterTrainerName, setMasterTrainerName] = useState(initialCleanName);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinTrainerName, setJoinTrainerName] = useState(initialCleanName);
  const [wasOpen, setWasOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const [copyFeedbackSeq, setCopyFeedbackSeq] = useState(0);

  if (open && !wasOpen) {
    setWasOpen(true);
    const nextName = isPlaceholderTrainerName(trainer.name)
      ? ''
      : trainer.name.trim();
    setMasterTrainerName(nextName);
    setJoinTrainerName(nextName);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    clearPendingNameConflict();
    onClose();
  };

  const isInRoom = Boolean(
    roomCode && (status === 'connected' || status === 'reconnecting'),
  );
  const isBusy = status === 'connecting';

  const cleanMasterName = masterTrainerName.trim();
  const isMasterNameInvalid = isPlaceholderTrainerName(cleanMasterName);
  const cleanJoinName = joinTrainerName.trim();
  const isJoinNameInvalid = isPlaceholderTrainerName(cleanJoinName);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(roomCode);
      ok = true;
    } catch {
      ok = legacyCopyText(roomCode);
    }
    setCopyStatus(ok ? 'copied' : 'failed');
    setCopyFeedbackSeq((n) => n + 1);
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isMasterNameInvalid) return;
    clearError();
    clearPendingNameConflict();
    if (cleanMasterName !== trainer.name.trim()) {
      updateTrainer({ name: cleanMasterName });
    }
    await createRoom(cleanMasterName);
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isJoinNameInvalid || !joinCodeInput.trim()) return;
    clearError();
    if (cleanJoinName !== trainer.name.trim()) {
      updateTrainer({ name: cleanJoinName });
    }
    await joinRoom(joinCodeInput, cleanJoinName, {
      requireReclaimConfirmation: true,
    });
  };

  const handleConfirmReclaim = async () => {
    if (isJoinNameInvalid || !joinCodeInput.trim()) return;
    clearError();
    if (cleanJoinName !== trainer.name.trim()) {
      updateTrainer({ name: cleanJoinName });
    }
    await joinRoom(joinCodeInput, cleanJoinName, {
      requireReclaimConfirmation: true,
      confirmReclaimExistingName: true,
    });
  };

  const handleRejectReclaim = () => {
    clearPendingNameConflict();
    window.setTimeout(() => {
      joinNameInputRef.current?.focus();
      joinNameInputRef.current?.select();
    }, 0);
  };

  const handleLeaveRoom = async () => {
    clearError();
    clearPendingNameConflict();
    await leaveRoom();
  };

  const participants = roomDoc
    ? Object.values(roomDoc.players ?? {}).sort((a, b) => {
        if (a.role === 'master' && b.role !== 'master') return -1;
        if (b.role === 'master' && a.role !== 'master') return 1;
        return a.trainerName.localeCompare(b.trainerName, 'it');
      })
    : [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="max-h-[90dvh] overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Radio
            className={`h-5 w-5 ${
              isInRoom
                ? status === 'reconnecting'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
                : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
          <h2 id={titleId} className="text-lg font-bold text-slate-100">
            Stanza Live Multiplayer
          </h2>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Chiudi modale Stanza Live"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#262f40] hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 p-5">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isInRoom && roomCode ? (
          <div className="space-y-4">
            {/* Active Room Status Card */}
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isOnline && status === 'connected' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                      <span
                        className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"
                        aria-hidden="true"
                      />
                      Connesso Live
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Riconnessione / Offline
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                      role === 'master'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'bg-sky-500/20 text-sky-200'
                    }`}
                  >
                    {role === 'master' && (
                      <Crown className="h-3 w-3" aria-hidden="true" />
                    )}
                    {role === 'master' ? 'Master' : 'Giocatore'}
                  </span>
                </div>

                <span className="text-xs text-slate-400">
                  {participants.length}{' '}
                  {participants.length === 1 ? 'partecipante' : 'partecipanti'}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#303a4f] bg-[#151922] px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">
                    Codice Stanza
                  </div>
                  <code className="font-mono-num text-xl font-bold tracking-wider text-slate-100">
                    {roomCode}
                  </code>
                </div>

                <div className="relative flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    aria-label="Copia codice stanza"
                    className="inline-flex min-h-8 min-w-8 items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#262f40]"
                  >
                    {copyStatus === 'copied' ? (
                      <Check
                        className="h-3.5 w-3.5 text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                    )}
                    <span>
                      {copyStatus === 'copied'
                        ? 'Copiato'
                        : copyStatus === 'failed'
                          ? 'Errore'
                          : 'Copia'}
                    </span>
                  </button>
                  <span
                    role="status"
                    className={`sr-only transition-opacity ${
                      copyStatus === 'idle' ? 'opacity-0' : 'opacity-100'
                    }`}
                  >
                    {copyStatus === 'copied'
                      ? `Codice stanza ${roomCode} copiato${copyFeedbackSeq % 2 === 0 ? '' : '\u00A0'}`
                      : copyStatus === 'failed'
                        ? `Copia non riuscita${copyFeedbackSeq % 2 === 0 ? '' : '\u00A0'}`
                        : ''}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-400">
                Condividi questo codice con i tuoi amici per sincronizzare Arena,
                squadre, tiri di dado e catture in tempo reale.
              </p>
            </div>

            {/* Participants Roster */}
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Partecipanti nella Stanza ({participants.length})</span>
              </h3>

              <ul className="space-y-2">
                {participants.map((p) => {
                  const isMe = p.playerId === playerId;
                  return (
                    <li
                      key={p.playerId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#283142] bg-[#10141c] px-3.5 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-100">
                          {p.trainerName}
                        </span>
                        {isMe && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            Tu
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            p.role === 'master'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-[#1c222e] text-slate-300'
                          }`}
                        >
                          {p.role === 'master' ? 'Master' : 'Giocatore'}
                        </span>
                        <RankBadge rank={p.trainerRank} />
                      </div>

                      <span className="font-mono-num text-xs text-slate-400">
                        {p.team.length}{' '}
                        {p.team.length === 1 ? 'Pokémon' : 'Pokémon'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#283142] pt-4">
              <p className="text-xs text-slate-400">
                Uscendo tornerai in modalità locale senza perdere la tua squadra.
              </p>

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-bold text-red-200 hover:bg-red-500/25"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Esci dalla Stanza</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingNameConflict && (
              <div
                role="alertdialog"
                aria-labelledby={`${joinNameId}-conflict-title`}
                className="space-y-3 rounded-xl border border-amber-400/60 bg-amber-500/15 p-4 text-sm text-amber-50"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h3
                      id={`${joinNameId}-conflict-title`}
                      className="text-sm font-bold text-amber-100"
                    >
                      Nome già presente nella stanza
                    </h3>
                    <p className="text-xs leading-relaxed text-amber-100/90">
                      Esiste già un profilo chiamato{' '}
                      <strong className="font-bold text-white">
                        {pendingNameConflict.existingName}
                      </strong>{' '}
                      in questa stanza ({pendingNameConflict.teamCount} Pokémon, ruolo{' '}
                      {pendingNameConflict.role === 'master'
                        ? 'Master'
                        : 'Giocatore'}
                      ). Sei tu che stai rientrando da un altro dispositivo?
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleConfirmReclaim()}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                  >
                    {isBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>Sì, riprendi il mio profilo</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRejectReclaim}
                    className="inline-flex min-h-9 items-center justify-center rounded-lg border border-amber-300/40 bg-[#151922] px-3.5 text-xs font-semibold text-amber-100 transition-colors hover:bg-[#1c222e] disabled:opacity-50"
                  >
                    No, cambio nome
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Option 1: Create Room (Master) */}
              <form
                onSubmit={handleCreateRoom}
                className="flex flex-col justify-between space-y-4 rounded-xl border border-[#283142] bg-[#10141c] p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Crown className="h-5 w-5 text-amber-400" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-100">
                      1. Crea Stanza (Master)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    Genera un codice stanza breve (es.{' '}
                    <code className="font-mono-num text-slate-300">PIKA-4821</code>
                    ) e condividilo con il gruppo.
                  </p>

                  <div>
                    <label
                      htmlFor={masterNameId}
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Nome Master / Allenatore
                    </label>
                    <input
                      id={masterNameId}
                      type="text"
                      required
                      value={masterTrainerName}
                      onChange={(e) => {
                        setMasterTrainerName(e.target.value);
                        if (pendingNameConflict) clearPendingNameConflict();
                      }}
                      placeholder="Es. Prof. Oak, Marco..."
                      aria-invalid={isMasterNameInvalid}
                      className={`w-full rounded-lg border bg-[#151922] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 ${
                        isMasterNameInvalid
                          ? 'border-amber-500/50'
                          : 'border-[#303a4f]'
                      }`}
                    />
                    {isMasterNameInvalid && (
                      <p className="mt-1 text-[11px] text-amber-200/90">
                        Inserisci il tuo nome reale (min. 2 caratteri, evita
                        &apos;Alex&apos; o &apos;Allenatore&apos;).
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || isMasterNameInvalid}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Crown className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Crea Stanza Live</span>
                </button>
              </form>

              {/* Option 2: Join Room (Player) */}
              <form
                onSubmit={handleJoinRoom}
                className="flex flex-col justify-between space-y-4 rounded-xl border border-[#283142] bg-[#10141c] p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-sky-400" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-100">
                      2. Entra in Stanza (Giocatore)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    Inserisci il codice fornito dal Master per collegare la tua
                    squadra in tempo reale.
                  </p>

                  <div>
                    <label
                      htmlFor={joinCodeId}
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Codice Stanza
                    </label>
                    <input
                      id={joinCodeId}
                      type="text"
                      required
                      value={joinCodeInput}
                      onChange={(e) => {
                        setJoinCodeInput(normalizeRoomCode(e.target.value));
                        if (pendingNameConflict) clearPendingNameConflict();
                      }}
                      placeholder="Es. PIKA-4821"
                      autoComplete="off"
                      className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-sm uppercase tracking-wider text-slate-100 placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={joinNameId}
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Il tuo Nome Allenatore
                    </label>
                    <input
                      ref={joinNameInputRef}
                      id={joinNameId}
                      type="text"
                      required
                      value={joinTrainerName}
                      onChange={(e) => {
                        setJoinTrainerName(e.target.value);
                        if (pendingNameConflict) clearPendingNameConflict();
                      }}
                      placeholder="Es. Marco, Giulia..."
                      aria-invalid={isJoinNameInvalid}
                      className={`w-full rounded-lg border bg-[#151922] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 ${
                        isJoinNameInvalid
                          ? 'border-amber-500/50'
                          : 'border-[#303a4f]'
                      }`}
                    />
                    {isJoinNameInvalid && (
                      <p className="mt-1 text-[11px] text-amber-200/90">
                        Inserisci il tuo nome reale (min. 2 caratteri, evita
                        &apos;Alex&apos; o &apos;Allenatore&apos;).
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || isJoinNameInvalid || !joinCodeInput.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#e5484d] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#f2555a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Unisciti alla Stanza</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
