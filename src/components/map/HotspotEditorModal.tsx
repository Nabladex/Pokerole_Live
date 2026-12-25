import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, Trash2, X } from 'lucide-react';
import { generateMapEntityId } from '../../services/roomHelpers';
import type {
  ItemCategory,
  MapHotspot,
  MapHotspotActionKind,
  NpcTrainer,
  RoomMapScene,
} from '../../types';
import { FormField } from '../ui/FormField';
import { HOTSPOT_KIND_META } from './hotspotMeta';

interface HotspotEditorModalProps {
  open: boolean;
  hotspot: MapHotspot | null;
  initialCoords: { x: number; y: number } | null;
  maps: readonly RoomMapScene[];
  currentMapId: string;
  npcRoster: readonly NpcTrainer[];
  onClose: () => void;
  onSave: (hotspot: MapHotspot) => Promise<boolean> | boolean | void;
  onDelete?: (hotspotId: string) => Promise<boolean> | boolean | void;
}

const SHOP_CATEGORIES: Array<{ id: ItemCategory | 'all'; label: string }> = [
  { id: 'all', label: 'Tutti gli oggetti' },
  { id: 'pokeball', label: 'Poké Ball' },
  { id: 'healing', label: 'Cure PS' },
  { id: 'status', label: 'Cure Stato' },
  { id: 'berry', label: 'Bacche' },
  { id: 'drink', label: 'Bevande' },
  { id: 'care', label: 'Cura' },
  { id: 'vitamin', label: 'Vitamine' },
  { id: 'evolution', label: 'Evolutivi' },
  { id: 'held', label: 'Tenuti' },
  { id: 'tm', label: 'MT / DT' },
];

export function HotspotEditorModal({
  open,
  hotspot,
  initialCoords,
  maps,
  currentMapId,
  npcRoster,
  onClose,
  onSave,
  onDelete,
}: HotspotEditorModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<MapHotspotActionKind>('info');
  const [description, setDescription] = useState('');
  const [gmNotes, setGmNotes] = useState('');
  const [targetMapId, setTargetMapId] = useState('');
  const [shopTitle, setShopTitle] = useState('');
  const [shopCategory, setShopCategory] = useState<ItemCategory | 'all'>('all');
  const [skillAttribute, setSkillAttribute] = useState('');
  const [skillName, setSkillName] = useState('');
  const [npcId, setNpcId] = useState('');
  const [hiddenFromPlayers, setHiddenFromPlayers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setLabel(hotspot?.label ?? '');
      setKind(hotspot?.kind ?? 'info');
      setDescription(hotspot?.description ?? '');
      setGmNotes(hotspot?.gmNotes ?? '');
      const fallbackTarget =
        maps.find((m) => m.id !== currentMapId)?.id ?? maps[0]?.id ?? '';
      setTargetMapId(hotspot?.targetMapId ?? fallbackTarget);
      setShopTitle(hotspot?.shopTitle ?? '');
      setShopCategory(hotspot?.shopCategory ?? 'all');
      setSkillAttribute(hotspot?.skillAttribute ?? '');
      setSkillName(hotspot?.skillName ?? '');
      setNpcId(hotspot?.npcId ?? '');
      setHiddenFromPlayers(Boolean(hotspot?.hiddenFromPlayers));
      setSaving(false);
      setSubmitError(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, hotspot, maps, currentMapId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const trimmed = label.trim();
    if (!trimmed) return;
    const x = hotspot?.x ?? initialCoords?.x ?? 50;
    const y = hotspot?.y ?? initialCoords?.y ?? 50;
    const next: MapHotspot = {
      id: hotspot?.id ?? generateMapEntityId('hs'),
      label: trimmed,
      kind,
      x,
      y,
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(gmNotes.trim() ? { gmNotes: gmNotes.trim() } : {}),
      ...(kind === 'map_link' && targetMapId ? { targetMapId } : {}),
      ...(kind === 'shop'
        ? {
            ...(shopTitle.trim() ? { shopTitle: shopTitle.trim() } : {}),
            shopCategory,
          }
        : {}),
      ...(kind === 'skill_check'
        ? {
            ...(skillAttribute.trim()
              ? { skillAttribute: skillAttribute.trim() }
              : {}),
            ...(skillName.trim() ? { skillName: skillName.trim() } : {}),
          }
        : {}),
      ...(kind === 'npc' && npcId ? { npcId } : {}),
      ...(hiddenFromPlayers ? { hiddenFromPlayers: true } : {}),
    };
    setSaving(true);
    setSubmitError(null);
    try {
      const ok = await onSave(next);
      if (ok !== false) {
        onClose();
      } else {
        setSubmitError('Salvataggio punto non riuscito. Riprova.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="pr-dialog max-h-[90dvh] w-[min(95vw,30rem)] overflow-y-auto p-0"
    >
      <div className="pr-sheet-header">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-[var(--pr-accent-crimson-text)]" aria-hidden="true" />
          <h2 id={titleId} className="font-display text-base font-bold text-[var(--pr-text)]">
            {hotspot ? 'Modifica Punto Interattivo' : 'Nuovo Punto Interattivo'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi editor punto interattivo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 p-4 text-xs">
        <FormField
          label="Nome del luogo / pin"
          labelClassName="mb-1 block font-bold text-[var(--pr-text)]"
        >
          {({ id }) => (
            <input
              id={id}
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Es. Poké Market, Bar / Club, Sentiero Nord..."
              className="pr-input"
            />
          )}
        </FormField>

        <FormField
          label="Azione al click"
          labelClassName="mb-1 block font-bold text-[var(--pr-text)]"
        >
          {({ id }) => (
            <select
              id={id}
              value={kind}
              onChange={(e) => setKind(e.target.value as MapHotspotActionKind)}
              className="pr-input"
            >
              {(Object.keys(HOTSPOT_KIND_META) as MapHotspotActionKind[]).map((k) => (
                <option key={k} value={k}>
                  {HOTSPOT_KIND_META[k].label}
                </option>
              ))}
            </select>
          )}
        </FormField>

        {kind === 'shop' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <FormField
              label="Titolo negozio"
              labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
            >
              {({ id }) => (
                <input
                  id={id}
                  type="text"
                  value={shopTitle}
                  onChange={(e) => setShopTitle(e.target.value)}
                  placeholder="Es. Emporio del Borgo"
                  className="pr-input"
                />
              )}
            </FormField>
            <FormField
              label="Categoria predefinita"
              labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
            >
              {({ id }) => (
                <select
                  id={id}
                  value={shopCategory}
                  onChange={(e) =>
                    setShopCategory(e.target.value as ItemCategory | 'all')
                  }
                  className="pr-input"
                >
                  {SHOP_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          </div>
        )}

        {kind === 'map_link' && (
          <FormField
            label="Mappa di destinazione"
            labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
          >
            {({ id }) => (
              <select
                id={id}
                value={targetMapId}
                onChange={(e) => setTargetMapId(e.target.value)}
                className="pr-input"
              >
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.id === currentMapId ? '(mappa corrente)' : ''}
                  </option>
                ))}
              </select>
            )}
          </FormField>
        )}

        {kind === 'skill_check' && (
          <div className="grid grid-cols-2 gap-2">
            <FormField
              label="Attributo (opz.)"
              labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
            >
              {({ id }) => (
                <input
                  id={id}
                  type="text"
                  value={skillAttribute}
                  onChange={(e) => setSkillAttribute(e.target.value)}
                  placeholder="es. insight"
                  className="pr-input"
                />
              )}
            </FormField>
            <FormField
              label="Abilità (opz.)"
              labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
            >
              {({ id }) => (
                <input
                  id={id}
                  type="text"
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="es. lore"
                  className="pr-input"
                />
              )}
            </FormField>
          </div>
        )}

        {kind === 'npc' && npcRoster.length > 0 && (
          <FormField
            label="PNG collegato (opz.)"
            labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
          >
            {({ id }) => (
              <select
                id={id}
                value={npcId}
                onChange={(e) => setNpcId(e.target.value)}
                className="pr-input"
              >
                <option value="">Nessuno</option>
                {npcRoster.map((npc) => (
                  <option key={npc.id} value={npc.id}>
                    {npc.name}
                  </option>
                ))}
              </select>
            )}
          </FormField>
        )}

        <FormField
          label="Descrizione visibile ai giocatori"
          labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
        >
          {({ id }) => (
            <textarea
              id={id}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cosa vedono o possono fare i giocatori in questo punto..."
              className="pr-input"
            />
          )}
        </FormField>

        <FormField
          label="Note segrete (solo Master)"
          labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
        >
          {({ id }) => (
            <textarea
              id={id}
              rows={2}
              value={gmNotes}
              onChange={(e) => setGmNotes(e.target.value)}
              placeholder="Trappole, incontri, PNG nascosti..."
              className="pr-input"
            />
          )}
        </FormField>

        <label className="flex items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 font-medium text-[var(--pr-text)]">
          <input
            type="checkbox"
            checked={hiddenFromPlayers}
            onChange={(e) => setHiddenFromPlayers(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
          />
          <span>Nascondi questo pin ai giocatori</span>
        </label>

        {submitError && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
          >
            {submitError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          {hotspot && onDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                if (saving) return;
                setSaving(true);
                setSubmitError(null);
                try {
                  const ok = await onDelete(hotspot.id);
                  if (ok !== false) {
                    onClose();
                  } else {
                    setSubmitError('Rimozione punto non riuscita. Riprova.');
                  }
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-3 text-xs font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Elimina</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-9 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="pr-btn-primary min-h-9 px-4 text-xs disabled:opacity-50"
            >
              {saving ? 'Salvataggio...' : 'Salva Punto'}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
