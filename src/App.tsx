import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Info,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type {
  ApiSettings,
  GeminiConnectionMode,
  LedgerFilter,
  ParsedEntryResult,
  ParsedTransactionDraft,
  TransactionSource,
} from './types/ledger';
import { useLedger } from './hooks/useLedger';
import { AudioCaptureError, WebAudioRecorder } from './services/audioService';
import { ImageProcessingError, prepareRegisterImage } from './services/imageService';
import {
  GeminiServiceError,
  parseRegisterPhoto,
  parseUrduText,
  parseVoiceAudio,
  resolveGeminiConnectionMode,
} from './services/geminiService';
import { formatPkr } from './utils/format';
import { BrandLogo } from './components/BrandLogo';
import { KpiSummaryCards } from './components/KpiSummaryCards';
import { CustomerListRow } from './components/CustomerListRow';
import { SettingsModal } from './components/SettingsModal';
import { CaptureActionHub } from './components/CaptureActionHub';
import { ReviewEntryModal } from './components/ReviewEntryModal';
import { CustomerDetailDrawer } from './components/CustomerDetailDrawer';

interface ToastState {
  tone: 'success' | 'error' | 'info';
  message: string;
}

const QUIET_AUDIO_LEVELS: number[] = [0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12];

function getFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (
    error instanceof GeminiServiceError ||
    error instanceof AudioCaptureError ||
    error instanceof ImageProcessingError
  ) {
    return error.message;
  }
  return fallback;
}

function getConnectionPillMeta(mode: GeminiConnectionMode): {
  label: string;
  dotClass: string;
  pillClass: string;
} {
  switch (mode) {
    case 'proxy':
      return {
        label: 'Proxy Ready',
        dotClass: 'bg-[#15803D]',
        pillClass:
          'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] hover:bg-[#DCFCE7]',
      };
    case 'direct_user':
    case 'direct_env':
      return {
        label: 'API Key Ready',
        dotClass: 'bg-[#15803D]',
        pillClass:
          'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] hover:bg-[#DCFCE7]',
      };
    case 'unconfigured':
      return {
        label: 'Set API Key',
        dotClass: 'bg-[#B45309]',
        pillClass:
          'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] hover:bg-[#FEF3C7]',
      };
  }
}

export default function App() {
  const {
    customers,
    filter,
    searchQuery,
    selectedCustomerId,
    apiSettings,
    totalReceivableUdhaar,
    todaysCashCollected,
    dueCustomerCount,
    settledCustomerCount,
    filteredCustomers,
    selectedCustomer,
    existingCustomerNames,
    getCustomerTransactions,
    setFilter,
    setSearchQuery,
    selectCustomer,
    commitParsedEntries,
    recordQuickCashReceive,
    updateCustomerPhone,
    updateApiSettings,
    resetDemoData,
  } = useLedger();

  const recorderRef = useRef<WebAudioRecorder | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(QUIET_AUDIO_LEVELS);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState<string | undefined>(
    undefined,
  );
  const [pendingReview, setPendingReview] = useState<ParsedEntryResult | null>(
    null,
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((tone: ToastState['tone'], message: string) => {
    setToast({ tone, message });
  }, []);

  const connectionMode = useMemo(
    () => resolveGeminiConnectionMode(apiSettings),
    [apiSettings],
  );
  const connectionPill = useMemo(
    () => getConnectionPillMeta(connectionMode),
    [connectionMode],
  );

  const selectedCustomerTransactions = useMemo(
    () =>
      selectedCustomer ? getCustomerTransactions(selectedCustomer.id) : [],
    [selectedCustomer, getCustomerTransactions],
  );

  // Recording duration counter (1s tick while active)
  useEffect(() => {
    if (!isRecording) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setRecordingSeconds((seconds) => seconds + 1);
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isRecording]);

  // Clean up microphone stream on unmount
  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  // Auto-dismiss toast after 4.5s
  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      setToast(null);
    }, 4500);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [toast]);

  // Keyboard ergonomics: Escape closes top modal/drawer; '/' focuses search
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (pendingReview !== null) {
          event.preventDefault();
          setPendingReview(null);
          return;
        }
        if (isSettingsOpen) {
          event.preventDefault();
          setIsSettingsOpen(false);
          return;
        }
        if (selectedCustomerId !== null) {
          event.preventDefault();
          selectCustomer(null);
        }
        return;
      }

      if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        pendingReview === null &&
        !isSettingsOpen
      ) {
        const activeElement = document.activeElement;
        const isTypingTarget =
          activeElement instanceof HTMLInputElement ||
          activeElement instanceof HTMLTextAreaElement ||
          activeElement instanceof HTMLSelectElement ||
          (activeElement instanceof HTMLElement &&
            activeElement.isContentEditable);

        if (!isTypingTarget) {
          event.preventDefault();
          searchInputRef.current?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pendingReview, isSettingsOpen, selectedCustomerId, selectCustomer]);

  const getRecorder = useCallback((): WebAudioRecorder => {
    if (!recorderRef.current) {
      recorderRef.current = new WebAudioRecorder();
    }
    return recorderRef.current;
  }, []);

  const handleCancelRecording = useCallback(() => {
    recorderRef.current?.cancel();
    setIsRecording(false);
    setRecordingSeconds(0);
    setAudioLevels(QUIET_AUDIO_LEVELS);
    showToast('info', 'Voice recording cancelled.');
  }, [showToast]);

  const handleToggleRecording = useCallback(async () => {
    if (isProcessing) {
      return;
    }

    const recorder = getRecorder();

    if (!isRecording) {
      try {
        setRecordingSeconds(0);
        setAudioLevels(QUIET_AUDIO_LEVELS);
        await recorder.start((bars) => {
          setAudioLevels(bars);
        });
        setIsRecording(true);
      } catch (error: unknown) {
        setIsRecording(false);
        setRecordingSeconds(0);
        setAudioLevels(QUIET_AUDIO_LEVELS);
        showToast(
          'error',
          getFriendlyErrorMessage(
            error,
            'Could not access microphone. Try Type Urdu or check browser permissions.',
          ),
        );
      }
      return;
    }

    setIsRecording(false);
    setAudioLevels(QUIET_AUDIO_LEVELS);
    setIsProcessing(true);
    setProcessingLabel('Transcribing voice & preparing khata review…');

    try {
      const recorded = await recorder.stop();
      const parsed = await parseVoiceAudio({
        base64: recorded.base64,
        mimeType: recorded.mimeType,
        existingCustomers: existingCustomerNames,
        settings: apiSettings,
      });
      setPendingReview(parsed);
    } catch (error: unknown) {
      showToast(
        'error',
        getFriendlyErrorMessage(
          error,
          'Could not understand the voice note. Please try speaking again.',
        ),
      );
    } finally {
      setIsProcessing(false);
      setProcessingLabel(undefined);
      setRecordingSeconds(0);
    }
  }, [
    isProcessing,
    isRecording,
    getRecorder,
    existingCustomerNames,
    apiSettings,
    showToast,
  ]);

  const handleSelectRegisterFile = useCallback(
    async (file: File) => {
      if (isProcessing) {
        return;
      }

      if (isRecording) {
        recorderRef.current?.cancel();
        setIsRecording(false);
        setRecordingSeconds(0);
        setAudioLevels(QUIET_AUDIO_LEVELS);
      }

      setIsProcessing(true);
      setProcessingLabel('Optimizing register photo…');

      try {
        const processed = await prepareRegisterImage(file);
        setProcessingLabel('Reading handwritten khata rows…');
        const parsed = await parseRegisterPhoto({
          base64: processed.base64,
          mimeType: processed.mimeType,
          existingCustomers: existingCustomerNames,
          settings: apiSettings,
        });
        setPendingReview(parsed);
      } catch (error: unknown) {
        showToast(
          'error',
          getFriendlyErrorMessage(
            error,
            'Could not scan the paper register photo. Please try a sharper photo.',
          ),
        );
      } finally {
        setIsProcessing(false);
        setProcessingLabel(undefined);
      }
    },
    [isProcessing, isRecording, existingCustomerNames, apiSettings, showToast],
  );

  const handleSubmitUrduText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isProcessing) {
        return;
      }

      if (isRecording) {
        recorderRef.current?.cancel();
        setIsRecording(false);
        setRecordingSeconds(0);
        setAudioLevels(QUIET_AUDIO_LEVELS);
      }

      setIsProcessing(true);
      setProcessingLabel('Extracting khata entry from Urdu note…');

      try {
        const parsed = await parseUrduText({
          text: trimmed,
          existingCustomers: existingCustomerNames,
          settings: apiSettings,
        });
        setPendingReview(parsed);
      } catch (error: unknown) {
        showToast(
          'error',
          getFriendlyErrorMessage(
            error,
            'Could not extract entry from your note. Please try again.',
          ),
        );
      } finally {
        setIsProcessing(false);
        setProcessingLabel(undefined);
      }
    },
    [isProcessing, isRecording, existingCustomerNames, apiSettings, showToast],
  );

  const handleConfirmReviewSave = useCallback(
    (drafts: ParsedTransactionDraft[], source: TransactionSource) => {
      const created = commitParsedEntries(drafts, source);
      setPendingReview(null);

      if (created.length === 1) {
        const tx = created[0];
        showToast(
          'success',
          `Saved ${tx.customerName}: ${formatPkr(tx.netUdhaarChange, { showSign: true })}.`,
        );
      } else if (created.length > 1) {
        showToast('success', `Saved ${created.length} entries to your khata.`);
      }
    },
    [commitParsedEntries, showToast],
  );

  const handleRecordQuickCash = useCallback(
    (customerId: string, amountPkr: number, note: string) => {
      const created = recordQuickCashReceive(customerId, amountPkr, note);
      if (created) {
        showToast(
          'success',
          `Recorded ${formatPkr(created.cashPaidPkr)} cash vasooli from ${created.customerName}.`,
        );
      }
    },
    [recordQuickCashReceive, showToast],
  );

  const handleUpdatePhone = useCallback(
    (customerId: string, phone: string) => {
      updateCustomerPhone(customerId, phone);
      showToast(
        'success',
        phone.trim().length > 0
          ? 'WhatsApp number updated.'
          : 'WhatsApp number removed.',
      );
    },
    [updateCustomerPhone, showToast],
  );

  const handleSaveSettings = useCallback(
    (next: ApiSettings) => {
      updateApiSettings(next);
      setIsSettingsOpen(false);
      showToast('success', 'AI connection settings saved.');
    },
    [updateApiSettings, showToast],
  );

  const handleResetDemoData = useCallback(() => {
    resetDemoData();
    setFilter('all');
    setSearchQuery('');
    setIsSettingsOpen(false);
    showToast('info', 'Demo khata data restored.');
  }, [resetDemoData, setFilter, setSearchQuery, showToast]);

  const filterTabs: ReadonlyArray<{
    id: LedgerFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: 'All', count: customers.length },
    { id: 'udhaar_due', label: 'Udhaar Due', count: dueCustomerCount },
    { id: 'settled', label: 'Settled', count: settledCustomerCount },
  ];

  const hasActiveFilterOrSearch =
    filter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div className="min-h-screen bg-[#F7F8F5] text-[#111827] flex flex-col">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E7EB]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={36} />
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#111827] truncate">
                RozNaam
              </span>
              <span className="hidden sm:inline-flex items-center rounded-full bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-semibold text-[#0F5132] shrink-0">
                Gemini 2.5 Flash
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${connectionPill.pillClass}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${connectionPill.dotClass}`}
                aria-hidden="true"
              />
              <span>{connectionPill.label}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Settings"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white text-[#6B7280] hover:bg-[#F7F8F5] hover:text-[#111827] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Studio Container */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-4 min-[840px]:py-6">
        {/* Mobile Compact KPI Strip (< 840px) */}
        <div className="min-[840px]:hidden mb-4">
          <KpiSummaryCards
            totalReceivableUdhaar={totalReceivableUdhaar}
            todaysCashCollected={todaysCashCollected}
            dueCustomerCount={dueCustomerCount}
            settledCustomerCount={settledCustomerCount}
            compact
          />
        </div>

        <div className="min-[840px]:flex min-[840px]:items-start min-[840px]:gap-6">
          {/* Desktop Left Rail (>= 840px) */}
          <aside className="hidden min-[840px]:flex min-[840px]:flex-col min-[840px]:w-[400px] min-[840px]:shrink-0 min-[840px]:gap-4 min-[840px]:sticky min-[840px]:top-20">
            <KpiSummaryCards
              totalReceivableUdhaar={totalReceivableUdhaar}
              todaysCashCollected={todaysCashCollected}
              dueCustomerCount={dueCustomerCount}
              settledCustomerCount={settledCustomerCount}
            />
            <CaptureActionHub
              variant="rail"
              isRecording={isRecording}
              recordingSeconds={recordingSeconds}
              audioLevels={audioLevels}
              isProcessing={isProcessing}
              processingLabel={processingLabel}
              onToggleRecording={() => void handleToggleRecording()}
              onCancelRecording={handleCancelRecording}
              onSelectRegisterFile={(file) => void handleSelectRegisterFile(file)}
              onSubmitUrduText={(text) => void handleSubmitUrduText(text)}
            />
          </aside>

          {/* Right Column / Primary Customer Ledger Panel */}
          <section
            aria-label="Customer Udhaar Ledger"
            className="flex-1 min-w-0 pb-28 min-[840px]:pb-6 space-y-4"
          >
            {/* Search + Filter Controls Card */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="font-display text-base sm:text-lg font-bold text-[#111827]">
                    Customer Khata
                  </h1>
                  <p className="text-xs text-[#6B7280]">
                    Tap any customer to view history, record cash, or send a WhatsApp reminder
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#F7F8F5] border border-[#E5E7EB] px-2.5 py-0.5 text-xs font-semibold text-[#6B7280] tabular-nums">
                  {filteredCustomers.length} / {customers.length}
                </span>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B7280]"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search customer name or phone…"
                  aria-label="Search customer name or phone"
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] pl-10 pr-16 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#0F5132] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15 transition-colors"
                />
                {searchQuery.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#6B7280] hover:bg-[#E5E7EB]/60 hover:text-[#111827] transition-colors"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                ) : (
                  <kbd
                    className="hidden min-[840px]:inline-flex pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 items-center rounded border border-[#D1D5DB] bg-white px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#6B7280]"
                    aria-hidden="true"
                  >
                    /
                  </kbd>
                )}
              </div>

              {/* Filter Pills */}
              <div
                className="flex flex-wrap items-center gap-2"
                role="tablist"
                aria-label="Filter customers by balance status"
              >
                {filterTabs.map((tab) => {
                  const isActive = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${
                        isActive
                          ? 'bg-[#0F5132] text-white'
                          : 'bg-[#F7F8F5] text-[#6B7280] border border-[#E5E7EB] hover:bg-[#E8F5EE] hover:text-[#0F5132]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-[#111827]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Customer List or Empty State */}
            {filteredCustomers.length > 0 ? (
              <div className="space-y-2.5">
                {filteredCustomers.map((customer) => (
                  <CustomerListRow
                    key={customer.id}
                    customer={customer}
                    isSelected={customer.id === selectedCustomerId}
                    onSelect={selectCustomer}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#E8F5EE] text-[#0F5132]">
                  <BookOpen className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-3 font-display text-base font-bold text-[#111827]">
                  No matching customers found
                </h2>
                <p className="mt-1 text-sm text-[#6B7280]">
                  {hasActiveFilterOrSearch
                    ? 'Try clearing your search or switching back to all khata accounts.'
                    : 'Start by tapping Bol Kar Likhein or scanning a paper register page.'}
                </p>
                {hasActiveFilterOrSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setSearchQuery('');
                    }}
                    className="mt-4 inline-flex items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-[#E8F5EE] hover:text-[#0F5132] hover:border-[#C6E6D5] transition-colors"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Mobile Sticky Thumb-Zone Action Dock (< 840px) */}
      <div className="min-[840px]:hidden">
        <CaptureActionHub
          variant="mobile-dock"
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          audioLevels={audioLevels}
          isProcessing={isProcessing}
          processingLabel={processingLabel}
          onToggleRecording={() => void handleToggleRecording()}
          onCancelRecording={handleCancelRecording}
          onSelectRegisterFile={(file) => void handleSelectRegisterFile(file)}
          onSubmitUrduText={(text) => void handleSubmitUrduText(text)}
        />
      </div>

      {/* Human-in-the-Loop Review Modal (Mandatory gate before saving any AI entry) */}
      <ReviewEntryModal
        result={pendingReview}
        customers={customers}
        onDiscard={() => setPendingReview(null)}
        onConfirmSave={handleConfirmReviewSave}
      />

      {/* Customer Detail Drawer / Mobile Bottom Sheet */}
      <CustomerDetailDrawer
        customer={selectedCustomer}
        transactions={selectedCustomerTransactions}
        onClose={() => selectCustomer(null)}
        onUpdatePhone={handleUpdatePhone}
        onRecordQuickCash={handleRecordQuickCash}
      />

      {/* AI Connection & Demo Reset Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={apiSettings}
        connectionMode={connectionMode}
        onSaveSettings={handleSaveSettings}
        onResetDemoData={handleResetDemoData}
      />

      {/* Non-blocking Semantic Toast Banner */}
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-24 min-[840px]:bottom-6 right-4 left-4 sm:left-auto z-50 sm:max-w-sm rounded-xl border px-4 py-3 shadow-sm flex items-start gap-2.5 ${
            toast.tone === 'success'
              ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
              : toast.tone === 'error'
                ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                : 'bg-[#E8F5EE] text-[#0F5132] border-[#C6E6D5]'
          }`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <p className="flex-1 text-xs sm:text-sm font-medium leading-snug">
            {toast.message}
          </p>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100 focus:outline-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
