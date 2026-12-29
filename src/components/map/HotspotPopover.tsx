import { useId } from 'react';
import {
  Dices,
  Edit3,
  EyeOff,
  Heart,
  ShoppingBag,
  Signpost,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { getLocalizedSubtreeLangProps } from '../../i18n/unlocalizedLang';
import type { MapHotspot, RoomMapScene } from '../../types';
import { useModalDialog } from '../ui/useModalDialog';
import { HOTSPOT_KIND_META } from './hotspotMeta';

interface HotspotPopoverProps {
  hotspot: MapHotspot | null;
  maps: readonly RoomMapScene[];
  isMaster: boolean;
  onClose: () => void;
  onOpenShop: (hotspot: MapHotspot) => void;
  onNavigateMap: (targetMapId: string, syncRoom: boolean) => void;
  onOpenArena: () => void;
  onOpenPokecenter: () => void;
  onOpenSkillCheck: (hotspot: MapHotspot) => void;
  onEdit: (hotspot: MapHotspot) => void;
}

export function HotspotPopover({
  hotspot,
  maps,
  isMaster,
  onClose: onCloseProp,
  onOpenShop,
  onNavigateMap,
  onOpenArena,
  onOpenPokecenter,
  onOpenSkillCheck,
  onEdit,
}: HotspotPopoverProps) {
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open: Boolean(hotspot), onClose: onCloseProp });
  const titleId = useId();
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);

  if (!hotspot) return null;

  const meta = HOTSPOT_KIND_META[hotspot.kind] ?? HOTSPOT_KIND_META.info;
  const Icon = meta.icon;
  const targetMap = hotspot.targetMapId
    ? maps.find((m) => m.id === hotspot.targetMapId)
    : undefined;

  return (
    <dialog
      {...localizedLangProps}
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="pr-dialog w-[min(94vw,26rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
          style={{ backgroundColor: meta.color, color: meta.inkColor }}
        >
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display truncate text-base font-extrabold leading-tight"
            >
              {hotspot.label}
            </h2>
            <p className="text-[11px] font-semibold">
              {t(meta.labelKey)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('map.hotspotPopover.closeAria')}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            meta.inkColor === '#111110'
              ? 'bg-black/15 text-[#111110] hover:bg-black/25'
              : 'bg-black/20 text-white hover:bg-black/35'
          }`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 text-xs text-[var(--pr-text)]">
        {hotspot.hiddenFromPlayers && isMaster && (
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-text)]">
            <EyeOff className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold-text)]" aria-hidden="true" />
            <span>{t('map.hotspotPopover.hiddenFromPlayers')}</span>
          </div>
        )}

        {hotspot.description ? (
          <p className="leading-relaxed text-[var(--pr-text)]">
            {hotspot.description}
          </p>
        ) : (
          <p className="italic text-[var(--pr-text-muted)]">
            {t('map.hotspotPopover.noDescription')}
          </p>
        )}

        {isMaster && hotspot.gmNotes && (
          <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              {t('map.hotspotPopover.gmNotesHeading')}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--pr-text)]">
              {hotspot.gmNotes}
            </p>
          </div>
        )}

        {hotspot.kind === 'skill_check' && (hotspot.skillAttribute || hotspot.skillName) && (
          <p className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
            {t('map.hotspotPopover.suggestedCheck')}{' '}
            <span className="text-[var(--pr-text)]">
              {[hotspot.skillAttribute, hotspot.skillName].filter(Boolean).join(' + ')}
            </span>
          </p>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {hotspot.kind === 'shop' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShop(hotspot);
              }}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-gold)] px-3 text-xs font-extrabold text-[var(--pr-on-gold)] hover:opacity-95"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>
                {t('map.hotspotPopover.openShop', {
                  title:
                    hotspot.shopTitle || t('map.hotspotPopover.defaultShopTitle'),
                })}
              </span>
            </button>
          )}

          {hotspot.kind === 'map_link' && targetMap && (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateMap(targetMap.id, false);
                }}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#267D73] px-3 text-xs font-extrabold text-white hover:opacity-95"
              >
                <Signpost className="h-4 w-4" aria-hidden="true" />
                <span>
                  {t('map.hotspotPopover.goToMap', { name: targetMap.name })}
                </span>
              </button>
              {isMaster && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateMap(targetMap.id, true);
                  }}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#267D73] bg-[#267D73]/12 px-3 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[#267D73]/22"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t('map.hotspotPopover.moveRoomToMap', {
                      name: targetMap.name,
                    })}
                  </span>
                </button>
              )}
            </>
          )}

          {hotspot.kind === 'arena' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenArena();
              }}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#B82525] px-3 text-xs font-extrabold text-white hover:opacity-95"
            >
              <Swords className="h-4 w-4" aria-hidden="true" />
              <span>{t('map.hotspotPopover.openArena')}</span>
            </button>
          )}

          {hotspot.kind === 'pokecenter' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPokecenter();
              }}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#1E6B40] px-3 text-xs font-extrabold text-white hover:opacity-95"
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
              <span>{t('map.hotspotPopover.openPokecenter')}</span>
            </button>
          )}

          {hotspot.kind === 'skill_check' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSkillCheck(hotspot);
              }}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#844294] px-3 text-xs font-extrabold text-white hover:opacity-95"
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
              <span>{t('map.hotspotPopover.openSkillCheck')}</span>
            </button>
          )}

          {isMaster && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(hotspot);
              }}
              className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('map.hotspotPopover.editHotspot')}</span>
            </button>
          )}
        </div>
      </div>
      </div>
    </dialog>
  );
}
