import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CloudSun,
  Compass,
  Crown,
  Dices,
  Flame,
  Gamepad2,
  Search,
  Swords,
  Target,
  X,
} from 'lucide-react';
import { RANK_CONFIGS, RANK_ORDER } from '../engine';
import { useRovingTablist } from '../hooks/useRovingTablist';
import { useGameStore } from '../store/useGameStore';
import {
  HELP_OPEN_EVENT,
  MASTER_SECTION_EVENT,
  type HelpCheatSection,
  type HelpGuideRole,
  type HelpMainTab,
  type HelpNavTarget,
  type HelpOpenEventDetail,
  type MasterSectionEventDetail,
} from './helpEvents';
import {
  ContestCategoryIcon,
  D6SuccessIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  PokeballIcon,
  RankIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';

export {
  HELP_OPEN_EVENT,
  MASTER_SECTION_EVENT,
  type HelpCheatSection,
  type HelpGuideRole,
  type HelpMainTab,
  type HelpNavTarget,
  type HelpOpenEventDetail,
  type MasterSectionEventDetail,
};

interface HelpReferenceDialogProps {
  open: boolean;
  onClose: () => void;
  role: HelpGuideRole;
  initialTab?: HelpMainTab;
  initialCheatSection?: HelpCheatSection;
  initialGuideRole?: HelpGuideRole;
  openToken?: number;
  onNavigate: (target: HelpNavTarget) => void;
}

type CheatEntryIconKind =
  | 'd6'
  | 'hp'
  | 'will'
  | 'status-burn'
  | 'status-paralysis'
  | 'status-poison'
  | 'status-sleep'
  | 'status-confusion'
  | 'status-frozen'
  | 'status-flinch'
  | 'status-trapped'
  | 'move-physical'
  | 'move-support'
  | 'move-special'
  | 'contest-tough'
  | 'contest-cool'
  | 'contest-clever'
  | 'pokeball'
  | 'rank-master';

interface CheatEntry {
  iconKind?: CheatEntryIconKind;
  title: string;
  tag?: string;
  text: string;
  bullets?: string[];
}

interface CheatSectionConfig {
  id: HelpCheatSection;
  label: string;
  shortLabel: string;
  icon: typeof Dices;
  entries: CheatEntry[];
}

const CHEAT_SECTIONS: CheatSectionConfig[] = [
  {
    id: 'checks',
    label: 'Prove & Dolore',
    shortLabel: 'Prove',
    icon: Dices,
    entries: [
      {
        iconKind: 'd6',
        title: 'Difficoltà delle Prove (1–5+ successi)',
        tag: 'd6 • 4+ = successo',
        text: 'Tira Attributo + Abilità (+ eventuali bonus/penalità). Ogni dado con 4, 5 o 6 vale 1 successo.',
        bullets: [
          '1 successo: Facile / compito di routine',
          '2 successi: Moderata / standard',
          '3 successi: Difficile / rischiosa',
          '4 successi: Estrema / eroica',
          '5+ successi: Leggendaria / quasi impossibile',
        ],
      },
      {
        iconKind: 'hp',
        title: 'Penalità da Dolore',
        tag: 'PS residui',
        text: 'Quando un Pokémon o un Allenatore subisce ferite gravi, rimuove successi dai tiri di azione (puoi ignorare la penalità spendendo fino a 3 Punti Volontà, 1 PV per successo rimosso):',
        bullets: [
          '≤ ½ PS massimi: −1 successo rimosso (Dolore lieve)',
          '1 PS rimanente: −3 successi rimossi (Ferita critica)',
          '0 PS: Esausto / KO (non può agire)',
        ],
      },
      {
        iconKind: 'will',
        title: 'Spesa Punti Volontà (PV)',
        tag: 'Volontà',
        text: 'Puoi spendere 1 PV per ottenere 1 successo automatico o per resistere a effetti mentali / stati che lo richiedono. Alcune abilità o mosse richiedono 1 PV per attivarsi.',
      },
      {
        iconKind: 'd6',
        title: 'Azioni Multiple nel Round',
        tag: '1–5 successi',
        text: 'Puoi eseguire fino a 5 azioni nello stesso round: la difficoltà aumenta da 1 a 5 successi richiesti (1ª azione: 1 successo, 2ª: 2 successi, …, 5ª: 5 successi). Schivata e Contrasto sono esenti dalla difficoltà per Azioni Multiple (usano solo i successi netti dell’attaccante), mentre le Mosse di Reazione la seguono normalmente.',
      },
    ],
  },
  {
    id: 'statuses',
    label: 'Stati Alterati',
    shortLabel: 'Stati',
    icon: Flame,
    entries: [
      {
        iconKind: 'status-burn',
        title: 'Scottatura 1 / 2 / 3',
        tag: 'Persistente',
        text: 'Infligge danni all’applicazione e a fine round (ignora le difese): 1° grado = 1 Danno; 2° grado = 2 Danni Letali; 3° grado = 3 Danni Letali (+1 danno per ogni round successivo).',
      },
      {
        iconKind: 'status-paralysis',
        title: 'Paralisi',
        tag: 'Persistente',
        text: '−2 Destrezza (minimo 0) e velocità di movimento dimezzata.',
      },
      {
        iconKind: 'status-poison',
        title: 'Veleno / Gravemente Avvelenato',
        tag: 'Persistente',
        text: 'Veleno infligge 2 Danni all’applicazione e a fine round (ignora le difese). Gravemente Avvelenato infligge 2 Danni all’applicazione e danni crescenti (+1 per round) a fine round finché non viene curato.',
      },
      {
        iconKind: 'status-sleep',
        title: 'Sonno',
        tag: 'Persistente',
        text: 'Il bersaglio non può agire né schivare. A inizio turno tira Percezione come Azione: si sveglia accumulando 5 successi complessivi.',
      },
      {
        iconKind: 'status-confusion',
        title: 'Confusione',
        tag: 'Volatile',
        text: 'Rimuove successi ai tiri in base al Rango (−1 Iniziale–Standard, −2 Avanzato–Asso, −3 Maestro+). Se l’azione fallisce, il bersaglio subisce 1 Danno.',
      },
      {
        iconKind: 'status-frozen',
        title: 'Congelamento',
        tag: 'Persistente',
        text: 'Intrappola il bersaglio in un blocco di ghiaccio da 5 PS con 2 Difesa e 2 Difesa Speciale: si spezza colpendolo con Mosse o istantaneamente con qualsiasi Mossa superefficace contro Ghiaccio.',
      },
      {
        iconKind: 'status-flinch',
        title: 'Tentennamento',
        tag: 'Volatile',
        text: 'Il bersaglio perde l’azione successiva in quel round se non l’ha ancora eseguita.',
      },
      {
        iconKind: 'status-trapped',
        title: 'Intrappolamento',
        tag: 'Volatile',
        text: 'Impedisce la fuga e la sostituzione volontaria finché dura la presa o la tecnica; spesso infligge 1 danno a fine round.',
      },
    ],
  },
  {
    id: 'combat',
    label: 'Lotta & Manovre',
    shortLabel: 'Lotta',
    icon: Swords,
    entries: [
      {
        iconKind: 'move-physical',
        title: 'Tiro di Precisione',
        tag: 'Attacco',
        text: 'Tira Attributo della mossa + Abilità indicata (es. Forza + Rissa). Ogni successo oltre la Precisione richiesta aiuta a battere la difesa.',
      },
      {
        iconKind: 'move-support',
        title: 'Schivata vs Contrasto',
        tag: 'Reazione',
        text: 'Schivata: Destrezza + Evasione per evitare del tutto il colpo. Contrasto: Forza + Contrasto (attacchi fisici) o Speciale + Contrasto (attacchi speciali) per deviare o bloccare il colpo.',
      },
      {
        iconKind: 'move-special',
        title: 'Danno, STAB, Critico & 0 Successi',
        tag: 'Calcolo Danno',
        text: 'Pool Danno = Forza/Speciale + Potenza mossa (+1 STAB se lo stesso tipo) − Difesa/Dif. Speciale del bersaglio.',
        bullets: [
          'Critico: +2 dadi di danno (o bonus della mossa/abilità)',
          'Superefficace: +1 danno extra (o +2 se doppia debolezza) aggiunto dopo il tiro, non dadi aggiuntivi',
          'Regola 0 successi: un colpo che colpisce infligge comunque almeno 1 danno minimo (salvo immunità).',
        ],
      },
      {
        iconKind: 'contest-tough',
        title: 'Manovre Neutrali in Lotta',
        tag: 'Azioni tattiche',
        text: 'Usabili in Arena anche senza mosse offensive:',
        bullets: [
          'Aiutare: concede +1d6 o un supporto all’alleato',
          'Riparo: migliora la copertura contro gli attacchi in arrivo',
          'Afferrare: blocca il bersaglio e lo prepara ad altre azioni',
          'Disarmare: fa cadere lo strumento tenuto dal bersaglio',
          'Spingere: sposta l’avversario o interrompe la posizione',
          'Fai da Scudo: assorbi un attacco diretto a un alleato vicino',
          'Stabilizzare: ferma il peggioramento di un Pokémon a 0 PS',
        ],
      },
    ],
  },
  {
    id: 'capture',
    label: 'Cattura & Ball',
    shortLabel: 'Cattura',
    icon: Target,
    entries: [
      {
        iconKind: 'pokeball',
        title: 'Tiro di Lancio',
        tag: 'Base',
        text: 'Destrezza/Forza + Lancio (scegli il valore più alto). Il bersaglio deve essere colpito dal lancio per attivare il tiro di sigillo della Ball.',
      },
      {
        iconKind: 'hp',
        title: 'Bonus PS e Bonus Stati',
        tag: 'Modificatori',
        text: 'I modificatori si sommano per aumentare i successi o ridurre la resistenza del Pokémon selvatico:',
        bullets: [
          '≤ ½ PS massimi: +1 bonus cattura',
          '1 PS rimanente: +2 bonus cattura',
          'Problema di Stato attivo: +1 per ogni problema di stato attivo',
        ],
      },
      {
        title: 'Fallimento Critico',
        tag: 'Rischio',
        text: 'In caso di fallimento critico (3 successi in meno di quelli richiesti), il Pokémon si libera e la Poké Ball diventa inutilizzabile (può inoltre provocare la fuga o una reazione ostile).',
      },
      {
        iconKind: 'pokeball',
        title: 'Principali Poké Ball & Ambiente',
        tag: 'Riepilogo',
        text: 'Scegli la Ball in base al contesto per massimizzare il bonus:',
        bullets: [
          'Poké Ball: sigillo da 4 dadi',
          'Mega Ball: sigillo da 6 dadi',
          'Ultra Ball: sigillo da 8 dadi',
          'Sub Ball / Rete Ball: bonus in acqua o contro Coleottero/Acqua',
          'Scuro Ball: bonus di notte o in grotta',
          'Velox Ball: forte bonus nel 1° round di incontro',
          'Bis Ball / Timer Ball: bonus con specie già catturata o lotta lunga',
        ],
      },
    ],
  },
  {
    id: 'weather_ranks',
    label: 'Meteo, Campi & 8 Ranghi',
    shortLabel: 'Meteo/Ranghi',
    icon: CloudSun,
    entries: [
      {
        iconKind: 'contest-cool',
        title: 'Condizioni Meteo',
        tag: 'Campo',
        text: 'Modificano danni, Precisione o fine round per tutti i Pokémon in campo:',
        bullets: [
          'Sole: potenzia Fuoco, indebolisce Acqua',
          'Pioggia: potenzia Acqua, indebolisce Fuoco',
          'Sabbia: danneggia a fine round i non Roccia/Terra/Acciaio',
          'Neve / Grandine: favorisce Ghiaccio (bonus Difesa o danni di fine round)',
        ],
      },
      {
        iconKind: 'contest-clever',
        title: 'Campi (Terrains) & Schermi',
        tag: 'Area',
        text: 'I Campi potenziano tipi specifici e offrono protezioni per chi tocca terra (Erboso, Elettrico, Psichico, Nebbioso). Gli Schermi (Riflesso, Schermoluce, Velaurora) riducono i danni in arrivo finché attivi.',
      },
      {
        iconKind: 'rank-master',
        title: 'I 8 Ranghi di Pokérole 3.0',
        tag: 'Progressione',
        text: 'La scala di crescita degli Allenatori e dei Pokémon (dal primo viaggio alla Lega):',
        bullets: RANK_ORDER.map((id, idx) => {
          const cfg = RANK_CONFIGS[id];
          return `${idx + 1}. ${cfg.nameIt} (${cfg.nameEn})`;
        }),
      },
    ],
  },
];

interface GuideItem {
  title: string;
  where: string;
  target: HelpNavTarget;
}

interface GuideGroup {
  heading: string;
  items: GuideItem[];
}

const PLAYER_GUIDE_GROUPS: GuideGroup[] = [
  {
    heading: 'Squadra, Schede & Progressione',
    items: [
      {
        title: 'Squadra & Box PC',
        where: 'Tab "Squadra & Schede": gestisci i 6 attivi, sposta nel Box e controlla PS/PV.',
        target: { kind: 'tab', tab: 'team' },
      },
      {
        title: 'Level Up, Evoluzioni & Vitamine',
        where: 'Tab "Squadra & Schede": apri la scheda del Pokémon per allenamento, evoluzioni e statistiche.',
        target: { kind: 'tab', tab: 'team' },
      },
      {
        title: 'Scheda Allenatore, Medaglie & Fiocchi',
        where: 'Bottone col tuo nome nella Navbar: modifica dati, rango, medaglie e fiocchi.',
        target: { kind: 'dialog', dialog: 'trainer' },
      },
      {
        title: 'Zaino, Pokémarket & Crafting',
        where: 'Bottone "Zaino & Shop" nella Navbar: usa oggetti, acquista e crea consumabili.',
        target: { kind: 'dialog', dialog: 'shop' },
      },
    ],
  },
  {
    heading: 'Sessione, Lotta & Strumenti Live',
    items: [
      {
        title: 'Prove & Tiri Contrapposti',
        where: 'Bottone "Prove" nella Navbar: lancia prove abilità standard, estese o contrapposte.',
        target: { kind: 'dialog', dialog: 'checks' },
      },
      {
        title: 'Arena & Reazioni Live',
        where: 'Tab "Arena": un pallino rosso pulsante indica una battaglia in corso. Quando l\'Arena è in attesa vedi "Nessuna battaglia in corso"; appena il Master avvia lo scontro puoi inviare il tuo Pokémon, scegliere mosse e rispondere a Schivata/Contrasto Live.',
        target: { kind: 'tab', tab: 'arena' },
      },
      {
        title: 'Gare Pokémon',
        where: 'Tab "Gare": partecipa a round di esibizione, stile e punteggi Live.',
        target: { kind: 'tab', tab: 'contest' },
      },
      {
        title: 'Pokédex & Diario Condiviso',
        where: 'Bottoni "Pokédex" e "Diario" nella Navbar: consulta specie catturate e obiettivi.',
        target: { kind: 'dialog', dialog: 'pokedex' },
      },
      {
        title: 'Stanza Live Multiplayer',
        where: 'Bottone "Stanza Live" nella Navbar: entra con il codice del Master o vedi i partecipanti.',
        target: { kind: 'dialog', dialog: 'room' },
      },
    ],
  },
];

const MASTER_GUIDE_GROUPS: GuideGroup[] = [
  {
    heading: '1. Prima della sessione',
    items: [
      {
        title: 'Crea o gestisci Stanza Live',
        where: 'Bottone "Stanza Live" nella Navbar: genera il codice stanza e controlla il gruppo.',
        target: { kind: 'dialog', dialog: 'room' },
      },
      {
        title: 'Prepara obiettivi & note campagna',
        where: 'Bottone "Diario" nella Navbar: imposta missioni, appunti e bacheca condivisa.',
        target: { kind: 'dialog', dialog: 'journal' },
      },
      {
        title: 'Controlla squadre e giocatori',
        where: 'Tab "Pannello Master" (sezione Giocatori): verifica schede, Pokémon e badge.',
        target: { kind: 'tab', tab: 'master', masterSection: 'players' },
      },
    ],
  },
  {
    heading: '2. Esplorazione & Campagna',
    items: [
      {
        title: 'Orologio scena, Giorno & Ambiente',
        where: 'Tab "Pannello Master" (sezione Scena): avanza giorno/notte e promemoria abilità.',
        target: { kind: 'tab', tab: 'master', masterSection: 'scene' },
      },
      {
        title: 'Richiedi Prove & Prove Estese',
        where: 'Bottone "Prove" o "Pannello Master" (sezione Prove): lancia sfide di gruppo.',
        target: { kind: 'dialog', dialog: 'checks' },
      },
      {
        title: 'Genera incontri selvatici / NPC',
        where: 'Tab "Pannello Master" (sezione Incontri): genera nemici e inviali in Arena.',
        target: { kind: 'tab', tab: 'master', masterSection: 'encounters' },
      },
      {
        title: 'Gare Pokémon',
        where: 'Tab "Gare": gestisci categoria, round e giudici per le esibizioni.',
        target: { kind: 'tab', tab: 'contest' },
      },
    ],
  },
  {
    heading: '3. In Combattimento',
    items: [
      {
        title: 'Gestisci Arena, turni & reazioni',
        where: 'Tab "Arena": pallino rosso pulsante quando una lotta è attiva. Avvia in 1 clic (1v1, 2v2/Orda, Arena Libera) oppure invia selvatici/PNG dal Pannello Master per attivarla in automatico. Chiudila in modo pulito con Reset Incontro, Assegna Ricompense & Chiudi Lotta o Pulisci Arena dopo Fuga.',
        target: { kind: 'tab', tab: 'arena' },
      },
      {
        title: 'Richieste rapide (Oggetti/Cura/Cambio)',
        where: 'Tab "Pannello Master" (sezione Azioni Live): invia richieste mirate ai giocatori.',
        target: { kind: 'tab', tab: 'master', masterSection: 'requests' },
      },
    ],
  },
  {
    heading: '4. Fine Lotta & Fine Sessione',
    items: [
      {
        title: 'Assegna XP, ricompense & Pokémon',
        where: 'Tab "Pannello Master" (sezione Ricompense): regala Pokémon, oggetti o riposo.',
        target: { kind: 'tab', tab: 'master', masterSection: 'rewards' },
      },
      {
        title: 'Aggiorna Pokédex & Diario',
        where: 'Bottoni "Pokédex" e "Diario" nella Navbar: segna progressi e obiettivi completati.',
        target: { kind: 'dialog', dialog: 'journal' },
      },
    ],
  },
];

function renderCheatEntryIcon(iconKind?: CheatEntryIconKind) {
  switch (iconKind) {
    case 'd6':
      return <D6SuccessIcon size={15} />;
    case 'hp':
      return <HpHeartIcon size={15} />;
    case 'will':
      return <WillShieldIcon size={15} />;
    case 'status-burn':
      return <StatusIcon status="burn1" size={16} />;
    case 'status-paralysis':
      return <StatusIcon status="paralysis" size={16} />;
    case 'status-poison':
      return <StatusIcon status="poison" size={16} />;
    case 'status-sleep':
      return <StatusIcon status="sleep" size={16} />;
    case 'status-confusion':
      return <StatusIcon status="confusion" size={16} />;
    case 'status-frozen':
      return <StatusIcon status="frozen" size={16} />;
    case 'status-flinch':
      return <StatusIcon status="flinch" size={16} />;
    case 'status-trapped':
      return <StatusIcon status="trapped" size={16} />;
    case 'move-physical':
      return <MoveCategoryIcon category="Physical" size={15} />;
    case 'move-support':
      return <MoveCategoryIcon category="Support" size={15} />;
    case 'move-special':
      return <MoveCategoryIcon category="Special" size={15} />;
    case 'contest-tough':
      return <ContestCategoryIcon category="tough" size={15} />;
    case 'contest-cool':
      return <ContestCategoryIcon category="cool" size={15} />;
    case 'contest-clever':
      return <ContestCategoryIcon category="clever" size={15} />;
    case 'pokeball':
      return <PokeballIcon size={15} />;
    case 'rank-master':
      return <RankIcon rank="master" size={16} />;
    default:
      return null;
  }
}

const HELP_MAIN_TABS: readonly HelpMainTab[] = ['cheatsheet', 'guide'];

export function HelpReferenceDialog({
  open,
  onClose,
  role,
  initialTab = 'cheatsheet',
  initialCheatSection = 'checks',
  initialGuideRole,
  openToken = 0,
  onNavigate,
}: HelpReferenceDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const searchId = useId();
  const tabsBaseId = useId();

  const [mainTab, setMainTab] = useState<HelpMainTab>(initialTab);
  const [cheatSection, setCheatSection] =
    useState<HelpCheatSection>(initialCheatSection);
  const [guideRole, setGuideRole] = useState<HelpGuideRole>(
    initialGuideRole ?? role,
  );
  const [query, setQuery] = useState('');
  const [lastSyncKey, setLastSyncKey] = useState<string>('');

  const syncKey = open
    ? `${openToken}:${initialTab}:${initialCheatSection}:${initialGuideRole ?? role}`
    : '';

  if (open && syncKey !== lastSyncKey) {
    setLastSyncKey(syncKey);
    setMainTab(initialTab);
    setCheatSection(initialCheatSection);
    setGuideRole(initialGuideRole ?? role);
    setQuery('');
  } else if (!open && lastSyncKey !== '') {
    setLastSyncKey('');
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

  const normalizedQuery = query.trim().toLowerCase();

  const cheatSectionIds = useMemo(
    () => CHEAT_SECTIONS.map((s) => s.id),
    [],
  );

  const mainTablist = useRovingTablist<HelpMainTab>({
    tabs: HELP_MAIN_TABS,
    activeTab: mainTab,
    onSelect: setMainTab,
    idPrefix: tabsBaseId,
  });

  const cheatTablist = useRovingTablist<HelpCheatSection>({
    tabs: cheatSectionIds,
    activeTab: cheatSection,
    onSelect: setCheatSection,
    idPrefix: `${tabsBaseId}-cheat`,
  });

  const filteredCheatSections = useMemo(() => {
    if (!normalizedQuery) {
      return CHEAT_SECTIONS.filter((s) => s.id === cheatSection);
    }
    return CHEAT_SECTIONS.map((sec) => ({
      ...sec,
      entries: sec.entries.filter(
        (entry) =>
          entry.title.toLowerCase().includes(normalizedQuery) ||
          entry.text.toLowerCase().includes(normalizedQuery) ||
          (entry.tag?.toLowerCase().includes(normalizedQuery) ?? false) ||
          (entry.bullets?.some((b) =>
            b.toLowerCase().includes(normalizedQuery),
          ) ??
            false),
      ),
    })).filter((sec) => sec.entries.length > 0);
  }, [cheatSection, normalizedQuery]);

  const activeGuideGroups =
    guideRole === 'master' ? MASTER_GUIDE_GROUPS : PLAYER_GUIDE_GROUPS;

  const filteredGuideGroups = useMemo(() => {
    if (!normalizedQuery) return activeGuideGroups;
    return activeGuideGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.title.toLowerCase().includes(normalizedQuery) ||
            item.where.toLowerCase().includes(normalizedQuery) ||
            group.heading.toLowerCase().includes(normalizedQuery),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [activeGuideGroups, normalizedQuery]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose();
    }
  };

  const handleGo = (target: HelpNavTarget) => {
    onClose();
    if (target.kind === 'tab' && target.masterSection) {
      useGameStore.getState().setPendingMasterSection(target.masterSection);
    }
    onNavigate(target);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleBackdropClick}
      className="pr-dialog max-h-[90dvh] w-[min(96vw,54rem)] max-w-[min(96vw,54rem)] overflow-y-auto p-0"
    >
      <div className="sticky top-0 z-10 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]">
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, var(--pr-accent-crimson) 0%, var(--pr-accent-gold) 52%, var(--pr-accent-sky) 100%)',
          }}
        />
        <div className="px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 14%, transparent)',
                  color: 'var(--pr-accent-sky)',
                }}
              >
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="font-display truncate text-base font-bold text-[var(--pr-text)] sm:text-lg"
                >
                  Regole &amp; Guida Rapida
                </h2>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Cheat-sheet Pokérole 3.0 e scorciatoie verso tutte le sezioni
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Regole e Guida"
              className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Sezioni guida"
              className="pr-panel-inset grid grid-cols-2 gap-1 p-1"
            >
              <button
                type="button"
                {...mainTablist.getTabProps('cheatsheet')}
                onClick={() => setMainTab('cheatsheet')}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors"
                style={
                  mainTab === 'cheatsheet'
                    ? {
                        backgroundColor: 'var(--pr-accent-crimson)',
                        color: 'var(--pr-on-crimson)',
                      }
                    : {
                        color: 'var(--pr-text-muted)',
                      }
                }
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Cheat-Sheet Corebook</span>
              </button>
              <button
                type="button"
                {...mainTablist.getTabProps('guide')}
                onClick={() => setMainTab('guide')}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors"
                style={
                  mainTab === 'guide'
                    ? {
                        backgroundColor: 'var(--pr-accent-gold)',
                        color: 'var(--pr-on-gold)',
                      }
                    : {
                        color: 'var(--pr-text-muted)',
                      }
                }
              >
                <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Dove trovo cosa</span>
              </button>
            </div>

            <div className="relative sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-subtle)]"
                aria-hidden="true"
              />
              <label htmlFor={searchId} className="sr-only">
                Filtra regole o funzioni
              </label>
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mainTab === 'cheatsheet'
                    ? 'Cerca regola, stato, Ball...'
                    : 'Cerca funzione o pannello...'
                }
                className="pr-input py-1.5 pl-8 pr-3 text-xs placeholder:text-[var(--pr-text-subtle)]"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {mainTab === 'cheatsheet' ? (
          <div
            {...mainTablist.getPanelProps('cheatsheet')}
            className="space-y-4"
          >
            {!normalizedQuery && (
              <div
                role="tablist"
                aria-label="Schede Cheat-Sheet"
                className="flex flex-wrap gap-1.5"
              >
                {CHEAT_SECTIONS.map((sec) => {
                  const Icon = sec.icon;
                  const active = cheatSection === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      {...cheatTablist.getTabProps(sec.id)}
                      onClick={() => setCheatSection(sec.id)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                      style={
                        active
                          ? {
                              borderColor: 'var(--pr-accent-sky)',
                              backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 16%, transparent)',
                              color: 'var(--pr-accent-sky)',
                            }
                          : {
                              borderColor: 'var(--pr-border)',
                              backgroundColor: 'var(--pr-surface-alt)',
                              color: 'var(--pr-text-muted)',
                            }
                      }
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">{sec.label}</span>
                      <span className="sm:hidden">{sec.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {filteredCheatSections.length === 0 ? (
              <div className="pr-panel-inset p-6 text-center text-xs text-[var(--pr-text-muted)]">
                Nessuna regola trovata per &ldquo;{query.trim()}&rdquo;.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredCheatSections.map((sec) => {
                  const Icon = sec.icon;
                  const cheatPanelProps = !normalizedQuery
                    ? cheatTablist.getPanelProps(sec.id)
                    : undefined;
                  return (
                    <section
                      key={sec.id}
                      {...cheatPanelProps}
                      className="space-y-2.5"
                    >
                      {normalizedQuery && (
                        <h3
                          className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--pr-accent-sky)' }}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{sec.label}</span>
                        </h3>
                      )}
                      <div className="grid gap-3 sm:grid-cols-2">
                        {sec.entries.map((entry) => {
                          const entryIcon = renderCheatEntryIcon(entry.iconKind);
                          return (
                            <article
                              key={entry.title}
                              className="pr-card-editorial"
                            >
                              <div className="p-3.5">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <h4 className="font-display flex min-w-0 items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                                    {entryIcon && (
                                      <span
                                        className="shrink-0"
                                        style={{ color: 'var(--pr-accent-sky)' }}
                                      >
                                        {entryIcon}
                                      </span>
                                    )}
                                    <span>{entry.title}</span>
                                  </h4>
                                  {entry.tag && (
                                    <span
                                      className="font-mono-num shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                                      style={{
                                        borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 35%, transparent)',
                                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 10%, transparent)',
                                        color: 'var(--pr-accent-sky)',
                                      }}
                                    >
                                      {entry.tag}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1.5 text-xs leading-relaxed text-[var(--pr-text-muted)]">
                                  {entry.text}
                                </p>
                                {entry.bullets && (
                                  <ul className="mt-2 space-y-1 border-t border-[var(--pr-border)] pt-2 text-xs text-[var(--pr-text)]">
                                    {entry.bullets.map((b) => (
                                      <li key={b} className="flex items-start gap-1.5">
                                        <span
                                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                                          style={{ backgroundColor: 'var(--pr-accent-crimson)' }}
                                          aria-hidden="true"
                                        />
                                        <span>{b}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div
            {...mainTablist.getPanelProps('guide')}
            className="space-y-4"
          >
            {role === 'master' && (
              <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                <span className="text-xs font-medium text-[var(--pr-text-muted)]">
                  Visualizza percorso per:
                </span>
                <div
                  role="group"
                  aria-label="Ruolo guida"
                  className="inline-flex rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-0.5 text-xs"
                >
                  <button
                    type="button"
                    aria-pressed={guideRole === 'master'}
                    onClick={() => setGuideRole('master')}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 font-semibold transition-colors"
                    style={
                      guideRole === 'master'
                        ? {
                            backgroundColor: 'var(--pr-accent-gold)',
                            color: 'var(--pr-on-gold)',
                          }
                        : {
                            color: 'var(--pr-text-muted)',
                          }
                    }
                  >
                    <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Guida Master</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={guideRole === 'player'}
                    onClick={() => setGuideRole('player')}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 font-semibold transition-colors"
                    style={
                      guideRole === 'player'
                        ? {
                            backgroundColor: 'var(--pr-accent-emerald)',
                            color: 'var(--pr-on-emerald)',
                          }
                        : {
                            color: 'var(--pr-text-muted)',
                          }
                    }
                  >
                    <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Guida Giocatore</span>
                  </button>
                </div>
              </div>
            )}

            {filteredGuideGroups.length === 0 ? (
              <div className="pr-panel-inset p-6 text-center text-xs text-[var(--pr-text-muted)]">
                Nessuna voce trovata per &ldquo;{query.trim()}&rdquo;.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredGuideGroups.map((group) => (
                  <section key={group.heading} className="space-y-2">
                    <h3
                      className="font-display text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--pr-accent-gold)' }}
                    >
                      {group.heading}
                    </h3>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {group.items.map((item) => (
                        <div
                          key={item.title}
                          className="pr-panel-inset flex flex-col justify-between gap-2.5 p-3.5"
                        >
                          <div>
                            <h4 className="font-display text-sm font-bold text-[var(--pr-text)]">
                              {item.title}
                            </h4>
                            <p className="mt-1 text-xs leading-relaxed text-[var(--pr-text-muted)]">
                              {item.where}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleGo(item.target)}
                            className="pr-btn-secondary min-h-8 w-fit px-3 py-1 text-xs"
                          >
                            <span>Vai</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
