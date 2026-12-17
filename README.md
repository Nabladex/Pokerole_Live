# Pokérole Live (`Pokerole-Live-`)

Web app statica per gestire e automatizzare sessioni del gioco di ruolo **Pokérole 3.0** (basata sul *Corebook ITA v3.0*), riducendo al minimo calcoli e burocrazia sia in modalità locale/offline che in multiplayer in tempo reale.

- **App Live:** [https://jeffryhdbg-coder.github.io/Pokerole-Live-/](https://nabladex.github.io/Pokerole_Live/)
- **Repository GitHub:** https://github.com/jeffryhdbg-coder/Pokerole-Live-

---

## Funzionalità principali

### 1. Dataset ufficiale Pokérole 3.0
- **1.239 Pokémon** (incluse Mega, Gigamax e forme regionali) con PS Base, limiti statistiche, Abilità e learnset per Rango.
- **852 Mosse** (Fisiche, Speciali, Supporto, incluse 33 mosse sonore con flag `isSound` e costi in Volontà) con potenza, precisione, tag e Dadi Opportunità.
- **314 Abilità** (con normalizzazione completa degli slug italiani e inglesi), **25 Nature ufficiali italiane**, **tabella completa dei 18 Tipi** e tutti gli **8 Ranghi** (*Iniziale → Campione*).

### 2. Squadra, Box/PC & Progressione
- Gestione della squadra (fino a 6 Pokémon) con sprite ufficiali e riserve nel **Box / PC**.
- Doppia interfaccia selezionabile in qualsiasi momento:
  - **Giocatore:** scheda riepilogativa pulita (*Statistiche* e *Mosse*) con modalità *Modifica / Level Up* dedicata.
  - **Master:** vista tattica completa sempre accessibile.
- **Level Up di Rango in 1 clic**, **Evoluzione** interattiva, **Superare i Limiti**, **Riallenamento**, **Sessione di Allenamento**, **Riposo / Accampamento** e **Pensione Pokémon**.

### 3. Scheda Allenatore, Zaino, Pokémarket & Prove
- Scheda Allenatore completa: Attributi Fisici e Sociali, 16 Abilità ufficiali + Extra, PS/PV/stati con riposo, Medaglie, Traguardi e prove/tiri fuori combattimento (inclusa modalità **Tiro Contrapposto A vs B** con calcolo automatico di successi netti e vincitore).
- **Zaino & Pokémarket:** catalogo oggetti (`items.json`), acquisto, vendita al 50%, **Spesa Libera / Servizio** con preset rapidi, cure/stati/revitalizzanti (incluse cure dei danni letali) e **Strumenti Tenuti** attivi in lotta (*Assorbisfera*, *Bitorzolelmo*, *Baccacedro*, ecc.).

### 4. Arena di Combattimento, Trasformazioni & Cattura
- **Arena Giocatore** a 3 fasce ispirata ai videogiochi Pokémon (*Campo*, *Box di Dialogo RPG*, menu *LOTTA / CATTURA / SQUADRA / AZIONI*) e **Arena Master** completa.
- Calcolo automatico di **Precisione**, **Schivata / Contrasto**, **Danno** (STAB, Efficacia Tipo, Critici, regola dei 0 successi), **Iniziativa**, **Dadi Opportunità**, **Penalità da Dolore** con spesa PV e **Manovre Neutrali**.
- **Trasformazioni in lotta:** Megaevoluzione, Dynamax / Gigamax, Teracristallizzazione, Mosse Z e Morfosintonia.
- Gestione di stati alterati, modificatori non cumulabili, meteo completo, campi, barriere, trappole d'ingresso, lotte multiple/Orde e **attivazione guidata 1-clic del Master** per abilità d'ingresso, meteo e campo.
- **Cattura** collegata allo Zaino, al tiro di Lancio e allo **Stato Scena / Ambiente** (con collegamento automatico a *Scuro Ball* e *Sub Ball*).

### 5. Pannello Master, Tempo di Scena & Stanze Live
- Generatore di Pokémon selvatici (con 8 Habitat e Orde) e gestione **Allenatori PNG / Capipalestra**.
- **Ricompense & Spese di Gruppo** in 1 clic (`₽`, `+PA`, `N×` oggetti) e **trasferimenti rapidi** di `₽` e oggetti tra partecipanti.
- **Stato Scena & Tempo Condiviso** (Giorno, Giorno/Notte, Ambiente) con promemoria per abilità narrative/giornaliere e **Riposo / Centro Pokémon di Gruppo** in 1 clic.
- **Toolkit Rapido Master:** Cheat-Sheet del Corebook in 1 clic, micro-generatori al volo (*Nome PNG*, *Imprevisto di Viaggio*, *Bottino per Rango*), **Tracker Iniziativa** multi-combattente e **Tiri Segreti**.
- **Stanze Live** su **Firebase Firestore** con codice stanza (es. `PIKA-4821`) per sincronizzare in tempo reale Arena, squadre, selvatici, scena e log tra Master e giocatori, oltre a salvataggio automatico su `localStorage` ed **Esporta / Importa JSON**.

---

## Stack Tecnico

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide React
- **Stato & Persistenza:** Zustand (`localStorage`) + Firebase Firestore (Stanze Live)
- **Testing & Deploy:** Vitest, Oxlint, GitHub Actions → GitHub Pages

---

## Sviluppo Locale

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

### Crediti e attribuzioni
- **Sistema di gioco:** *Pokérole* appartiene ai rispettivi creatori/detentori. Questo progetto è un tool fan-made, amatoriale e non commerciale, non affiliato né approvato dagli autori ufficiali.
- **Sprite e dati Pokémon:** gli sprite e le relative risorse grafiche recuperate tramite PokéAPI (`PokeAPI/sprites`) appartengono ai rispettivi autori e detentori dei diritti; l'uso avviene a scopo illustrativo/amatoriale all'interno del tool.
- **Licenza:** il codice originale del repository è rilasciato sotto licenza GPL-3.0 (salvo diversa indicazione su asset o librerie di terze parti).

## Disclaimer
**Pokerole-Live-** è un progetto amatoriale, gratuito e senza scopo di lucro creato da fan per uso personale.  
La licenza GNU GPLv3 copre esclusivamente il codice sorgente originale di questa applicazione. Pokémon e i relativi nomi/marchi sono proprietà di Nintendo, Creatures Inc. e Game Freak; Pokérole è un progetto fan-made indipendente. Questo sito non è affiliato, approvato né sponsorizzato da nessuno di questi soggetti.
