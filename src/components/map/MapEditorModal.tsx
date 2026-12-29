import { useEffect, useId, useMemo, useState } from 'react';
import { Image as ImageIcon, Map as MapIcon, Trash2, Upload, X } from 'lucide-react';
import { useI18n, type TranslationKey } from '../../i18n';
import { getLocalizedSubtreeLangProps } from '../../i18n/unlocalizedLang';
import {
  clampGridCols,
  clampGridRows,
  generateMapEntityId,
  type MapSceneMetadataPatch,
} from '../../services/roomHelpers';
import { useRoomStore } from '../../store/useRoomStore';
import {
  MAX_MAP_ASSET_DATA_URL_BYTES,
  MAX_ROOM_IMAGES_BYTES,
  compressMapImageFile,
  estimateDataUrlBytes,
  estimateMapImagesBytes,
  estimateRoomImagesBytes,
  formatRoomImageBudgetError,
  isDataUrl,
  isValidExternalImageUrl,
  validateMapSceneRoomBudget,
} from '../../utils/mapImage';
import type {
  MapBackgroundKind,
  MapMode,
  MapPresetId,
  RoomMapScene,
} from '../../types';
import { CheckboxField } from '../ui/CheckboxField';
import { FileUploadButton } from '../ui/FileUploadButton';
import { FormField } from '../ui/FormField';
import { StatusMessage } from '../ui/StatusMessage';
import { useModalDialog } from '../ui/useModalDialog';
import { MapToggleButton } from './MapToggleButton';

interface MapEditorModalProps {
  open: boolean;
  editingMap: RoomMapScene | null;
  allMaps: readonly RoomMapScene[];
  isRoomLive?: boolean;
  onClose: () => void;
  onSave: (
    scene: RoomMapScene,
    setActive: boolean,
  ) => Promise<boolean> | boolean | void;
  onPatch?: (
    mapId: string,
    patch: MapSceneMetadataPatch,
  ) => Promise<boolean> | boolean | void;
  onDelete?: (mapId: string) => Promise<boolean> | boolean | void;
}

const PRESETS: Array<{ id: MapPresetId; labelKey: TranslationKey }> = [
  { id: 'summer-resort-town', labelKey: 'map.preset.name.summerResortTown' },
  { id: 'battlefield-village', labelKey: 'map.preset.name.battlefieldVillage' },
  { id: 'emerald-clearing', labelKey: 'map.preset.name.emeraldClearing' },
  { id: 'blank-grid', labelKey: 'map.preset.name.blankGrid' },
];

export function MapEditorModal({
  open,
  editingMap,
  allMaps,
  isRoomLive = false,
  onClose: onCloseProp,
  onSave,
  onPatch,
  onDelete,
}: MapEditorModalProps) {
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp });
  const titleId = useId();
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const roomMapState = useRoomStore((s) =>
    isRoomLive ? s.roomDoc?.mapState : undefined,
  );
  const roomPlayers = useRoomStore((s) =>
    isRoomLive ? s.roomDoc?.players : undefined,
  );
  const roomNpcRoster = useRoomStore((s) =>
    isRoomLive ? s.roomDoc?.npcRoster : undefined,
  );

  const [name, setName] = useState('');
  const [mode, setMode] = useState<MapMode>('exploration');
  const [backgroundKind, setBackgroundKind] =
    useState<MapBackgroundKind>('preset');
  const [presetId, setPresetId] = useState<MapPresetId>('summer-resort-town');
  const [imageUrl, setImageUrl] = useState('');
  const [imageAssetId, setImageAssetId] = useState('');
  const [externalUrlDraft, setExternalUrlDraft] = useState('');
  const cachedAssetUrl = useRoomStore((s) =>
    isRoomLive && imageAssetId ? s.mapAssetUrlsById[imageAssetId] : undefined,
  );
  const ensureRoomMapAssetLoaded = useRoomStore(
    (s) => s.ensureRoomMapAssetLoaded,
  );
  const [aspectRatio, setAspectRatio] = useState(1.35);
  const [showGrid, setShowGrid] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [gridCols, setGridCols] = useState(12);
  const [gridRows, setGridRows] = useState(8);
  const [metersPerCell, setMetersPerCell] = useState(1.5);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastSyncKey, setLastSyncKey] = useState<string>('');

  const syncKey = open ? `open:${editingMap?.id ?? 'new'}:${editingMap?.imageAssetId ?? ''}:${editingMap?.imageUrl ?? ''}` : '';
  if (open && syncKey !== lastSyncKey) {
    setLastSyncKey(syncKey);
    setName(editingMap?.name ?? '');
    setMode(editingMap?.mode ?? 'exploration');
    setBackgroundKind(editingMap?.backgroundKind ?? 'preset');
    setPresetId(editingMap?.presetId ?? 'summer-resort-town');
    setImageUrl(editingMap?.imageUrl ?? '');
    setImageAssetId(editingMap?.imageAssetId ?? '');
    setExternalUrlDraft(
      editingMap?.imageUrl && !isDataUrl(editingMap.imageUrl)
        ? editingMap.imageUrl
        : '',
    );
    setAspectRatio(editingMap?.aspectRatio ?? 1.35);
    setShowGrid(editingMap?.showGrid ?? false);
    setSnapToGrid(editingMap?.snapToGrid ?? false);
    setGridCols(editingMap?.gridCols ?? 12);
    setGridRows(editingMap?.gridRows ?? 8);
    setMetersPerCell(editingMap?.metersPerCell ?? 1.5);
    setUploadError(null);
    setSubmitError(null);
    setSaving(false);
  } else if (!open && lastSyncKey !== '') {
    setLastSyncKey('');
  }

  useEffect(() => {
    if (
      open &&
      isRoomLive &&
      editingMap?.imageAssetId &&
      !editingMap.imageUrl &&
      useRoomStore.getState().roomCode
    ) {
      void ensureRoomMapAssetLoaded(editingMap.imageAssetId);
    }
  }, [open, editingMap, isRoomLive, ensureRoomMapAssetLoaded]);

  const replacedMapBgBytes =
    editingMap?.imageUrl && isDataUrl(editingMap.imageUrl)
      ? estimateDataUrlBytes(editingMap.imageUrl)
      : 0;
  const baseImagesBytes = useMemo(() => {
    if (!open) return 0;
    if (isRoomLive && (roomMapState || roomPlayers || roomNpcRoster)) {
      return Math.max(
        0,
        estimateRoomImagesBytes({
          mapState: roomMapState,
          players: roomPlayers,
          npcRoster: roomNpcRoster,
        }) - replacedMapBgBytes,
      );
    }
    return Math.max(0, estimateMapImagesBytes(allMaps) - replacedMapBgBytes);
  }, [
    open,
    isRoomLive,
    roomMapState,
    roomPlayers,
    roomNpcRoster,
    allMaps,
    replacedMapBgBytes,
  ]);
  const currentImgBytes = isDataUrl(imageUrl)
    ? estimateDataUrlBytes(imageUrl)
    : 0;
  // In Live Room le immagini mappa vengono offloaded nella subcollection mapAssets
  // e non consumano il budget immagini del documento radice della stanza.
  const totalImgBytes = isRoomLive
    ? baseImagesBytes
    : baseImagesBytes + currentImgBytes;
  const remainingKb = Math.max(
    0,
    Math.floor((MAX_ROOM_IMAGES_BYTES - totalImgBytes) / 1024),
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const res = await compressMapImageFile(file);
      if (isRoomLive) {
        if (res.byteSize > MAX_MAP_ASSET_DATA_URL_BYTES) {
          setUploadError(
            formatRoomImageBudgetError(res.byteSize, MAX_MAP_ASSET_DATA_URL_BYTES),
          );
          return;
        }
        const currentRoomDoc = useRoomStore.getState().roomDoc;
        if (currentRoomDoc) {
          const budgetError = validateMapSceneRoomBudget(
            currentRoomDoc,
            {
              id: editingMap?.id ?? '__draft-map__',
              name: name.trim() || t('map.editor.newTitle'),
              mode,
              backgroundKind: 'image',
              imageAssetId: '__draft_asset__',
              aspectRatio: res.aspectRatio,
              showGrid,
              snapToGrid,
              gridCols: clampGridCols(gridCols),
              gridRows: clampGridRows(gridRows),
              metersPerCell: Math.max(
                0.5,
                Math.min(1000, Number(metersPerCell) || 1.5),
              ),
              terrain: {},
              fogEnabled: false,
              fogCells: [],
              tokens: [],
              hotspots: [],
              updatedAt: Date.now(),
            },
            editingMap?.id,
          );
          if (budgetError) {
            setUploadError(budgetError);
            return;
          }
        }
      }
      setBackgroundKind('image');
      setImageUrl(res.dataUrl);
      setImageAssetId('');
      setExternalUrlDraft('');
      setAspectRatio(res.aspectRatio);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : t('map.editor.uploadError'),
      );
    } finally {
      setUploading(false);
    }
  };

  const handleApplyExternalUrl = () => {
    setUploadError(null);
    if (!isValidExternalImageUrl(externalUrlDraft)) {
      setUploadError(t('map.editor.invalidExternalUrl'));
      return;
    }
    setBackgroundKind('image');
    setImageUrl(externalUrlDraft.trim());
    setImageAssetId('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const trimmedImageUrl =
      backgroundKind === 'image' && imageUrl.trim()
        ? imageUrl.trim()
        : undefined;
    const preservedAssetId =
      backgroundKind === 'image' && !trimmedImageUrl && imageAssetId
        ? imageAssetId
        : undefined;
    if (backgroundKind === 'image' && !trimmedImageUrl && !preservedAssetId) {
      setUploadError(t('map.editor.missingImageError'));
      return;
    }
    const safeCols = clampGridCols(gridCols);
    const safeRows = clampGridRows(gridRows);
    const nextAspectRatio =
      backgroundKind === 'image'
        ? aspectRatio
        : mode === 'tactical'
          ? Number((safeCols / safeRows).toFixed(3))
          : 1.35;
    const safeMetersPerCell = Math.max(
      0.5,
      Math.min(1000, Number(metersPerCell) || 1.5),
    );
    const metadataPatch: MapSceneMetadataPatch = {
      name: trimmedName,
      mode,
      backgroundKind,
      presetId: backgroundKind === 'preset' ? presetId : undefined,
      imageUrl: trimmedImageUrl,
      imageAssetId: preservedAssetId,
      aspectRatio: nextAspectRatio,
      showGrid,
      snapToGrid,
      gridCols: safeCols,
      gridRows: safeRows,
      metersPerCell: safeMetersPerCell,
    };
    const nextScene: RoomMapScene | null =
      editingMap && onPatch
        ? null
        : {
            id: editingMap?.id ?? generateMapEntityId('map'),
            name: trimmedName,
            mode,
            backgroundKind,
            ...(backgroundKind === 'preset' ? { presetId } : {}),
            ...(trimmedImageUrl ? { imageUrl: trimmedImageUrl } : {}),
            ...(preservedAssetId ? { imageAssetId: preservedAssetId } : {}),
            aspectRatio: nextAspectRatio,
            showGrid,
            snapToGrid,
            gridCols: safeCols,
            gridRows: safeRows,
            metersPerCell: safeMetersPerCell,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: Date.now(),
          };

    if (isRoomLive) {
      if (isDataUrl(trimmedImageUrl)) {
        const assetBytes = estimateDataUrlBytes(trimmedImageUrl);
        if (assetBytes > MAX_MAP_ASSET_DATA_URL_BYTES) {
          setSubmitError(
            formatRoomImageBudgetError(assetBytes, MAX_MAP_ASSET_DATA_URL_BYTES),
          );
          return;
        }
      }
      const currentRoomDoc = useRoomStore.getState().roomDoc;
      if (currentRoomDoc) {
        const budgetTarget: Partial<RoomMapScene> = isDataUrl(trimmedImageUrl)
          ? {
              ...(nextScene ?? metadataPatch),
              imageUrl: undefined,
              imageAssetId: '__draft_asset__',
            }
          : (nextScene ?? metadataPatch);
        const budgetError = validateMapSceneRoomBudget(
          currentRoomDoc,
          budgetTarget,
          editingMap?.id,
        );
        if (budgetError) {
          setSubmitError(budgetError);
          return;
        }
      }
    }

    setSaving(true);
    setSubmitError(null);
    try {
      let ok: boolean | void = false;
      if (editingMap && onPatch) {
        ok = await onPatch(editingMap.id, metadataPatch);
      } else if (nextScene) {
        ok = await onSave(nextScene, !editingMap);
      }
      if (ok !== false) {
        onClose();
      } else {
        setSubmitError(t('map.editor.saveError'));
      }
    } finally {
      setSaving(false);
    }
  };

  const canDelete = Boolean(editingMap && allMaps.length > 1 && onDelete);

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
      className="pr-dialog max-h-[90dvh] w-[min(95vw,34rem)] overflow-y-auto p-0"
    >
      <div className="pr-sheet-header">
        <div className="flex items-center gap-2">
          <MapIcon className="h-5 w-5 text-[var(--pr-accent-teal)]" aria-hidden="true" />
          <h2 id={titleId} className="font-display text-base font-bold text-[var(--pr-text)]">
            {editingMap ? t('map.editor.editTitle') : t('map.editor.newTitle')}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('map.editor.closeAria')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5 p-4 text-xs">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <FormField
            label={t('map.editor.nameLabel')}
            labelClassName="mb-1 block font-bold text-[var(--pr-text)]"
          >
            {({ id }) => (
              <input
                id={id}
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('map.editor.namePlaceholder')}
                className="pr-input"
              />
            )}
          </FormField>
          <FormField
            label={t('map.editor.modeLabel')}
            labelClassName="mb-1 block font-bold text-[var(--pr-text)]"
          >
            {({ id }) => (
              <select
                id={id}
                value={mode}
                onChange={(e) => {
                  const nextMode = e.target.value as MapMode;
                  setMode(nextMode);
                  if (nextMode === 'tactical') {
                    setShowGrid(true);
                    setSnapToGrid(true);
                  } else {
                    setShowGrid(false);
                    setSnapToGrid(false);
                  }
                }}
                className="pr-input"
              >
                <option value="exploration">{t('map.editor.modeExploration')}</option>
                <option value="tactical">{t('map.editor.modeTactical')}</option>
              </select>
            )}
          </FormField>
        </div>

        <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
          <div className="flex items-center gap-2">
            <MapToggleButton
              pressed={backgroundKind === 'preset'}
              onClick={() => setBackgroundKind('preset')}
              className="min-h-8 flex-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors"
              activeClassName="bg-[#3C3C3B] text-white"
              inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text-muted)]"
            >
              {t('map.editor.bgPreset')}
            </MapToggleButton>
            <MapToggleButton
              pressed={backgroundKind === 'image'}
              onClick={() => setBackgroundKind('image')}
              className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors"
              activeClassName="bg-[#3C3C3B] text-white"
              inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text-muted)]"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('map.editor.bgImage')}</span>
            </MapToggleButton>
          </div>

          {backgroundKind === 'preset' ? (
            <FormField
              label={t('map.editor.presetSelectLabel')}
              labelMode="sr-only"
              noWrapper
            >
              {({ id }) => (
                <select
                  id={id}
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value as MapPresetId)}
                  className="pr-input"
                >
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {t(p.labelKey)}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <FileUploadButton
                  accept="image/*"
                  disabled={uploading}
                  onChange={handleFileChange}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#267D73] px-3 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {uploading
                      ? t('map.editor.compressing')
                      : t('map.editor.uploadImage')}
                  </span>
                </FileUploadButton>
                <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                  {isRoomLive
                    ? t('map.editor.roomBudget', {
                        used: Math.round(totalImgBytes / 1024),
                        max: Math.round(MAX_ROOM_IMAGES_BYTES / 1024),
                        remaining: remainingKb,
                      })
                    : t('map.editor.localImages', {
                        used: Math.round(totalImgBytes / 1024),
                      })}
                </span>
              </div>

              <div className="flex gap-1.5">
                {/* i18n: map.editor.imageUrlLabel (label="URL immagine mappa") */}
                <FormField
                  label={t('map.editor.imageUrlLabel')}
                  labelMode="sr-only"
                  noWrapper
                >
                  {({ id }) => (
                    <input
                      id={id}
                      type="url"
                      value={externalUrlDraft}
                      onChange={(e) => setExternalUrlDraft(e.target.value)}
                      placeholder={t('map.editor.imageUrlPlaceholder')}
                      className="pr-input flex-1"
                    />
                  )}
                </FormField>
                <button
                  type="button"
                  onClick={handleApplyExternalUrl}
                  className="min-h-9 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('map.editor.useUrl')}
                </button>
              </div>

              {(imageUrl || cachedAssetUrl) && (
                <div className="relative overflow-hidden rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)]">
                  <img
                    src={imageUrl || cachedAssetUrl}
                    alt={t('map.editor.previewAlt')}
                    referrerPolicy="no-referrer"
                    className="max-h-36 w-full object-contain"
                  />
                </div>
              )}

              <StatusMessage
                variant="error"
                className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
              >
                {uploadError}
              </StatusMessage>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <FormField
            label={t('map.editor.colsLabel')}
            labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
          >
            {({ id }) => (
              <input
                id={id}
                type="number"
                min={4}
                max={32}
                value={gridCols}
                onChange={(e) => setGridCols(Number(e.target.value))}
                className="pr-input font-mono-num"
              />
            )}
          </FormField>
          <FormField
            label={t('map.editor.rowsLabel')}
            labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
          >
            {({ id }) => (
              <input
                id={id}
                type="number"
                min={4}
                max={24}
                value={gridRows}
                onChange={(e) => setGridRows(Number(e.target.value))}
                className="pr-input font-mono-num"
              />
            )}
          </FormField>
          <FormField
            label={t('map.editor.metersPerCellLabel')}
            labelClassName="mb-1 block font-semibold text-[var(--pr-text-muted)]"
          >
            {({ id }) => (
              <input
                id={id}
                type="number"
                step={0.5}
                min={0.5}
                max={1000}
                value={metersPerCell}
                onChange={(e) => setMetersPerCell(Number(e.target.value))}
                className="pr-input font-mono-num"
              />
            )}
          </FormField>
        </div>

        <div className="flex flex-wrap gap-3">
          <CheckboxField
            checked={showGrid}
            onChange={(e) => setShowGrid(e.target.checked)}
            inputSize="md"
            accentClassName="accent-[#267D73]"
            className="font-medium text-[var(--pr-text)]"
          >
            <span>{t('map.editor.showGrid')}</span>
          </CheckboxField>
          <CheckboxField
            checked={snapToGrid}
            onChange={(e) => setSnapToGrid(e.target.checked)}
            inputSize="md"
            accentClassName="accent-[#267D73]"
            className="font-medium text-[var(--pr-text)]"
          >
            <span>{t('map.editor.snapToGrid')}</span>
          </CheckboxField>
        </div>

        {submitError && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
          >
            {submitError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          {canDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                if (saving || !onDelete || !editingMap) return;
                setSaving(true);
                setSubmitError(null);
                try {
                  const ok = await onDelete(editingMap.id);
                  if (ok !== false) {
                    onClose();
                  } else {
                    setSubmitError(t('map.editor.deleteError'));
                  }
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-3 text-xs font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('map.editor.deleteButton')}</span>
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
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={uploading || saving}
              className="pr-btn-primary min-h-9 px-4 text-xs disabled:opacity-50"
            >
              {saving
                ? t('map.editor.saving')
                : editingMap
                  ? t('map.editor.saveSettings')
                  : t('map.editor.createButton')}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
