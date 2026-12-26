import type { TranslationKey } from './it';

export const enMessages: Record<TranslationKey, string> = {
  // Language
  'lang.switchLabel': 'Switch language between Italian and English',
  'lang.switchToEn': 'Active language: Italian (click to switch to English)',
  'lang.switchToIt': 'Active language: English (click to switch to Italian)',
  'lang.italian': 'Italian',
  'lang.english': 'English',

  // Common
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.confirm': 'Confirm',
  'common.reset': 'Reset',
  'common.loading': 'Loading…',
  'common.search': 'Search',
  'common.none': 'None',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.back': 'Back',
  'common.next': 'Next',

  // Badges
  'badges.rankLabel': 'Rank {rank}',

  // Campaign Journal
  'journal.title': 'Campaign Journal & Board',
  'journal.subtitleLive': 'Live Room {roomCode} • Read-only',
  'journal.subtitleLocal': 'Local Session • Read-only',
  'journal.closeAriaLabel': 'Close campaign journal',
  'journal.emptyTitle': 'The journal is still empty',
  'journal.emptyDescription':
    'When the Game Master pins the current location, adds objectives, or publishes recaps and notes from the Master Panel, you will find them here in real time.',
  'journal.pinnedAriaLabel': 'Board and current location',
  'journal.pinnedTitle': 'Board / Current Location',
  'journal.objectivesAriaLabel': 'Campaign objectives',
  'journal.objectivesTitle': 'Objectives',
  'journal.objectivesActiveOne': '{count} active',
  'journal.objectivesActiveMany': '{count} active',
  'journal.objectivesCompletedOne': '{count} completed',
  'journal.objectivesCompletedMany': '{count} completed',
  'journal.entriesAriaLabel': 'Journal entries',
  'journal.entriesTitle': 'Journal Entries ({count})',
  'journal.category.note': 'Note',
  'journal.category.recap': 'Recap',
  'journal.category.npc': 'NPC',
  'journal.category.location': 'Location',
  'journal.category.quest': 'Quest',
  'journal.footerHint':
    'The Game Master updates the board, objectives, and entries from the Master Panel.',

  // Welcome Role Screen
  'welcome.editionBadge': 'Corebook 3.0 • Companion Edition',
  'welcome.title': 'Welcome to Pokérole 3.0 Companion',
  'welcome.subtitle':
    'Enter your name and choose how you want to play. You can switch roles from the top bar whenever you are not in a Live Room.',
  'welcome.nameLabel': 'What is your name? (Trainer or Game Master)',
  'welcome.namePlaceholder': 'e.g. Marco, Julia, Prof. Oak...',
  'welcome.nameInvalidHint':
    "Enter a personal name (min. 2 characters, avoid 'Alex' or 'Allenatore') to prevent duplicates in Live Rooms.",
  'welcome.nameReadyHint':
    'Great, {name}! Now choose your role below.',
  'welcome.rolePlayer': 'Player',
  'welcome.roleMaster': 'Master',
  'welcome.playerCardTitle': "I'm a Player",
  'welcome.playerCardDesc':
    'Streamlined Pokémon video-game style interface: summary sheets and a 4-action battle menu.',
  'welcome.startFirstPokemon': 'Start: add your first Pokémon',
  'welcome.startAsPlayer': 'Start as Player',
  'welcome.joinLiveRoom': 'Join Live Room',
  'welcome.masterCardTitle': "I'm the Master",
  'welcome.masterCardDesc':
    'Full tactical interface with the Master Panel, encounter generator, and all controls visible.',
  'welcome.startAsMaster': 'Start as Master',
  'welcome.createLiveRoom': 'Create Live Room',

  // Privacy Dialog
  'privacy.title': 'Privacy & Transparency',
  'privacy.closeAria': 'Close privacy notice',
  'privacy.localTitle': 'Local Mode',
  'privacy.localBodyBefore':
    'All team, Trainer, Pokédex, and Journal data stays exclusively in your browser’s',
  'privacy.localBodyAfter':
    '. No account is required, and there are no ads or tracking cookies.',
  'privacy.liveTitle': 'Live Rooms (Firebase Firestore)',
  'privacy.liveBody':
    'When joining or creating a Live Room, only the room’s game data (Trainer names, teams, Arena, Journal, Contests, and Snapshots) is synced to Google Firebase Firestore under the chosen room code. Avoid entering sensitive personal information in notes or the Journal.',
  'privacy.controlTitle': 'Data Control',
  'privacy.controlBodyBefore':
    'You can export a full JSON backup at any time or clear all data saved on this device via the',
  'privacy.controlMenuPath': 'Data → Reset Session',
  'privacy.controlBodyAfter': 'menu in the top bar.',
  'privacy.fanMadeTitle': 'Fan-Made Notice',
  'privacy.fanMadeBody':
    'Pokérole Live is a free fan-made project and is not affiliated with Nintendo, Creatures, GAME FREAK, The Pokémon Company, or the official Pokérole authors.',

  // Navbar
  'nav.brandSubtitle': 'RPG Companion • beta-1.0.S',
  'nav.tab.team': 'Team & Sheets',
  'nav.tab.arena': 'Arena',
  'nav.tab.map': 'Map',
  'nav.tab.contest': 'Contests',
  'nav.tab.master': 'Master Panel',
  'nav.primaryNavAria': 'Primary',
  'nav.primaryTabsAria': 'Main sections',
  'nav.contestActiveDot': 'Pokémon Contest in progress',
  'nav.battleActiveDot': 'Battle in progress',
  'nav.manageLiveRoomTitle': 'Manage Live Room',
  'nav.liveRoomPrefix': 'Live Room:',
  'nav.liveRoom': 'Live Room',
  'nav.liveShort': 'Live',
  'nav.copyRoomCodeAria': 'Copy room code',
  'nav.roleLockedTitle': 'Role is locked while you are in a Live Room',
  'nav.roleLockedAria': 'Locked role: {role} (Live)',
  'nav.roleMasterLive': 'Master (Live)',
  'nav.rolePlayerLive': 'Player (Live)',
  'nav.roleGroupAria': 'Role',
  'nav.sceneClockTitle':
    'Day {day} • {timeOfDay} • Environment: {environment} (Scene {sceneCount})',
  'nav.dayShort': 'D{day}',
  'nav.timeOfDay.day': 'Day',
  'nav.timeOfDay.night': 'Night',
  'nav.environment.open': 'Open',
  'nav.environment.cave': 'Cave',
  'nav.environment.water': 'Water',
  'nav.defenseModeLockTitle':
    'Only the Master can change the Defense rule in a Live Room',
  'nav.defenseLabel': 'Defenses:',
  'nav.defenseVideogame': 'Video Game (Vit / Ins)',
  'nav.defenseTabletop': 'Tabletop (Vit / Vit)',
  'nav.journalTitle': 'Open Campaign Journal & Board',
  'nav.journal': 'Journal',
  'nav.bagAndShop': 'Bag & Shop',
  'nav.checks': 'Checks',
  'nav.helpTitle': 'Open Pokérole 3.0 Cheat-Sheet & Quick Guide',
  'nav.rulesAndGuide': 'Rules & Guide',
  'nav.guideShort': 'Guide',
  'nav.data': 'Data',
  'nav.dataMenuAria': 'Local data management',
  'nav.exportJson': 'Export JSON',
  'nav.importJson': 'Import JSON',
  'nav.liveImportBlocked':
    'Disabled in Live Room: leave the room to import a local backup or use Restore Snapshot in the Master Panel.',
  'nav.resetting': 'Resetting...',
  'nav.confirmReset': 'Confirm reset?',
  'nav.resetSession': 'Reset Session',
  'nav.importFileAria': 'Select JSON file to import',
  'nav.abilityReminderHeader': 'Scene / Day {day} Reminder:',
  'nav.closeAbilityReminderAria': 'Dismiss ability reminder',
  'nav.abilityReminder.pickup':
    'May have found an item at the end of the scene (at the Master’s discretion).',
  'nav.abilityReminder.ballFetch':
    'Can retrieve a failed Poké Ball thrown during the scene.',
  'nav.abilityReminder.honeyGather':
    'Gathers 1 jar of quality Honey today (can also be sold for ₽200).',
  'nav.abilityReminder.regenerator':
    'Automatically heals up to 4 HP or 2 Lethal Damage out of combat today.',
  'nav.abilityReminder.powerOfAlchemy':
    'Daily ability copy recharged (once every 24 hours).',
  'nav.toast.codeCopied': 'Room code {roomCode} copied to clipboard.',
  'nav.toast.copyFailed': 'Unable to copy the room code automatically.',
  'nav.toast.sessionReset':
    'Local session cleared. Live Rooms were not affected.',
  'nav.toast.resetError': 'Error while resetting the local session.',
  'nav.toast.backupExported': 'JSON backup exported successfully.',
  'nav.toast.importSuccess': 'Imported {count} Pokémon and Trainer sheet.',
  'nav.toast.fileReadError': 'Unable to read the selected file.',

  // Error Boundary Fallback
  'errorBoundary.title': 'An unexpected error occurred',
  'errorBoundary.description':
    'The current screen encountered a rendering problem. Your saved data has not been modified.',
  'errorBoundary.repeatedCrash':
    'The error occurred again even after restoring the safe view. Export a JSON backup of your data before resetting local defaults.',
  'errorBoundary.unexpectedRuntime': 'Unexpected runtime error.',
  'errorBoundary.backupSuccess': 'JSON backup exported successfully.',
  'errorBoundary.backupError':
    'Unable to export the JSON backup automatically from the browser.',
  'errorBoundary.reload': 'Reload',
  'errorBoundary.safeRecover': 'Restore safe view',
  'errorBoundary.exportBackup': 'Export JSON backup',
  'errorBoundary.resetDefaults': 'Reset local defaults',

  // App Shell
  'shell.skipToMain': 'Skip to main content',
  'shell.loadingView': 'Loading view...',
  'shell.loadingDatabase': 'Loading official Pokérole 3.0 data...',
  'shell.databaseErrorTitle': 'Error loading the Pokérole database',
  'shell.retry': 'Retry',
  'shell.storageWarning.quota':
    'Browser storage is full: changes remain active in memory but cannot be saved automatically. Export a JSON backup so you do not lose progress.',
  'shell.storageWarning.security':
    'Automatic saving is blocked by the browser (private mode or localStorage permissions): changes remain active in memory only. Export a JSON backup to protect your progress.',
  'shell.storageWarning.unavailable':
    'Automatic saving is blocked by the browser (private mode or localStorage permissions): changes remain active in memory only. Export a JSON backup to protect your progress.',
  'shell.storageWarning.unknown':
    'Unable to save automatically in the browser: changes remain active in memory. Export a JSON backup to protect your progress.',
  'shell.closeStorageWarningAria': 'Dismiss storage warning',
  'shell.closeHostMismatchAria': 'Dismiss Master session warning',
  'shell.masterRequestBanner': 'Master Request: {summary}',
  'shell.reopen': 'Reopen',
  'shell.request.subjectTrainer': 'Trainer',
  'shell.request.subjectPokemon': 'Pokémon',
  'shell.request.skillCheck': 'Skill check ({subject})',
  'shell.request.skillCheckOpposed': 'Skill check ({subject}) • Opposed',
  'shell.request.dodge': 'Dodge ({subject})',
  'shell.request.clash': 'Clash ({subject})',
  'shell.request.reaction': 'Reaction ({subject})',
  'shell.request.arenaAction': 'Arena action ({subject})',
  'shell.request.item': 'Use Item ({subject})',
  'shell.request.heal': 'Heal ({subject})',
  'shell.request.rest': 'Rest ({subject})',
  'shell.request.deploy': 'Deploy Pokémon ({subject})',
  'shell.request.switch': 'Switch Pokémon ({subject})',
  'shell.extendedCheck.sectionAria': 'Group Extended Check',
  'shell.extendedCheck.statusActive': 'Active',
  'shell.extendedCheck.statusSucceeded': 'Succeeded',
  'shell.extendedCheck.statusFailed': 'Failed',
  'shell.extendedCheck.round': 'Round {current}',
  'shell.extendedCheck.roundOf': 'Round {current} / {max}',
  'shell.extendedCheck.suggested': 'Suggested: {suggestion}',
  'shell.extendedCheck.contribute': 'Contribute to Check',
  'shell.extendedCheck.addRound': '+1 Round',
  'shell.extendedCheck.removeBar': 'Remove bar',
  'shell.extendedCheck.removeBarTitle': 'Remove Extended Check bar',
  'shell.extendedCheck.groupProgress': 'Group progress',
  'shell.extendedCheck.successesProgress':
    '{current} / {target} successes ({pct}%)',
  'shell.extendedCheck.progressAria':
    'Extended check progress: {current} of {target} successes',
  'shell.extendedCheck.successesWord': 'successes',
  'shell.extendedCheck.showAllContributions':
    'Show all contributions ({count})',
  'shell.hydration.title': 'Waiting for Live Room sync',
  'shell.hydration.onlineDesc':
    'Reconnecting to room {roomCode}. Your data saved on Firestore will load shortly.',
  'shell.hydration.offlineDesc':
    'You are offline while reconnecting to room {roomCode}. Editing is temporarily locked to protect your progress saved on Firestore.',
  'shell.hydration.hint':
    'Wait for your connection to return or leave the room to safely return to your local offline save.',
  'shell.hydration.leaveAndReturnLocal':
    'Leave room and return to local mode',
  'shell.footer.appName': 'Pokérole 3.0 RPG Companion',
  'shell.footer.autoSave': 'Auto-saved to localStorage',
  'shell.footer.liveRoomStatus': 'Live Room {roomCode} ({status})',
  'shell.footer.connected': 'Connected',
  'shell.footer.reconnecting': 'Reconnecting...',
  'shell.footer.corebookFormulas': 'Corebook v3 compliant formulas',
  'shell.footer.privacyInfo': 'Privacy & Info',

  // Live Room Dialog
  'liveRoom.title': 'Multiplayer Live Room',
  'liveRoom.subtitleReconnecting': 'Reconnecting...',
  'liveRoom.subtitleSyncActive': 'Live sync active',
  'liveRoom.subtitleLocalMode': 'Local mode',
  'liveRoom.closeAria': 'Close Live Room modal',
  'liveRoom.hostAuthMismatchWarning':
    'Master session differs from the original room host (likely a browser/device switch or cleared storage): you may not be able to perform Master-only updates. To preserve the campaign, export a JSON Snapshot from Master Panel → Tools → Campaign Backup, then create a new Live Room and import the snapshot.',
  'liveRoom.connectedLive': 'Connected Live',
  'liveRoom.reconnectingOffline': 'Reconnecting / Offline',
  'liveRoom.participantOne': '{count} participant',
  'liveRoom.participantMany': '{count} participants',
  'liveRoom.roomCodeLabel': 'Room Code',
  'liveRoom.copied': 'Copied',
  'liveRoom.copyError': 'Error',
  'liveRoom.copy': 'Copy',
  'liveRoom.srCodeCopied': 'Room code {roomCode} copied',
  'liveRoom.srCopyFailed': 'Copy failed',
  'liveRoom.shareHint':
    'Share this code with your friends to sync the Arena, teams, dice rolls, and captures in real time.',
  'liveRoom.participantsHeading': 'Participants in Room ({count})',
  'liveRoom.youBadge': 'You',
  'liveRoom.releaseSeatTitle':
    'Allow this player to rejoin from another device or browser',
  'liveRoom.releaseSeat': 'Release seat',
  'liveRoom.seatOpen': 'Seat open',
  'liveRoom.pokemonCount': '{count} Pokémon',
  'liveRoom.leaveHint':
    'Leaving returns you to local mode without losing your team.',
  'liveRoom.leaving': 'Leaving...',
  'liveRoom.leaveRoom': 'Leave Room',
  'liveRoom.reclaimTitle': 'Profile available to reclaim',
  'liveRoom.reclaimDescBefore': 'The profile',
  'liveRoom.reclaimDescAfter':
    '({count} Pokémon) was released by the Master or already belongs to this session. Do you want to reclaim this profile?',
  'liveRoom.reclaimConfirm': 'Yes, reclaim my profile',
  'liveRoom.reclaimCancel': 'No, change name',
  'liveRoom.createTitle': '1. Create Room (Master)',
  'liveRoom.createDescBefore': 'Generate a unique room code (e.g.',
  'liveRoom.createDescAfter': ') and share it with your group.',
  'liveRoom.masterNameLabel': 'Master / Trainer Name',
  'liveRoom.masterNamePlaceholder': 'e.g. Prof. Oak, Marco...',
  'liveRoom.nameInvalidHint':
    "Enter your real name (min. 2 characters, avoid 'Alex' or 'Allenatore').",
  'liveRoom.joinTitle': '2. Join Room (Player)',
  'liveRoom.joinDesc':
    'Enter the code provided by the Master to connect your team in real time.',
  'liveRoom.joinCodePlaceholder': 'e.g. PIKA-7K9M-2X4Q-8N3V',
  'liveRoom.joinNameLabel': 'Your Trainer Name',
  'liveRoom.joinNamePlaceholder': 'e.g. Marco, Julia...',
  'liveRoom.joinSubmit': 'Join Room',

  // Help Reference Dialog
  'help.title': 'Rules & Quick Guide',
  'help.subtitle':
    'Pokérole 3.0 cheat-sheet and shortcuts to every section',
  'help.closeAria': 'Close Rules and Guide',
  'help.tabsAria': 'Guide sections',
  'help.tab.cheatsheet': 'Corebook Cheat-Sheet',
  'help.tab.guide': 'Where to Find Things',
  'help.searchLabel': 'Filter rules or features',
  'help.searchPlaceholder.cheatsheet': 'Search rule, status, Ball...',
  'help.searchPlaceholder.guide': 'Search feature or panel...',
  'help.cheatTabsAria': 'Cheat-Sheet tabs',
  'help.emptyRules': 'No rules found for “{query}”.',
  'help.emptyGuide': 'No entries found for “{query}”.',
  'help.loading': 'Loading guide...',
  'help.guideRolePrompt': 'View walkthrough for:',
  'help.guideRoleAria': 'Guide role',
  'help.guideRole.master': 'Master Guide',
  'help.guideRole.player': 'Player Guide',
  'help.go': 'Go',
};
