import type {
  MasterActionRequest,
  MasterActionRequestInput,
  PendingReactionChoice,
  PendingReactionPrompt,
} from '../../types';
import {
  MAX_DICE_POOL_RESULT,
  clampNonNegativeInt,
} from './numericGuards';
import {
  MASTER_REQUEST_KIND_LABEL,
  PENDING_REACTION_CHOICE_LABEL,
} from './shared';

export function createMasterActionRequest(
  input: MasterActionRequestInput,
  now: number = Date.now(),
): MasterActionRequest {
  return {
    ...input,
    id: `mreq_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
    completedBy: [],
  } as MasterActionRequest;
}

export function isMasterRequestTargeting(
  request: MasterActionRequest | null | undefined,
  playerId: string,
): boolean {
  if (!request) return false;
  return (
    request.targetPlayerIds === 'all' ||
    request.targetPlayerIds.includes(playerId)
  );
}

/** True se la richiesta è aperta per il giocatore (bersaglio e non ancora completata). */
export function isMasterRequestPendingFor(
  request: MasterActionRequest | null | undefined,
  playerId: string,
): boolean {
  return (
    !!request &&
    isMasterRequestTargeting(request, playerId) &&
    !request.completedBy.includes(playerId)
  );
}

export function completeMasterActionRequest(
  request: MasterActionRequest,
  playerId: string,
): MasterActionRequest {
  if (request.completedBy.includes(playerId)) return request;
  return { ...request, completedBy: [...request.completedBy, playerId] };
}

export function formatMasterRequestLog(request: MasterActionRequest): string {
  const subject = request.subject === 'trainer' ? 'Allenatore' : 'Pokémon';
  const targets =
    request.targetPlayerIds === 'all'
      ? 'tutti'
      : `${request.targetPlayerIds.length} giocatore/i`;
  const reason = request.reason.trim();
  return `📣 Richiesta del Master — ${MASTER_REQUEST_KIND_LABEL[request.kind]} (${subject}, ${targets})${reason ? `: ${reason}` : ''}`;
}

export function formatMasterRequestCompletionLog(
  request: MasterActionRequest,
  playerName: string,
  outcome?: string,
): string {
  const detail = outcome?.trim();
  return `✅ ${playerName} ha completato "${MASTER_REQUEST_KIND_LABEL[request.kind]}"${detail ? `: ${detail}` : ''}`;
}

export function formatMasterRequestClosedLog(request: MasterActionRequest): string {
  return `🚫 Il Master ha chiuso la richiesta "${MASTER_REQUEST_KIND_LABEL[request.kind]}"`;
}

export interface CreatePendingReactionPromptInput {
  attackerRefId: string;
  attackerName: string;
  defenderRefId: string;
  defenderOwnerId?: string;
  defenderName: string;
  moveId: string;
  moveName: string;
  accuracySuccesses: number;
  isNeverMiss?: boolean;
}

export function createPendingReactionPrompt(
  input: CreatePendingReactionPromptInput,
  now: number = Date.now(),
): PendingReactionPrompt {
  return {
    id: `react_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    attackerRefId: input.attackerRefId,
    attackerName: input.attackerName,
    defenderRefId: input.defenderRefId,
    ...(input.defenderOwnerId ? { defenderOwnerId: input.defenderOwnerId } : {}),
    defenderName: input.defenderName,
    moveId: input.moveId,
    moveName: input.moveName,
    accuracySuccesses: clampNonNegativeInt(
      input.accuracySuccesses,
      MAX_DICE_POOL_RESULT,
      0,
    ),
    isNeverMiss: Boolean(input.isNeverMiss),
    status: 'pending',
    createdAt: now,
  };
}

export function resolvePendingReactionPrompt(
  prompt: PendingReactionPrompt,
  resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  },
): PendingReactionPrompt {
  if (prompt.status !== 'pending') return prompt;
  const nextStatus = resolution.status ?? 'resolved';
  const trimmedSummary = resolution.summary?.trim();
  return {
    ...prompt,
    status: nextStatus,
    ...(resolution.choice !== undefined ? { resolvedChoice: resolution.choice } : {}),
    ...(trimmedSummary ? { resolvedSummary: trimmedSummary } : {}),
  };
}

export function formatPendingReactionPromptLog(
  prompt: PendingReactionPrompt,
): string {
  const accuracyText = prompt.isNeverMiss
    ? 'colpo sicuro'
    : `${prompt.accuracySuccesses} successi`;
  return `⚡ Finestra Reazione: ${prompt.defenderName} può reagire a ${prompt.moveName} di ${prompt.attackerName} (${accuracyText})`;
}

export function formatPendingReactionResolutionLog(
  prompt: PendingReactionPrompt,
): string {
  const summary = prompt.resolvedSummary?.trim();
  if (prompt.status === 'dismissed') {
    return `🚫 Finestra reazione chiusa per ${prompt.defenderName} (${prompt.moveName})${summary ? `: ${summary}` : ''}`;
  }
  const choiceLabel = prompt.resolvedChoice
    ? PENDING_REACTION_CHOICE_LABEL[prompt.resolvedChoice]
    : 'Reazione';
  return `🛡️ ${prompt.defenderName} → ${choiceLabel} su ${prompt.moveName}${summary ? `: ${summary}` : ''}`;
}

export function formatTurnTrackerLog(params: {
  event: 'roll' | 'advance' | 'next_round' | 'freeplay' | 'delay' | 'jump';
  actorName?: string;
  round?: number;
  paused?: boolean;
}): string {
  switch (params.event) {
    case 'roll':
      return `🎲 Iniziativa Round ${params.round ?? 1} tirata${params.actorName ? ` — inizia ${params.actorName}` : ''}`;
    case 'advance':
      return params.actorName
        ? `▶️ Turno attivo: ${params.actorName}`
        : `🏁 Fine Round ${params.round ?? 1}`;
    case 'next_round':
      return `🔄 Inizio Round ${params.round ?? 1}${params.actorName ? ` — tocca a ${params.actorName}` : ''}`;
    case 'freeplay':
      return params.paused
        ? '⏸️ Gioco libero (Tracker in pausa)'
        : '▶️ Tracker turni ripreso';
    case 'delay':
      return `⏳ ${params.actorName ?? 'Combattente'} ritarda il turno`;
    case 'jump':
      return `⏭️ Turno assegnato a ${params.actorName ?? 'Combattente'}`;
  }
}

// ---------------------------------------------------------------------------
// Blocco 2.2-B: Sync cross-collezione, Risoluzione Colpo 1-tocco, Abilità
// d'ingresso, Subentro PNG e Chiusura Lotta & Ricompense.
// ---------------------------------------------------------------------------
