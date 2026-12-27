import { RANK_ORDER } from '../../engine';
import { getLocalizedRankLabel } from '../index';
import type { HelpContentBundle } from './types';

export const itHelpContent: HelpContentBundle = {
  cheatSections: [
    {
      id: 'checks',
      label: 'Prove & Dolore',
      shortLabel: 'Prove',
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
          text: '−2 Destrezza (minimo 0) per 12 ore. A Destrezza 0 il Pokémon è narrativamente immobilizzato, ma finché ha una riserva di dadi può comunque compiere azioni.',
        },
        {
          iconKind: 'status-poison',
          title: 'Veleno / Gravemente Avvelenato',
          tag: 'Persistente',
          text: 'Veleno infligge 2 Danni all’applicazione e a fine round (ignora le difese). Gravemente Avvelenato infligge 2 Danni Letali all’applicazione e a fine round, aumentando di +1 per ogni round in cui non viene curato.',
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
          bullets: RANK_ORDER.map(
            (id, idx) =>
              `${idx + 1}. ${getLocalizedRankLabel(id, 'it')} (${getLocalizedRankLabel(id, 'en')})`,
          ),
        },
      ],
    },
  ],
  playerGuideGroups: [
    {
      heading: 'Squadra, Schede & Progressione',
      items: [
        {
          title: 'Squadra & Box PC',
          where:
            'Tab "Squadra & Schede": gestisci i 6 attivi, sposta nel Box e controlla PS/PV.',
          target: { kind: 'tab', tab: 'team' },
        },
        {
          title: 'Level Up, Evoluzioni & Vitamine',
          where:
            'Tab "Squadra & Schede": apri la scheda del Pokémon per allenamento, evoluzioni e statistiche.',
          target: { kind: 'tab', tab: 'team' },
        },
        {
          title: 'Scheda Allenatore, Medaglie & Fiocchi',
          where:
            'Bottone col tuo nome nella Navbar: modifica dati, rango, medaglie e fiocchi.',
          target: { kind: 'dialog', dialog: 'trainer' },
        },
        {
          title: 'Zaino, Pokémarket & Crafting',
          where:
            'Bottone "Zaino & Shop" nella Navbar: usa oggetti, acquista e crea consumabili.',
          target: { kind: 'dialog', dialog: 'shop' },
        },
      ],
    },
    {
      heading: 'Sessione, Lotta & Strumenti Live',
      items: [
        {
          title: 'Prove & Tiri Contrapposti',
          where:
            'Bottone "Prove" nella Navbar: lancia prove abilità standard, estese o contrapposte.',
          target: { kind: 'dialog', dialog: 'checks' },
        },
        {
          title: 'Arena & Reazioni Live',
          where:
            'Tab "Arena": un pallino rosso pulsante indica una battaglia in corso. Quando l\'Arena è in attesa vedi "Nessuna battaglia in corso"; appena il Master avvia lo scontro puoi inviare il tuo Pokémon, scegliere mosse e rispondere a Schivata/Contrasto Live.',
          target: { kind: 'tab', tab: 'arena' },
        },
        {
          title: 'Gare Pokémon',
          where:
            'Tab "Gare": partecipa a round di esibizione, stile e punteggi Live.',
          target: { kind: 'tab', tab: 'contest' },
        },
        {
          title: 'Pokédex & Diario Condiviso',
          where:
            'Bottoni "Pokédex" e "Diario" nella Navbar: consulta specie catturate e obiettivi.',
          target: { kind: 'dialog', dialog: 'pokedex' },
        },
        {
          title: 'Stanza Live Multiplayer',
          where:
            'Bottone "Stanza Live" nella Navbar: entra con il codice del Master o vedi i partecipanti.',
          target: { kind: 'dialog', dialog: 'room' },
        },
      ],
    },
  ],
  masterGuideGroups: [
    {
      heading: '1. Prima della sessione',
      items: [
        {
          title: 'Crea o gestisci Stanza Live',
          where:
            'Bottone "Stanza Live" nella Navbar: genera il codice stanza e controlla il gruppo.',
          target: { kind: 'dialog', dialog: 'room' },
        },
        {
          title: 'Prepara obiettivi & note campagna',
          where:
            'Bottone "Diario" nella Navbar: imposta missioni, appunti e bacheca condivisa.',
          target: { kind: 'dialog', dialog: 'journal' },
        },
        {
          title: 'Controlla squadre e giocatori',
          where:
            'Tab "Pannello Master" (sezione Giocatori): verifica schede, Pokémon e badge.',
          target: { kind: 'tab', tab: 'master', masterSection: 'players' },
        },
      ],
    },
    {
      heading: '2. Esplorazione & Campagna',
      items: [
        {
          title: 'Orologio scena, Giorno & Ambiente',
          where:
            'Tab "Pannello Master" (sezione Scena): avanza giorno/notte e promemoria abilità.',
          target: { kind: 'tab', tab: 'master', masterSection: 'scene' },
        },
        {
          title: 'Richiedi Prove & Prove Estese',
          where:
            'Bottone "Prove" o "Pannello Master" (sezione Prove): lancia sfide di gruppo.',
          target: { kind: 'dialog', dialog: 'checks' },
        },
        {
          title: 'Genera incontri selvatici / NPC',
          where:
            'Tab "Pannello Master" (sezione Incontri): genera nemici e inviali in Arena.',
          target: { kind: 'tab', tab: 'master', masterSection: 'encounters' },
        },
        {
          title: 'Gare Pokémon',
          where:
            'Tab "Gare": gestisci categoria, round e giudici per le esibizioni.',
          target: { kind: 'tab', tab: 'contest' },
        },
      ],
    },
    {
      heading: '3. In Combattimento',
      items: [
        {
          title: 'Gestisci Arena, turni & reazioni',
          where:
            'Tab "Arena": pallino rosso pulsante quando una lotta è attiva. Avvia in 1 clic (1v1, 2v2/Orda, Arena Libera) oppure invia selvatici/PNG dal Pannello Master per attivarla in automatico. Chiudila in modo pulito con Reset Incontro, Assegna Ricompense & Chiudi Lotta o Pulisci Arena dopo Fuga.',
          target: { kind: 'tab', tab: 'arena' },
        },
        {
          title: 'Richieste rapide (Oggetti/Cura/Cambio)',
          where:
            'Tab "Pannello Master" (sezione Azioni Live): invia richieste mirate ai giocatori.',
          target: { kind: 'tab', tab: 'master', masterSection: 'requests' },
        },
      ],
    },
    {
      heading: '4. Fine Lotta & Fine Sessione',
      items: [
        {
          title: 'Assegna XP, ricompense & Pokémon',
          where:
            'Tab "Pannello Master" (sezione Ricompense): regala Pokémon, oggetti o riposo.',
          target: { kind: 'tab', tab: 'master', masterSection: 'rewards' },
        },
        {
          title: 'Aggiorna Pokédex & Diario',
          where:
            'Bottoni "Pokédex" e "Diario" nella Navbar: segna progressi e obiettivi completati.',
          target: { kind: 'dialog', dialog: 'journal' },
        },
      ],
    },
  ],
};
