import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MapHotspot, MapToken, NpcTrainer, RoomMapScene } from '../../types';
import appSource from '../../App.tsx?raw';
import contestViewSource from '../ContestView.tsx?raw';
import eggsDaycareSource from '../team/EggsDaycareSubTab.tsx?raw';
import editorIdentitySource from '../team/EditorIdentitySection.tsx?raw';
import evolutionModalSource from '../team/EvolutionModal.tsx?raw';
import hotspotEditorSource from '../map/HotspotEditorModal.tsx?raw';
import manageMovesSource from '../team/ManageMovesModal.tsx?raw';
import mapEditorSource from '../map/MapEditorModal.tsx?raw';
import mapSidebarSource from '../map/MapSidebar.tsx?raw';
import mapTabSource from '../MapTab.tsx?raw';
import masterArenaShellSource from '../arena/MasterArenaShell.tsx?raw';
import masterInspectorSource from '../MasterPlayerInspectorDialog.tsx?raw';
import masterStickyHeaderSource from '../master/MasterStickyHeader.tsx?raw';
import masterTabSource from '../MasterTab.tsx?raw';
import npcEditorSource from '../master/NpcEditorPanel.tsx?raw';
import playerSummarySheetSource from '../PlayerSummarySheet.tsx?raw';
import pokedexDialogSource from '../PokedexDialog.tsx?raw';
import pokemonEditorSource from '../team/PokemonEditorPanel.tsx?raw';
import skillCheckSource from '../SkillCheckDialog.tsx?raw';
import toolkitBackupSource from '../master/ToolkitBackupPanel.tsx?raw';
import navbarSource from '../Navbar.tsx?raw';
import trainerDialogSource from '../TrainerDialog.tsx?raw';
import wildHabitatSource from '../master/WildHabitatPanel.tsx?raw';
import wildManualSource from '../master/WildManualPanel.tsx?raw';
import { HotspotEditorModal } from '../map/HotspotEditorModal';
import { MapCanvas } from '../map/MapCanvas';
import { MapEditorModal } from '../map/MapEditorModal';
import { MapSidebar } from '../map/MapSidebar';
import { ToolkitBackupPanel } from '../master/ToolkitBackupPanel';
import { CheckboxField } from './CheckboxField';
import { FileUploadButton } from './FileUploadButton';
import { FormField } from './FormField';
import { IconButton } from './IconButton';
import { StatusMessage } from './StatusMessage';
import { TabList } from './TabList';
import { TabPanel } from './TabPanel';

/**
 * Extracts all `<label for="...">text</label>` pairs and verifies that each
 * referenced `id` exists on an `<input>`, `<select>`, or `<textarea>` in the rendered HTML.
 */
function extractLabelControlPairs(html: string): Array<{
  forId: string;
  labelText: string;
  labelClass: string;
  controlTag: string | null;
}> {
  const results: Array<{
    forId: string;
    labelText: string;
    labelClass: string;
    controlTag: string | null;
  }> = [];
  const labelRegex = /<label\b([^>]*)>([\s\S]*?)<\/label>/g;
  let match: RegExpExecArray | null;
  while ((match = labelRegex.exec(html)) !== null) {
    const attrs = match[1];
    const forMatch = /\bfor="([^"]+)"/.exec(attrs);
    if (!forMatch) continue;
    const forId = forMatch[1];
    const classMatch = /\bclass="([^"]*)"/.exec(attrs);
    const labelText = match[2].replace(/<[^>]+>/g, '').trim();
    const escapedId = forId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const controlRegex = new RegExp(
      `<(input|select|textarea)\\b[^>]*\\bid="${escapedId}"[^>]*>`,
    );
    const controlMatch = controlRegex.exec(html);
    results.push({
      forId,
      labelText,
      labelClass: classMatch ? classMatch[1] : '',
      controlTag: controlMatch ? controlMatch[1] : null,
    });
  }
  return results;
}

function makeScene(overrides: Partial<RoomMapScene> = {}): RoomMapScene {
  return {
    id: 'map_a11y_test',
    name: 'Borgo Estivo',
    mode: 'tactical',
    backgroundKind: 'preset',
    presetId: 'emerald-clearing',
    aspectRatio: 1.5,
    showGrid: true,
    snapToGrid: true,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens: [],
    hotspots: [],
    updatedAt: 1000,
    ...overrides,
  };
}

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_eevee',
    kind: 'pokemon',
    name: 'Eevee',
    affiliation: 'ally',
    ownerPlayerId: 'player_1',
    x: 30,
    y: 40,
    size: 1,
    currentHp: 5,
    maxHp: 5,
    currentWill: 3,
    maxWill: 3,
    movementCells: 4,
    initiative: 9,
    statuses: [],
    ...overrides,
  };
}

function makeHotspot(overrides: Partial<MapHotspot> = {}): MapHotspot {
  return {
    id: 'hs_1',
    label: 'Emporio',
    kind: 'shop',
    x: 50,
    y: 50,
    shopTitle: 'Emporio del Borgo',
    shopCategory: 'all',
    ...overrides,
  };
}

describe('FormField accessible primitive', () => {
  it('generates unique htmlFor/id associations via useId for multiple controls', () => {
    const html = renderToStaticMarkup(
      <>
        <FormField label="Nome mappa">
          {({ id }) => <input id={id} type="text" />}
        </FormField>
        <FormField label="Modalità">
          {({ id }) => (
            <select id={id}>
              <option value="exploration">Esplorazione</option>
            </select>
          )}
        </FormField>
      </>,
    );

    const pairs = extractLabelControlPairs(html);
    expect(pairs).toHaveLength(2);
    expect(pairs[0].labelText).toBe('Nome mappa');
    expect(pairs[0].controlTag).toBe('input');
    expect(pairs[1].labelText).toBe('Modalità');
    expect(pairs[1].controlTag).toBe('select');
    expect(pairs[0].forId).not.toBe(pairs[1].forId);
  });

  it('respects explicit id override and supports sr-only and responsive label modes', () => {
    const responsiveHtml = renderToStaticMarkup(
      <FormField
        id="map-scene-select"
        label="Mappa:"
        labelMode="responsive"
        labelBreakpoint="sm"
        className="flex items-center gap-1"
        labelClassName="text-[11px] font-bold"
      >
        {({ id }) => (
          <select id={id}>
            <option value="m1">Borgo</option>
          </select>
        )}
      </FormField>,
    );

    const responsivePairs = extractLabelControlPairs(responsiveHtml);
    expect(responsivePairs).toHaveLength(1);
    expect(responsivePairs[0].forId).toBe('map-scene-select');
    expect(responsivePairs[0].labelText).toBe('Mappa:');
    expect(responsivePairs[0].controlTag).toBe('select');
    expect(responsivePairs[0].labelClass).toContain('sr-only sm:not-sr-only');
    expect(responsivePairs[0].labelClass).not.toContain('hidden');

    const srOnlyHtml = renderToStaticMarkup(
      <FormField label="Giorni in pensione" labelMode="sr-only" noWrapper>
        {({ id }) => <input id={id} type="number" />}
      </FormField>,
    );
    expect(srOnlyHtml).not.toContain('<div');
    const srOnlyPairs = extractLabelControlPairs(srOnlyHtml);
    expect(srOnlyPairs).toHaveLength(1);
    expect(srOnlyPairs[0].labelText).toBe('Giorni in pensione');
    expect(srOnlyPairs[0].labelClass).toBe('sr-only');
    expect(srOnlyPairs[0].controlTag).toBe('input');
  });
});

describe('IconButton accessible primitive', () => {
  it('exposes aria-label and hides icon in icon-only mode without rendering visible label text', () => {
    const html = renderToStaticMarkup(
      <IconButton
        label="Crea nuova mappa"
        labelMode="icon-only"
        icon={<svg data-testid="plus-icon" />}
        title="Crea nuova mappa"
      >
        <span>Should not render</span>
      </IconButton>,
    );

    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="Crea nuova mappa"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('Should not render');
    expect(html).not.toContain('>Crea nuova mappa<');
  });

  it('uses sr-only <bp>:not-sr-only without aria-label in responsive mode and preserves children and aria-pressed', () => {
    const pokedexHtml = renderToStaticMarkup(
      <IconButton
        label="Pokédex"
        labelMode="responsive"
        labelBreakpoint="sm"
        icon={<svg />}
      >
        <span>12</span>
      </IconButton>,
    );

    expect(pokedexHtml).not.toContain('aria-label=');
    expect(pokedexHtml).toContain('aria-hidden="true"');
    expect(pokedexHtml).toContain('class="sr-only sm:not-sr-only"');
    expect(pokedexHtml).toContain('>Pokédex</span>');
    expect(pokedexHtml).toContain('>12</span>');

    const uploadHtml = renderToStaticMarkup(
      <IconButton
        label="Carica Mappa"
        labelMode="responsive"
        labelBreakpoint="xl"
        icon={<svg />}
        aria-pressed={true}
      />,
    );

    expect(uploadHtml).not.toContain('aria-label=');
    expect(uploadHtml).toContain('aria-pressed="true"');
    expect(uploadHtml).toContain('class="sr-only xl:not-sr-only"');
    expect(uploadHtml).toContain('>Carica Mappa</span>');
  });
});

describe('CheckboxField accessible primitive', () => {
  it('renders a label-wrapped checkbox with pr-checkbox-row, min-h-6, and unique htmlFor/id association', () => {
    const html = renderToStaticMarkup(
      <>
        <CheckboxField
          checked={true}
          onChange={vi.fn()}
          accentClassName="accent-emerald-500"
        >
          <span>Includi Box PC (3)</span>
        </CheckboxField>
        <CheckboxField
          id="custom-keystone-id"
          checked={false}
          onChange={vi.fn()}
          accentClassName="accent-emerald-500"
        >
          <span>Ricarica Pietrachiave 10/10</span>
        </CheckboxField>
      </>,
    );

    const pairs = extractLabelControlPairs(html);
    expect(pairs).toHaveLength(2);
    expect(pairs[0].labelText).toBe('Includi Box PC (3)');
    expect(pairs[0].controlTag).toBe('input');
    expect(pairs[0].labelClass).toContain('pr-checkbox-row');
    expect(pairs[0].labelClass).toContain('min-h-6');
    expect(pairs[0].labelClass).toContain('flex');

    expect(pairs[1].forId).toBe('custom-keystone-id');
    expect(pairs[1].labelText).toBe('Ricarica Pietrachiave 10/10');
    expect(pairs[1].controlTag).toBe('input');
    expect(pairs[1].labelClass).toContain('pr-checkbox-row');
    expect(pairs[1].labelClass).toContain('min-h-6');
    expect(pairs[0].forId).not.toBe(pairs[1].forId);

    expect(html).toContain('type="checkbox"');
    expect(html).toContain('accent-emerald-500');
  });

  it('supports inline layout, custom size/gap, disabled state, and rich custom JSX label content', () => {
    const html = renderToStaticMarkup(
      <CheckboxField
        inline
        gap="1.5"
        inputSize="md"
        checked={false}
        disabled={true}
        onChange={vi.fn()}
        accentClassName="accent-[var(--pr-accent-sky)]"
        className="font-medium text-[var(--pr-text)]"
      >
        <svg data-testid="will-icon" aria-hidden="true" />
        <span>Spendi 1 PV (+1 successo automatico)</span>
      </CheckboxField>,
    );

    const pairs = extractLabelControlPairs(html);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].labelClass).toContain('pr-checkbox-row');
    expect(pairs[0].labelClass).toContain('min-h-6');
    expect(pairs[0].labelClass).toContain('inline-flex');
    expect(pairs[0].labelClass).toContain('gap-1.5');
    expect(pairs[0].labelClass).toContain('cursor-not-allowed');
    expect(pairs[0].labelText).toBe('Spendi 1 PV (+1 successo automatico)');
    expect(html).toContain('h-4 w-4');
    expect(html).toContain('disabled=""');
    expect(html).toContain('data-testid="will-icon"');
  });
});

describe('Updated components accessibility verification', () => {
  it('MapEditorModal associates labels with all 7 controls across preset and image modes', () => {
    const presetScene = makeScene({ backgroundKind: 'preset' });
    const presetHtml = renderToStaticMarkup(
      <MapEditorModal
        open={true}
        editingMap={presetScene}
        allMaps={[presetScene]}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    const presetPairs = extractLabelControlPairs(presetHtml);
    const presetLabels = presetPairs.map((p) => p.labelText);
    expect(presetLabels).toEqual(
      expect.arrayContaining([
        'Nome mappa',
        'Modalità',
        'Mappa predefinita',
        'Colonne',
        'Righe',
        'Metri / cas.',
      ]),
    );
    for (const pair of presetPairs) {
      expect(pair.controlTag, `control missing for "${pair.labelText}"`).not.toBeNull();
    }

    // Image-mode URL input is rendered after useEffect/toggle; verify FormField binding in source
    expect(mapEditorSource).toContain('label="URL immagine mappa"');
    expect(mapEditorSource).toContain('labelMode="sr-only"');
    expect(mapEditorSource).not.toMatch(/<label className="mb-1 block/);
  });

  it('HotspotEditorModal associates labels with all 10 controls across hotspot kinds', () => {
    const scene = makeScene();
    const npcRoster: NpcTrainer[] = [];

    const pairs = extractLabelControlPairs(
      renderToStaticMarkup(
        <HotspotEditorModal
          open={true}
          hotspot={makeHotspot({ kind: 'shop' })}
          initialCoords={null}
          maps={[scene]}
          currentMapId={scene.id}
          npcRoster={npcRoster}
          onClose={vi.fn()}
          onSave={vi.fn()}
        />,
      ),
    );

    expect(pairs.map((p) => p.labelText)).toEqual(
      expect.arrayContaining([
        'Nome del luogo / pin',
        'Azione al click',
        'Descrizione visibile ai giocatori',
        'Note segrete (solo Master)',
      ]),
    );
    for (const pair of pairs) {
      expect(pair.controlTag, `control missing for "${pair.labelText}"`).not.toBeNull();
    }

    // Conditional kind branches (shop, map_link, skill_check, npc) are synced via useEffect/select;
    // verify all 6 conditional fields use FormField and no unlinked <label> remains.
    for (const label of [
      'Titolo negozio',
      'Categoria predefinita',
      'Mappa di destinazione',
      'Attributo (opz.)',
      'Abilità (opz.)',
      'PNG collegato (opz.)',
    ]) {
      expect(hotspotEditorSource).toContain(`label="${label}"`);
    }
  });

  it('MapSidebar associates Iniziativa label with numeric input when editable and uses text when read-only', () => {
    const token = makeToken();
    const scene = makeScene({ tokens: [token] });
    const baseProps = {
      scene,
      isRoomLive: false,
      currentPlayerId: 'player_1',
      selectedToken: token,
      playersForLibrary: [],
      wildRoster: [],
      npcRoster: [],
      onSelectToken: vi.fn(),
      onPatchToken: vi.fn(),
      onDuplicateToken: vi.fn(),
      onAdjustTokenHp: vi.fn(),
      onAdjustTokenWill: vi.fn(),
      onToggleTokenStatus: vi.fn(),
      onClearTokenStatuses: vi.fn(),
      onUploadTokenAvatar: vi.fn(),
      onLinkTokenToSheet: vi.fn(),
      onOpenLinkedSheet: vi.fn(),
      onDeleteToken: vi.fn(),
      onAddTokenFromPokemon: vi.fn(),
      onAddTokenFromTrainer: vi.fn(),
      onAddGenericToken: vi.fn(),
      onClickHotspot: vi.fn(),
      onAddHotspot: vi.fn(),
      onEditHotspot: vi.fn(),
    };

    const editableHtml = renderToStaticMarkup(
      <MapSidebar {...baseProps} isMaster={true} />,
    );
    const editablePairs = extractLabelControlPairs(editableHtml);
    const initPair = editablePairs.find((p) => p.labelText === 'Iniziativa');
    expect(initPair).toBeDefined();
    expect(initPair?.controlTag).toBe('input');

    const readOnlyHtml = renderToStaticMarkup(
      <MapSidebar
        {...baseProps}
        isMaster={false}
        isRoomLive={true}
        currentPlayerId="other_player"
      />,
    );
    const readOnlyPairs = extractLabelControlPairs(readOnlyHtml);
    expect(readOnlyPairs.find((p) => p.labelText === 'Iniziativa')).toBeUndefined();
    expect(readOnlyHtml).toContain('>Iniziativa</p>');
  });

  it('MapCanvas renders Griglia toggle with responsive sr-only label and aria-pressed', () => {
    const scene = makeScene({ showGrid: true });
    const html = renderToStaticMarkup(
      <MapCanvas
        scene={scene}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        activeTool="select"
        activeTerrainBrush="tree"
        fogBrushMode="cover"
        selectedTokenId={null}
        onSelectToken={vi.fn()}
        onMoveToken={vi.fn()}
        onClickHotspot={vi.fn()}
        onCreateHotspotAt={vi.fn()}
        onToggleTerrainCell={vi.fn()}
        onToggleFogCell={vi.fn()}
        onSendPing={vi.fn()}
        onToggleGrid={vi.fn()}
      />,
    );

    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('<span class="sr-only sm:not-sr-only">Griglia</span>');
    expect(html).not.toContain('<span class="hidden sm:inline">Griglia</span>');
  });

  it('adopts IconButton and FormField in Navbar, MapTab, App, TrainerDialog, and EggsDaycareSubTab', () => {
    // Navbar Pokédex button
    expect(navbarSource).toContain('<IconButton');
    expect(navbarSource).toContain('label="Pokédex"');
    expect(navbarSource).not.toContain('<span className="hidden sm:inline">Pokédex</span>');

    // MapTab buttons & scene selector
    expect(mapTabSource).toContain('label="+ Punto"');
    expect(mapTabSource).toContain('label="Terreno"');
    expect(mapTabSource).toContain('label="Carica Mappa"');
    expect(mapTabSource).toContain('labelBreakpoint="xl"');
    expect(mapTabSource).toContain('id="map-scene-select"');
    expect(mapTabSource).toContain('label="Mappa:"');
    expect(mapTabSource).toContain('label="Crea nuova mappa"');
    expect(mapTabSource).toContain('label="Impostazioni mappa corrente"');
    expect(mapTabSource).not.toContain('<span className="hidden sm:inline">+ Punto</span>');
    expect(mapTabSource).not.toContain('<span className="hidden sm:inline">Terreno</span>');
    expect(mapTabSource).not.toContain('<span className="hidden xl:inline">Carica Mappa</span>');

    // App.tsx Rimuovi barra
    expect(appSource).toContain('label="Rimuovi barra"');
    expect(appSource).not.toContain('<span className="hidden sm:inline">Rimuovi barra</span>');

    // TrainerDialog sr-only FormFields
    expect(trainerDialogSource).toContain('label="Nuova abilità extra"');
    expect(trainerDialogSource).toContain('label="Nuovo traguardo personalizzato"');

    // EggsDaycareSubTab sr-only FormField
    expect(eggsDaycareSource).toContain("label={t('team.ooc.daycareDaysLabel')}");
  });

  it('TabList and TabPanel pair IDs, roving tabIndex, and hidden inactive tabpanel placeholders without mounting inactive children', () => {
    const inactiveRenderSpy = vi.fn(() => <p>Contenuto inattivo</p>);

    const html = renderToStaticMarkup(
      <div>
        <TabList<'clock' | 'extended' | 'journal'>
          idPrefix="master-scene"
          ariaLabel="Sotto-sezioni Scena"
          activeTab="extended"
          onSelect={vi.fn()}
          tabs={[
            { id: 'clock', label: 'Orologio' },
            { id: 'extended', label: 'Prove Estese' },
            { id: 'journal', label: 'Diario' },
          ]}
        />
        <TabPanel idPrefix="master-scene" tabId="clock" activeTab="extended">
          {inactiveRenderSpy}
        </TabPanel>
        <TabPanel
          idPrefix="master-scene"
          tabId="extended"
          activeTab="extended"
          className="space-y-4"
        >
          <p>Contenuto attivo</p>
        </TabPanel>
        <TabPanel idPrefix="master-scene" tabId="journal" activeTab="extended">
          {inactiveRenderSpy}
        </TabPanel>
      </div>,
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Sotto-sezioni Scena"');

    // Active tab & panel
    expect(html).toContain(
      'id="master-scene-tab-extended" role="tab" aria-selected="true" aria-controls="master-scene-panel-extended" tabindex="0"',
    );
    expect(html).toContain(
      '<div role="tabpanel" id="master-scene-panel-extended" aria-labelledby="master-scene-tab-extended" class="space-y-4"><p>Contenuto attivo</p></div>',
    );

    // Inactive tabs & hidden empty panel placeholders
    expect(html).toContain(
      'id="master-scene-tab-clock" role="tab" aria-selected="false" aria-controls="master-scene-panel-clock" tabindex="-1"',
    );
    expect(html).toContain(
      '<div role="tabpanel" id="master-scene-panel-clock" aria-labelledby="master-scene-tab-clock" hidden=""></div>',
    );
    expect(html).toContain(
      'id="master-scene-tab-journal" role="tab" aria-selected="false" aria-controls="master-scene-panel-journal" tabindex="-1"',
    );
    expect(html).toContain(
      '<div role="tabpanel" id="master-scene-panel-journal" aria-labelledby="master-scene-tab-journal" hidden=""></div>',
    );

    // Inactive lazy children were never rendered
    expect(inactiveRenderSpy).not.toHaveBeenCalled();
    expect(html).not.toContain('Contenuto inattivo');
  });

  it('MapSidebar exposes role="img" on the hidden-token EyeOff indicator', () => {
    const hiddenToken = makeToken({ hiddenFromPlayers: true });
    const scene = makeScene({ tokens: [hiddenToken] });
    const html = renderToStaticMarkup(
      <MapSidebar
        scene={scene}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        selectedToken={hiddenToken}
        playersForLibrary={[]}
        wildRoster={[]}
        npcRoster={[]}
        onSelectToken={vi.fn()}
        onPatchToken={vi.fn()}
        onDuplicateToken={vi.fn()}
        onAdjustTokenHp={vi.fn()}
        onAdjustTokenWill={vi.fn()}
        onToggleTokenStatus={vi.fn()}
        onClearTokenStatuses={vi.fn()}
        onUploadTokenAvatar={vi.fn()}
        onLinkTokenToSheet={vi.fn()}
        onOpenLinkedSheet={vi.fn()}
        onDeleteToken={vi.fn()}
        onAddTokenFromPokemon={vi.fn()}
        onAddTokenFromTrainer={vi.fn()}
        onAddGenericToken={vi.fn()}
        onClickHotspot={vi.fn()}
        onAddHotspot={vi.fn()}
        onEditHotspot={vi.fn()}
      />,
    );

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('<span class="sr-only">Nascosto ai giocatori</span>');
    expect(html).not.toContain('aria-label="Nascosto ai giocatori"');
  });

  it('adopts TabList/TabPanel and WCAG 2.5.3 / 4.1.2 fixes in MasterTab, MasterPlayerInspectorDialog, ContestView, and MapTab', () => {
    expect(contestViewSource).toContain("t('contest.setup.removeAddedParticipantAria', { name })");
    expect(masterInspectorSource).toContain("t('master.inspector.fullHpAria',");
    expect(masterInspectorSource).toContain("t('master.inspector.fullWillAria',");
    expect(masterInspectorSource).toContain('<TabList<MasterInspectorTab>');
    expect(masterInspectorSource).toContain('<TabPanel<MasterInspectorTab>');
    expect(masterTabSource).toContain('<TabList');
    expect(masterTabSource).toContain('<TabPanel');
    expect(masterTabSource).not.toContain('role="tablist"');
    expect(masterTabSource).not.toContain('role="tabpanel"');
    expect(mapTabSource).toContain('<span className="sr-only">Turno nascosto ai giocatori</span>');
    expect(mapTabSource).not.toContain('aria-label="Turno nascosto ai giocatori"');
  });
});

describe('FileUploadButton accessible primitive', () => {
  it('renders a native button trigger paired with a non-focusable aria-hidden file input', () => {
    const html = renderToStaticMarkup(
      <FileUploadButton
        accept=".json,application/json"
        multiple
        disabled={false}
        onChange={vi.fn()}
        className="pr-btn-secondary text-xs"
      >
        <span>Importa / Ripristina Snapshot (.json)</span>
      </FileUploadButton>,
    );

    expect(html).not.toContain('<label');
    expect(html).toContain('<button');
    expect(html).toContain('type="button"');
    expect(html).toContain('pr-target-min pr-btn-secondary text-xs');
    expect(html).toContain('<span>Importa / Ripristina Snapshot (.json)</span>');
    expect(html).toContain('type="file"');
    expect(html).toContain('accept=".json,application/json"');
    expect(html).toContain('multiple=""');
    expect(html).toContain('class="hidden"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('supports IconButton mode and forwards disabled to both button and file input', () => {
    const html = renderToStaticMarkup(
      <FileUploadButton
        accept="image/*"
        disabled
        label="Carica Mappa"
        labelMode="responsive"
        labelBreakpoint="xl"
        icon={<svg data-testid="upload-icon" />}
        title="Carica subito una nuova immagine mappa dal dispositivo"
        className="inline-flex min-h-8 items-center gap-1.5"
      />,
    );

    expect(html).toContain('type="button"');
    expect(html).toContain('class="sr-only xl:not-sr-only"');
    expect(html).toContain('>Carica Mappa</span>');
    expect(html).toContain('type="file"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain('class="hidden"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-hidden="true"');
    expect(html.match(/disabled=""/g)?.length).toBe(2);
  });

  it('renders ToolkitBackupPanel snapshot import as a focusable button disabled during export or restore', () => {
    const baseProps = {
      handleConfirmRestoreSnapshot: vi.fn(),
      handleExportRoomSnapshot: vi.fn(),
      handleSelectSnapshotFile: vi.fn(),
      isLive: true,
      pendingSnapshot: null,
      roomCode: 'AB12CD',
      setPendingSnapshot: vi.fn(),
      snapshotExporting: false,
      snapshotRestoring: false,
      snapshotStatusMsg: null,
    };

    const idleHtml = renderToStaticMarkup(<ToolkitBackupPanel {...baseProps} />);
    expect(idleHtml).not.toContain('<label');
    expect(idleHtml).toContain('Importa / Ripristina Snapshot (.json)');
    expect(idleHtml).toContain('type="file"');
    expect(idleHtml).toContain('accept=".json,application/json"');
    expect(idleHtml).toContain('class="hidden"');
    expect(idleHtml).toContain('tabindex="-1"');
    expect(idleHtml).toContain('aria-hidden="true"');
    expect(idleHtml).not.toContain('disabled=""');

    const busyHtml = renderToStaticMarkup(
      <ToolkitBackupPanel {...baseProps} snapshotRestoring={true} />,
    );
    expect(busyHtml.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('adopts FileUploadButton across all 7 standalone upload sites and removes sr-only file input from Navbar', () => {
    for (const source of [
      toolkitBackupSource,
      npcEditorSource,
      mapEditorSource,
      mapSidebarSource,
      masterInspectorSource,
      trainerDialogSource,
      mapTabSource,
    ]) {
      expect(source).toContain('<FileUploadButton');
      expect(source).not.toContain('type="file"');
    }

    expect(navbarSource).toContain('type="file"');
    expect(navbarSource).toContain('className="hidden"');
    expect(navbarSource).toContain('tabIndex={-1}');
    expect(navbarSource).toContain('aria-hidden="true"');
    expect(navbarSource).not.toMatch(/type="file"[\s\S]{0,200}className="sr-only"/);
  });
});

describe('StatusMessage accessible primitive', () => {
  it('maps error to role="alert" + aria-live="assertive" and non-error variants to role="status" + aria-live="polite" with aria-atomic="true"', () => {
    const errorHtml = renderToStaticMarkup(
      <StatusMessage variant="error" className="text-red-500">
        Errore caricamento
      </StatusMessage>,
    );
    expect(errorHtml).toBe(
      '<p role="alert" aria-live="assertive" aria-atomic="true" class="text-red-500">Errore caricamento</p>',
    );

    for (const variant of ['status', 'success', 'warning', 'info'] as const) {
      const html = renderToStaticMarkup(
        <StatusMessage variant={variant} as="span" className="text-xs">
          Operazione completata
        </StatusMessage>,
      );
      expect(html).toBe(
        '<span role="status" aria-live="polite" aria-atomic="true" class="text-xs">Operazione completata</span>',
      );
    }
  });

  it('keeps an empty sr-only live region mounted by default and supports keepMounted={false}', () => {
    const keptHtml = renderToStaticMarkup(
      <StatusMessage variant="error" className="border p-2">
        {null}
      </StatusMessage>,
    );
    expect(keptHtml).toBe(
      '<p role="alert" aria-live="assertive" aria-atomic="true" class="sr-only"></p>',
    );

    const unmountedHtml = renderToStaticMarkup(
      <StatusMessage variant="status" keepMounted={false}>
        {null}
      </StatusMessage>,
    );
    expect(unmountedHtml).toBe('');
  });

  it('renders action controls outside the aria-atomic="true" live-region span and omits actions when empty', () => {
    const dismissButton = (
      <button type="button" aria-label="Chiudi notifica">
        Chiudi
      </button>
    );

    const activeHtml = renderToStaticMarkup(
      <StatusMessage
        as="div"
        variant="status"
        className="flex items-center justify-between"
        action={dismissButton}
      >
        Rango aggiornato
      </StatusMessage>,
    );
    expect(activeHtml).toBe(
      '<div class="flex items-center justify-between"><span role="status" aria-live="polite" aria-atomic="true">Rango aggiornato</span><button type="button" aria-label="Chiudi notifica">Chiudi</button></div>',
    );

    const emptyHtml = renderToStaticMarkup(
      <StatusMessage
        as="div"
        variant="status"
        className="flex items-center justify-between"
        action={dismissButton}
      >
        {null}
      </StatusMessage>,
    );
    expect(emptyHtml).toBe(
      '<div class="sr-only"><span role="status" aria-live="polite" aria-atomic="true"></span></div>',
    );
    expect(emptyHtml).not.toContain('<button');
  });

  it('applies style and contentClassName only when content is present so empty sr-only nodes stay visually inert', () => {
    const dismissButton = (
      <button type="button" aria-label="Chiudi">
        Chiudi
      </button>
    );

    const activeWithActionHtml = renderToStaticMarkup(
      <StatusMessage
        as="div"
        variant="error"
        className="flex items-center justify-between"
        style={{ backgroundColor: 'rgb(255, 0, 0)' }}
        contentClassName="flex min-w-0 items-center gap-2"
        action={dismissButton}
      >
        Errore sincronizzazione
      </StatusMessage>,
    );
    expect(activeWithActionHtml).toBe(
      '<div class="flex items-center justify-between" style="background-color:rgb(255, 0, 0)"><span role="alert" aria-live="assertive" aria-atomic="true" class="flex min-w-0 items-center gap-2">Errore sincronizzazione</span><button type="button" aria-label="Chiudi">Chiudi</button></div>',
    );

    const emptyWithActionHtml = renderToStaticMarkup(
      <StatusMessage
        as="div"
        variant="error"
        className="flex items-center justify-between"
        style={{ backgroundColor: 'rgb(255, 0, 0)' }}
        contentClassName="flex min-w-0 items-center gap-2"
        action={dismissButton}
      >
        {null}
      </StatusMessage>,
    );
    expect(emptyWithActionHtml).toBe(
      '<div class="sr-only"><span role="alert" aria-live="assertive" aria-atomic="true"></span></div>',
    );
    expect(emptyWithActionHtml).not.toContain('style=');
    expect(emptyWithActionHtml).not.toContain('min-w-0');

    const activeNoActionHtml = renderToStaticMarkup(
      <StatusMessage
        as="div"
        variant="success"
        className="rounded border"
        style={{ color: 'green' }}
        contentClassName="font-semibold"
      >
        Salvato
      </StatusMessage>,
    );
    expect(activeNoActionHtml).toBe(
      '<div role="status" aria-live="polite" aria-atomic="true" class="rounded border font-semibold" style="color:green">Salvato</div>',
    );

    const emptyNoActionHtml = renderToStaticMarkup(
      <StatusMessage
        as="div"
        variant="success"
        className="rounded border"
        style={{ color: 'green' }}
        contentClassName="font-semibold"
      >
        {''}
      </StatusMessage>,
    );
    expect(emptyNoActionHtml).toBe(
      '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>',
    );
    expect(emptyNoActionHtml).not.toContain('style=');
  });

  it('ToolkitBackupPanel exposes role="alert" for error and role="status" for ok/warn snapshot status messages', () => {
    const baseProps = {
      handleConfirmRestoreSnapshot: vi.fn(),
      handleExportRoomSnapshot: vi.fn(),
      handleSelectSnapshotFile: vi.fn(),
      isLive: true,
      pendingSnapshot: null,
      roomCode: 'AB12CD',
      setPendingSnapshot: vi.fn(),
      snapshotExporting: false,
      snapshotRestoring: false,
    };

    const okHtml = renderToStaticMarkup(
      <ToolkitBackupPanel
        {...baseProps}
        snapshotStatusMsg={{ kind: 'ok', text: 'Snapshot esportato' }}
      />,
    );
    expect(okHtml).toContain(
      'role="status" aria-live="polite" aria-atomic="true"',
    );
    expect(okHtml).toContain('Snapshot esportato');

    const warnHtml = renderToStaticMarkup(
      <ToolkitBackupPanel
        {...baseProps}
        snapshotStatusMsg={{ kind: 'warn', text: 'Attenzione versione' }}
      />,
    );
    expect(warnHtml).toContain(
      'role="status" aria-live="polite" aria-atomic="true"',
    );
    expect(warnHtml).toContain('Attenzione versione');

    const errHtml = renderToStaticMarkup(
      <ToolkitBackupPanel
        {...baseProps}
        snapshotStatusMsg={{ kind: 'error', text: 'File JSON non valido' }}
      />,
    );
    expect(errHtml).toContain(
      'role="alert" aria-live="assertive" aria-atomic="true"',
    );
    expect(errHtml).toContain('File JSON non valido');

    const emptyHtml = renderToStaticMarkup(
      <ToolkitBackupPanel {...baseProps} snapshotStatusMsg={null} />,
    );
    expect(emptyHtml).toContain(
      '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>',
    );
  });

  it('adopts StatusMessage across all 21 audited dynamic feedback sites without plain fallback elements or nested buttons', () => {
    const auditedSites: Array<{
      name: string;
      source: string;
      expectedSnippet: RegExp;
      forbiddenPlainElement: RegExp;
    }> = [
      {
        name: 'TrainerDialog (avatarError)',
        source: trainerDialogSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,200}variant="error"[\s\S]{0,200}\{avatarError\}/,
        forbiddenPlainElement: /\{avatarError && \(\s*<p\b/,
      },
      {
        name: 'MapEditorModal (uploadError)',
        source: mapEditorSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,250}variant="error"[\s\S]{0,250}\{uploadError\}/,
        forbiddenPlainElement: /\{uploadError && \(\s*<p\b/,
      },
      {
        name: 'NpcEditorPanel (avatarError)',
        source: npcEditorSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,200}variant="error"[\s\S]{0,200}\{avatarError\}/,
        forbiddenPlainElement: /\{avatarError && \(\s*<p\b/,
      },
      {
        name: 'ManageMovesModal (overcomeError)',
        source: manageMovesSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,250}variant="error"[\s\S]{0,250}\{overcomeError\}/,
        forbiddenPlainElement: /\{overcomeError && \(\s*<p\b/,
      },
      {
        name: 'ManageMovesModal (moveWarnings)',
        source: manageMovesSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,120}variant="warning"[\s\S]{0,250}moveWarnings\.length > 0/,
        forbiddenPlainElement: /\{moveWarnings\.length > 0 && \(\s*<div\b/,
      },
      {
        name: 'ManageMovesModal (detailsError)',
        source: manageMovesSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,120}variant="error"[\s\S]{0,650}action=\{[\s\S]{0,650}\{detailsError\}/,
        forbiddenPlainElement: /\{detailsError && \(\s*<div\b/,
      },
      {
        name: 'MasterArenaShell (roomErrorMessage)',
        source: masterArenaShellSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="span"[\s\S]{0,120}variant="error"[\s\S]{0,160}roomErrorMessage/,
        forbiddenPlainElement: /\{roomErrorMessage && \(\s*<span\b/,
      },
      {
        name: 'ToolkitBackupPanel (snapshotStatusMsg)',
        source: toolkitBackupSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,160}snapshotStatusMsg\?\.kind === 'error' \? 'error' : 'status'/,
        forbiddenPlainElement: /\{snapshotStatusMsg && \(\s*<div\b/,
      },
      {
        name: 'SkillCheckDialog (extendedFeedback)',
        source: skillCheckSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="span"[\s\S]{0,120}variant="status"[\s\S]{0,160}\{extendedFeedback\}/,
        forbiddenPlainElement: /\{extendedFeedback && \(\s*<span\b/,
      },
      {
        name: 'WildHabitatPanel (savedNotice)',
        source: wildHabitatSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,200}variant="status"[\s\S]{0,200}\{savedNotice\}/,
        forbiddenPlainElement: /\{savedNotice && \(\s*<p\b/,
      },
      {
        name: 'WildManualPanel (savedNotice)',
        source: wildManualSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,200}variant="status"[\s\S]{0,200}\{savedNotice\}/,
        forbiddenPlainElement: /\{savedNotice && \(\s*<p\b/,
      },
      {
        name: 'EditorIdentitySection (statusFeedback)',
        source: editorIdentitySource,
        expectedSnippet: /<StatusMessage[\s\S]{0,200}variant="status"[\s\S]{0,200}\{statusFeedback\}/,
        forbiddenPlainElement: /\{statusFeedback && \(\s*<p\b/,
      },
      {
        name: 'EggsDaycareSubTab (outOfCombatNotice)',
        source: eggsDaycareSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,250}variant="status"[\s\S]{0,250}\{outOfCombatNotice\}/,
        forbiddenPlainElement: /\{outOfCombatNotice && \(\s*<p\b/,
      },
      {
        name: 'PokemonEditorPanel (progressionNotice)',
        source: pokemonEditorSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,200}as="div"[\s\S]{0,120}variant="status"[\s\S]{0,550}action=\{[\s\S]{0,550}\{progressionNotice\}/,
        forbiddenPlainElement: /\{progressionNotice && \(\s*<div\b/,
      },
      {
        name: 'MapSidebar (avatarError)',
        source: mapSidebarSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}variant="error"[\s\S]{0,250}avatarError\.message/,
        forbiddenPlainElement: /\{avatarError && avatarError\.tokenId === selectedToken\.id && \(\s*<p\b/,
      },
      {
        name: 'PokedexDialog (detailsError)',
        source: pokedexDialogSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,120}variant="error"[\s\S]{0,450}action=\{[\s\S]{0,450}detailsError/,
        forbiddenPlainElement: /<p>\{detailsError\}<\/p>/,
      },
      {
        name: 'EvolutionModal (evolveError)',
        source: evolutionModalSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,120}variant="error"[\s\S]{0,650}action=\{[\s\S]{0,650}\{evolveError\}/,
        forbiddenPlainElement: /\{evolveError && \(\s*<div\b/,
      },
      {
        name: 'PlayerSummarySheet (statusFeedback)',
        source: playerSummarySheetSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,120}variant="warning"[\s\S]{0,400}action=\{[\s\S]{0,2000}\{statusFeedback\}/,
        forbiddenPlainElement: /\{statusFeedback && \(\s*<output\b/,
      },
      {
        name: 'PlayerSummarySheet (heldItemFeedback)',
        source: playerSummarySheetSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,160}heldItemFeedback\?\.ok \? 'success' : 'error'[\s\S]{0,800}action=\{[\s\S]{0,800}\{heldItemFeedback\?\.text\}/,
        forbiddenPlainElement: /\{heldItemFeedback && \(\s*<output\b/,
      },
      {
        name: 'MasterPlayerInspectorDialog (feedback)',
        source: masterInspectorSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,160}feedback\?\.kind === 'ok' \? 'success' : 'error'[\s\S]{0,1100}action=\{[\s\S]{0,1100}\{feedback\?\.text\}/,
        forbiddenPlainElement: /\{feedback && \(\s*<div\b/,
      },
      {
        name: 'MasterStickyHeader (masterToast)',
        source: masterStickyHeaderSource,
        expectedSnippet: /<StatusMessage[\s\S]{0,160}as="div"[\s\S]{0,160}masterToast\?\.kind === 'error' \? 'error' : 'status'[\s\S]{0,1100}action=\{[\s\S]{0,1100}masterToast\.text/,
        forbiddenPlainElement: /\{masterToast && \(\s*<div\b/,
      },
    ];

    for (const site of auditedSites) {
      expect(site.source, `${site.name} should use StatusMessage`).toMatch(
        site.expectedSnippet,
      );
      expect(
        site.source,
        `${site.name} should not render a plain unroled fallback element`,
      ).not.toMatch(site.forbiddenPlainElement);
    }
  });
});
