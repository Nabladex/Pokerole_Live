import { useEffect, useId, useRef } from 'react';
import { Database, HardDrive, ShieldCheck, Sparkles, X } from 'lucide-react';

interface PrivacyDialogProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyDialog({ open, onClose }: PrivacyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="max-h-[90dvh] w-[min(95vw,36rem)] overflow-hidden rounded-2xl border border-[#283142] bg-[#151922] p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-500/35 bg-sky-500/15">
              <ShieldCheck className="h-5 w-5 text-sky-300" aria-hidden="true" />
            </div>
            <div>
              <h2 id={titleId} className="text-base font-bold text-slate-100">
                Privacy &amp; Trasparenza
              </h2>
              <p className="text-[11px] text-slate-400">
                Pokérole Live • v3.0.0
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi informativa privacy"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 transition-colors hover:bg-[#262f40] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs leading-relaxed text-slate-300">
          <section className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
            <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-slate-100">
              <HardDrive className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Modalità Locale</span>
            </h3>
            <p>
              Tutti i dati di squadra, Allenatore, Pokédex e Diario restano
              esclusivamente nel <code className="text-emerald-200">localStorage</code>{' '}
              del tuo browser. Non è richiesto alcun account, non sono presenti
              pubblicità né cookie di tracciamento.
            </p>
          </section>

          <section className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
            <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-slate-100">
              <Database className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Stanze Live (Firebase Firestore)</span>
            </h3>
            <p>
              Entrando o creando una Stanza Live, solo i dati di gioco della
              stanza (nomi Allenatore, squadre, Arena, Diario, Gare e Snapshot)
              vengono sincronizzati su Google Firebase Firestore sotto il codice
              stanza scelto. Ti consigliamo di non inserire dati personali
              sensibili nelle note o nel Diario.
            </p>
          </section>

          <section className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
            <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-slate-100">
              <ShieldCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Controllo dei dati</span>
            </h3>
            <p>
              Puoi esportare in qualsiasi momento un backup completo in formato
              JSON oppure cancellare tutti i dati salvati sul dispositivo tramite
              il pulsante <strong>Reset Sessione Locale</strong> nella barra
              superiore.
            </p>
          </section>

          <section className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-100/90">
            <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-amber-200">
              <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>Nota Fan-Made</span>
            </h3>
            <p>
              Pokérole Live è un progetto amatoriale gratuito e non affiliato a
              Nintendo, Creatures, GAME FREAK, The Pokémon Company o agli autori
              ufficiali di Pokérole.
            </p>
          </section>
        </div>

        <div className="flex justify-end border-t border-[#283142] bg-[#10141c] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-[#262f40]"
          >
            Chiudi
          </button>
        </div>
      </div>
    </dialog>
  );
}
