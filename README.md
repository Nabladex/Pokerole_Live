# Pokérole Live (`alpha-5.2.S` — *Redesign Completo Stitch Corebook 3.0, Schede Pokédex & Allineamento Regole v3.0*)

Web app statica per gestire e automatizzare sessioni del gioco di ruolo **Pokérole 3.0** (basata sul *Corebook ITA v3.0*), sia in modalità locale/offline che in multiplayer in tempo reale.

Progettata per azzerare calcoli e burocrazia al tavolo — con un'interfaccia stile videogioco Pokémon per i Giocatori e controlli tattici completi per il Master — **senza mai imporre blocchi rigidi che ostacolino il roleplay** (ogni automazione prevede avvisi morbidi o override del Master).

- **App Live:** https://nabladex.github.io/Pokerole_Live/
- **Repository GitHub:** https://github.com/Nabladex/Pokerole_Live

---

## Novità `alpha-4.3.S` — *Blindatura Sincronizzazione Live & Snapshot*

- **Nessuna perdita di progressi su Firestore (`syncPlayerEntry`):** aggiornamento puntuale dei singoli sotto-campi di `players.<pid>.*` con osservazione e invio completi di `pokedex`, `eggs`, `ribbons`, `badges` e `badgeList` (evita la cancellazione accidentale durante l'auto-sync).
- **Zero rollback su Arena, Evoluzioni e Vitamine:** rimossi tutti i filtri `pendingPatchIds` errati sulle 11 transazioni server-side (colpi 1-tocco, multi-bersaglio, subentri KO/PNG, Staffetta, Vitamine, Evoluzioni, Pokédex, Medaglie e Fiocchi).
- **Allineamento completo a 2 vie (`RoomPlayerEntry ↔ useGameStore`):** `onSnapshot`, `createRoom` e `joinRoom` riallineano integralmente nome, rango, Pokédollari, Zaino, Pietrachiave, Pokédex, Uova, Medaglie e Fiocchi.
- **Stop race condition & scambi atomici:** cancellazione sistematica dei timer di auto-sync pendenti prima delle transazioni e sugli snapshot remoti, scambio Pokémon in Stanza Live portato in `runTransaction` con auto-sync Pokédex, riconnessione offline isolata dal salvataggio locale e ripristino Snapshot JSON con rigenerazione `lastPatchId` e pulizia sicura dell'Arena.

## Novità `alpha-4.2.S` — *Fix Centro Pokémon Live, Permessi Reazione & Regia Turno*

- **Sync Centro Pokémon & cure server-side in Live:** le cure e il ripristino completo al Centro Pokémon sincronizzano correttamente lo stato server-side nella stanza multiplayer Live.
- **Permessi di reazione autoritativi (1v1 e 2v2/Orde):** la finestra di reazione distingue in modo affidabile chi controlla il bersaglio (Giocatore proprietario o Master per PNG/Selvatici), mostrando al Master un pannello *Override Master* collassabile quando il difensore è controllato da un altro giocatore.
- **Barra Regia Turno & badge `▶ DI TURNO`:** introdotta una barra fissa di regia turno sia per il Giocatore sia per il Master (con azioni rapide contestuali su iniziativa, risoluzione colpo, stati bloccanti, chiusura round e cambio turno) insieme al badge `▶ DI TURNO` negli HUD 1v1 e 2v2/Orda.

## Novità `alpha-4.1.S` — *Tema Chiaro Predefinito & Nuovo Switch Tema*

- **Tema Chiaro *"Pagina Manuale"* predefinito:** al primo accesso (senza preferenza salvata in `localStorage`) l'app si apre subito in tema chiaro caldo senza flash scuri, mantenendo piena persistenza quando l'utente sceglie il tema scuro *Corebook Dark*.
- **Nuovo interruttore `Tema (Chiaro / Scuro)` con icona `Contrast`:** sostituito il vecchio pulsante Sole/Luna con uno switch a pillola dedicato (zero ambiguità con l'Orologio di Scena Giorno/Notte), spostato in posizione centrale nella barra di navigazione tra i tab principali e lo switch di ruolo, e riutilizzato in modo coerente nella schermata iniziale.

## Novità `alpha-4.0.S` — *Overhaul Estetico & Icone Corebook 3.0*

- **Design System Dual-Theme (senza FOUC):** nuova palette ispirata al manuale ufficiale con tema chiaro **Pagina Manuale** su carta avorio calda (predefinito da `alpha-4.1.S`) e tema scuro **Corebook Dark**, commutabili in qualsiasi momento dal toggle nella Navbar e applicati prima del primo render.
- **Kit Icone SVG Custom (`src/components/icons/`):** set vettoriale dedicato e ispirato al Corebook 3.0 per i **18 Tipi**, gli **8 Ranghi**, le **3 Categorie Mossa**, gli **Stati Alterati**, le **5 Categorie Sociali / Gare**, i pallini stile scheda **`StatDots`**, **`D6SuccessIcon`**, **`PokeballIcon`**, **`HpHeartIcon`**, **`WillShieldIcon`**, **`GymBadgeIcon`** e **`ContestRibbonIcon`**.
- **Restyling Ibrido Editoriale & Arena HUD:** estetica da scheda del manuale su Navbar, Scheda Allenatore, Squadra, Box PC, Pokédex, Gare, Pannello Master e dialoghi, abbinata a un'interfaccia HUD videogioco ad alta leggibilità nell'Arena Giocatore/Master — 100% responsive su smartphone.

---

## Funzionalità principali

### 1. Dataset completo Pokérole 3.0 ITA
- **1.239 Pokémon** (incluse Mega, Gigamax e forme regionali) con sprite ufficiali, PS Base, limiti statistiche, Abilità e learnset per Rango.
- **852 Mosse** (Fisiche, Speciali, Supporto, mosse sonore, multi-colpo, a 2 turni/Fuori Tiro e formule speciali) con potenza, precisione, tag e Dadi Opportunità.
- **314 Abilità** (normalizzate IT/EN con ampia copertura meccanica in lotta e fuori lotta), **142+ Oggetti** (Poké Ball, cure, Strumenti Tenuti reattivi, Vitamine, Pietre e strumenti da scambio), **25 Nature ufficiali italiane**, **tabella completa dei 18 Tipi** e tutti gli **8 Ranghi** (*Iniziale → Campione*).

### 2. Arena di Combattimento, Lotte 2v2 / Orde & Trasformazioni
- **Doppia interfaccia selezionabile in qualsiasi momento:**
  - **Giocatore:** layout stile videogioco Pokémon (*Campo*, *Box Dialogo RPG*, menu *LOTTA / BORSA / CATTURA / SQUADRA / AZIONI*) con badge efficacia, selettore multi-colpo, cambi guidati su KO/Pivot e gestione automatica delle richieste dal Master.
  - **Master:** console tattica intuitiva a 4 tab (`Lotta`, `Cambio & Schieramento`, `Azioni, Reazioni & Cattura`, `Controlli Master & Campo`) con etichette pulite Allenatore/PNG/`Selvatico`, selezione 1-clic delle card in campo, 4 toggle rapidi di override, subentro 1-clic per squadre PNG e card *Fine Lotta & Ricompense*.
- **Flusso Lotta Zero Clic & Turni:** Barra Turni unificata (`TurnTracker`) con conteggio azioni `0/5`, Allenatore in turno, *Distortozona*, *Pausa Roleplay*, risoluzione colpo atomica 1-tocco e Finestra di Reazione Live 1-tocco (*Schiva / Contrasta / Mossa di Reazione / Incassa*).
- **Ciclo di vita esplicito (`idle` ↔ `active`) & indicatore Navbar:** pallino rosso pulsante sul tab `Arena` mentre una battaglia è attiva, schermata *Nessuna battaglia in corso* lato Giocatore, avvio rapido 1-clic (1v1, 2v2/Orda, Arena Libera) o automatico inviando selvatici/orde/PNG dal Pannello Master e chiusura pulita a fine lotta.
- **Lotte Multiple 2v2 & Orde (2–5 nemici):** schieramenti multipli, selezione bersagli 1-tocco, risoluzione ad area multi-bersaglio e coda di reazioni parallele in Stanza Live.
- **Meccaniche avanzate:** Trasformazioni in lotta (**Megaevoluzione**, **Dynamax / Gigamax**, **Teracristallizzazione**, **Mosse Z**, **Morfosintonia**), *Sostituto*, *Staffetta*, *Ultimocanto*, *Trasformazione / Sosia*, *Raccattapalle*, Manovre Neutrali, Riparo, Meteo, Campi, Schermi, Trappole d'ingresso, Bacche e Strumenti Tenuti reattivi (*Assorbisfera*, *Bitorzolelmo*, *Erbachiara*, *Mentalerba*, *Palloncino*, *Vulneropolizza*, *Creta Luce*, *Focalnastro*, *Vigorerba*, ecc.).

### 3. Squadra, Box PC, Pokédex & Vita di Campagna
- **Squadra & Box PC sincronizzato:** fino a 6 Pokémon in squadra con smistamento automatico nel **Box PC** oltre il 6° Pokémon, **Level Up 1-clic**, **Evoluzioni** (incluse Pietre ed Evoluzioni da Scambio), **Vitamine**, **Allenamento**, **Pensione Pokémon** e **Uova**.
- **Scheda Allenatore, Zaino, Pokémarket & Crafting:** Attributi Fisici/Sociali, 16 Abilità + Extra, Medaglie, Fiocchi, badge Promozione Rango, Pokédex interattivo (**Visti / Catturati**), prove standard e **Tiro Contrapposto A vs B**, cure/Medicina e **Crafting rapido**.
- **Gare Pokémon (*Contests*):** modalità dedicata completa con fasi di Introduzione ed Esibizione, affinità categoria, *Hype* del pubblico, Intralcio/Jam e assegnazione del Fiocco.

### 4. Pannello Master, Mondo Vivo & Stanze Live
- **Stanze Live su Firebase Firestore:** sincronizzazione in tempo reale tramite codice stanza (es. `PIKA-4821`) di Arena, squadre, Box PC, selvatici, Gare, Diario e log, isolata dal salvataggio offline su `localStorage`, con nome obbligatorio anti-duplicati al Join, ruolo Giocatore/Master bloccato durante la Stanza Live e toggle Master **Blocca "Aggiungi dal Pokédex"**.
- **Strumenti di Campagna:** **Pannello Master a 5 tendine ordinate** con ispezione e modifica rapida di Squadra, Box PC e Scheda dei giocatori, form **Regala Pokémon a Giocatore**, **Richieste Rapide del Master** (*Prompt-to-Action*), **Prove Estese di gruppo Live**, **Diario & Bacheca di Sessione condivisa**, **Orologio di Scena** con **Tick Manuale Nuovo Giorno** (+1/+N giorni) e **Centro Pokémon di Gruppo** 1-clic.
- **Generazione & Guida:** 8 Habitat, Generatore Orde, Roster Allenatori PNG / Capipalestra, Ricompense/Spese di gruppo, scambi Live di oggetti/Pokémon, Tiri Segreti, modale **Regole & Guida** (*Cheat-Sheet Corebook* + *Dove trovo cosa* adattata al ruolo per tutti) e **Backup Campagna** (Export / Import Snapshot JSON della Stanza Live).

---

## Stack Tecnico & Qualità

- **Frontend:** React, TypeScript, Vite (con code-splitting lazy), Tailwind CSS, Lucide React
- **Stato & Persistenza:** Zustand (`localStorage` + Export/Import JSON) + Firebase Firestore (Stanze Live)
- **Qualità & Deploy:** Vitest (**175/175 test verdi**), TypeScript (`0` errori), Oxlint (`0` errori, `0` warning), GitHub Actions → GitHub Pages

### Sviluppo Locale

```bash
# Installa le dipendenze
npm install

# Avvia il server di sviluppo
npm run dev

# Esegui i test automatici
npm test

# Verifica tipi, lint e build di produzione
npx tsc -b && npm run lint && npm run build
```

---

## Gratuità, Non Affiliazione, Privacy & Uso dell'IA

- **Progetto gratuito e non commerciale:** **Pokérole Live** è un progetto 100% gratuito, senza costi nascosti, abbonamenti o finalità commerciali, realizzato per facilitare le sessioni di gioco al tavolo e online.
- **Nessuna affiliazione ufficiale:** questo progetto è un tool amatoriale/comunitario e **non** è affiliato, sponsorizzato, approvato o collegato in alcun modo a **The Pokémon Company**, **Game Freak**, **Nintendo** (o ai rispettivi detentori dei marchi), né agli autori o al team ufficiale di **Pokérole**. Tutti i nomi, i marchi e i riferimenti legati al mondo Pokémon e a Pokérole appartengono ai rispettivi proprietari.
- **Trasparenza sull'uso dell'Intelligenza Artificiale:** lo sviluppo di Pokérole Live è stato realizzato con il supporto dell'Intelligenza Artificiale per l'estrazione e la strutturazione dei dataset dal *Corebook ITA v3.0* (`public/data/*.json`), la progettazione iterativa del motore di regole (`src/engine/`), dell'interfaccia Giocatore/Master (`src/components/`) e della sincronizzazione delle Stanze Live. Ogni funzionalità è stata affiancata da direzione e revisione umana sul manuale, una suite di test automatici (`Vitest`, `TypeScript`, `Oxlint`) e verifiche pratiche di gioco.
- **Privacy e dati:** l'app non richiede registrazione e non utilizza cookie pubblicitari né sistemi di profilazione. I dati locali restano nel browser dell'utente (`localStorage`); solo scegliendo di creare o entrare in una **Stanza Live** i dati della sessione di gioco vengono sincronizzati su Google Firebase Firestore. Gli sprite dei Pokémon sono caricati da risorse esterne (PokéAPI / GitHub) senza inviare dati personali dell'utente. Maggiori dettagli sono disponibili nella modale **Privacy & Info** direttamente dentro l'app.

---

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
