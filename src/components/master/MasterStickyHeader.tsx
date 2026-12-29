import { memo, useEffect, useRef, useState } from 'react';
import { formatLocalizedNumber, useI18n } from '../../i18n';
import { buildRoomInviteUrl } from '../../services/roomHelpers/shared';
import { RankIcon } from '../icons';
import { StatusMessage } from '../ui/StatusMessage';
import { AlertCircle, BookOpen, Check, CheckCircle2, Compass, Copy, Eye, EyeOff, Radio, Users, X } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type MasterStickyHeaderProps = Pick<
  MasterTabCtx,
  | 'collapseAllAccordions'
  | 'expandAllAccordions'
  | 'getLiveError'
  | 'isActionBusy'
  | 'isLive'
  | 'masterToast'
  | 'openHelpDialog'
  | 'roomCode'
  | 'roomHideEnemyDetails'
  | 'runBusyAction'
  | 'setMasterToast'
  | 'setRoomDialogOpen'
  | 'setRoomHideEnemyDetails'
  | 'showMasterToast'
> & {
  roomParticipantsCount?: number;
  roomParticipants?: MasterTabCtx['roomParticipants'];
};

export const MasterStickyHeader = memo(function MasterStickyHeader({
  collapseAllAccordions,
  expandAllAccordions,
  getLiveError,
  isActionBusy,
  isLive,
  masterToast,
  openHelpDialog,
  roomCode,
  roomHideEnemyDetails,
  roomParticipants,
  roomParticipantsCount,
  runBusyAction,
  setMasterToast,
  setRoomDialogOpen,
  setRoomHideEnemyDetails,
  showMasterToast,
}: MasterStickyHeaderProps) {
  const { lang, t } = useI18n();
  const participantCount = roomParticipantsCount ?? roomParticipants?.length ?? 0;
  const [copiedInvite, setCopiedInvite] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyInviteUrl = async () => {
    if (!roomCode) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    const inviteUrl = buildRoomInviteUrl(roomCode);
    let copied = false;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      copied = true;
    } catch {
      const previousFocus = document.activeElement as HTMLElement | null;
      const field = document.createElement('textarea');
      field.value = inviteUrl;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
      document.body.append(field);
      field.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        field.remove();
        previousFocus?.focus({ preventScroll: true });
      }
    }
    if (copied) {
      setCopiedInvite(true);
      showMasterToast(
        lang === 'en'
          ? `Invite link copied (${roomCode}).`
          : `Link invito copiato (${roomCode}).`,
        'ok',
      );
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedInvite(false);
        copyTimerRef.current = null;
      }, 2000);
    } else {
      showMasterToast(t('nav.toast.copyFailed'), 'error');
    }
  };
  return (
    <>
      {/* A. Barra in Cima al Pannello Master (Stitch REGIA NARRATORE) */}
      <div className="relative z-20 overflow-hidden rounded-2xl border-2 border-[#232323] bg-[#3C3C3B] text-white shadow-md">
        <div
          aria-hidden="true"
          className="h-[3px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #B82525 0%, #D99B26 52%, #38B6C9 100%)',
          }}
        />
        <div className="space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-[#B82525] text-white shadow-sm"
                aria-hidden="true"
              >
                <RankIcon rank="champion" size={24} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#B82525] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {t('master.header.badge')}
                  </span>
                  <h1 className="font-display truncate text-lg font-extrabold tracking-tight text-white sm:text-xl">
                    {t('nav.tab.master')}
                  </h1>
                </div>
                <p className="text-xs text-[#D3D3CE]">
                  {t('master.header.subtitle')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openHelpDialog('cheatsheet')}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-[#2C2C2B] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#4C4C4B]"
              >
                <BookOpen
                  className="h-3.5 w-3.5 text-[#38B6C9]"
                  aria-hidden="true"
                />
                <span>{t('master.header.cheatsheet')}</span>
              </button>
              <button
                type="button"
                onClick={() => openHelpDialog('guide')}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-[#2C2C2B] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#4C4C4B]"
              >
                <Compass
                  className="h-3.5 w-3.5 text-[#E8B13E]"
                  aria-hidden="true"
                />
                <span>{t('master.header.guide')}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {isLive && roomCode ? (
                <div className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] text-xs font-semibold text-[var(--pr-text)]">
                  <button
                    type="button"
                    onClick={() => setRoomDialogOpen(true)}
                    title={t('nav.manageLiveRoomTitle')}
                    className="pr-target-min inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 transition-colors hover:bg-[var(--pr-surface-hover)]"
                  >
                    <Radio
                      className="h-3.5 w-3.5 pr-pulse-once text-[var(--pr-accent-emerald)]"
                      aria-hidden="true"
                    />
                    <span>{t('master.header.livePrefix')}</span>
                    <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                      {roomCode}
                    </span>
                    <span className="text-[var(--pr-text-subtle)]" aria-hidden="true">•</span>
                    <Users
                      className="h-3 w-3 text-[var(--pr-text-muted)]"
                      aria-hidden="true"
                    />
                    <span className="font-mono-num font-bold text-[var(--pr-text)]">
                      {formatLocalizedNumber(participantCount, undefined, lang)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyInviteUrl();
                    }}
                    aria-label={lang === 'en' ? 'Copy invite link' : 'Copia link invito'}
                    title={lang === 'en' ? 'Copy invite link' : 'Copia link invito'}
                    className="pr-target-min inline-flex min-h-8 min-w-8 items-center justify-center border-l border-[var(--pr-accent-gold)]/35 px-2 py-1 text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                  >
                    {copiedInvite ? (
                      <Check
                        className="h-3.5 w-3.5 text-[var(--pr-accent-emerald)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setRoomDialogOpen(true)}
                  className="pr-btn-primary min-h-8 px-3 py-1 text-xs"
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('welcome.createLiveRoom')}</span>
                </button>
              )}

              {isLive && (
                <button
                  type="button"
                  disabled={isActionBusy('toggle-hide-enemy')}
                  aria-pressed={roomHideEnemyDetails}
                  onClick={() => {
                    void runBusyAction('toggle-hide-enemy', async () => {
                      const ok = await setRoomHideEnemyDetails(
                        !roomHideEnemyDetails,
                      );
                      if (!ok) {
                        showMasterToast(
                          getLiveError(t('master.header.hideEnemyError')),
                          'error',
                        );
                      }
                    });
                  }}
                  className={`pr-target-min inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    roomHideEnemyDetails
                      ? 'border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  {roomHideEnemyDetails ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {roomHideEnemyDetails
                      ? t('master.header.enemyHidden')
                      : t('master.header.hideEnemy')}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAllAccordions}
                className="inline-flex min-h-8 items-center rounded-lg border border-white/25 bg-[#2C2C2B] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#4C4C4B]"
              >
                {t('master.header.expandAll')}
              </button>
              <button
                type="button"
                onClick={collapseAllAccordions}
                className="inline-flex min-h-8 items-center rounded-lg border border-white/20 bg-transparent px-2.5 py-1 text-xs font-semibold text-[#E8E8E3] transition-colors hover:bg-white/10 hover:text-white"
              >
                {t('master.header.collapseAll')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none fixed inset-x-3 bottom-4 z-50 flex justify-center pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:justify-end">
        <StatusMessage
          as="div"
          variant={masterToast?.kind === 'error' ? 'error' : 'status'}
          className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-xl border bg-[var(--pr-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pr-text)] shadow-lg ${
            masterToast?.kind === 'error'
              ? 'border-[var(--pr-accent-crimson)]/60'
              : 'border-[var(--pr-accent-emerald)]/50'
          }`}
          style={{
            backgroundColor:
              masterToast?.kind === 'error'
                ? 'color-mix(in oklab, var(--pr-accent-crimson) 14%, var(--pr-surface))'
                : 'color-mix(in oklab, var(--pr-accent-emerald) 14%, var(--pr-surface))',
          }}
          contentClassName="flex min-w-0 items-center gap-2"
          action={
            <button
              type="button"
              aria-label={t('master.header.closeToastAria')}
              onClick={() => setMasterToast(null)}
              className="pr-btn-compact shrink-0 rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          }
        >
          {masterToast ? (
            <>
              {masterToast.kind === 'error' ? (
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                  aria-hidden="true"
                />
              )}
              <span className="break-words">{masterToast.text}</span>
            </>
          ) : null}
        </StatusMessage>
      </div>
    </>
  );
});
