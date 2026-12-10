import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Camera, FileText, Mic, Send, Square, X } from 'lucide-react';
import { DEMO_SAMPLE_PHRASES } from '../services/geminiService';

export interface CaptureActionHubProps {
  variant: 'rail' | 'mobile-dock';
  isRecording: boolean;
  recordingSeconds: number;
  audioLevels: readonly number[]; // 7 normalized bars 0.12..1.0
  isProcessing: boolean;
  processingLabel?: string;
  onToggleRecording: () => void;
  onCancelRecording: () => void;
  onSelectRegisterFile: (file: File) => void;
  onSubmitUrduText: (text: string) => void;
}

const ACOUSTIC_BAR_COUNT = 7;

function formatRecordingTimer(totalSeconds: number): string {
  const safeSeconds = Number.isFinite(totalSeconds)
    ? Math.max(0, Math.floor(totalSeconds))
    : 0;
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function normalizeAudioLevels(levels: readonly number[]): number[] {
  return Array.from({ length: ACOUSTIC_BAR_COUNT }, (_, index) => {
    const raw = levels[index];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return 0.15;
    }
    return Math.min(1, Math.max(0.12, raw));
  });
}

function AcousticLevelMeter({
  levels,
  barClassName,
}: {
  levels: readonly number[];
  barClassName: string;
}) {
  const normalized = normalizeAudioLevels(levels);

  return (
    <div
      className="flex items-end gap-1 h-7"
      aria-hidden="true"
      data-testid="acoustic-level-meter"
    >
      {normalized.map((level, index) => (
        <span
          key={index}
          className={`w-1.5 rounded-full transition-[height] duration-75 ${barClassName}`}
          style={{ height: `${Math.round(level * 100)}%` }}
        />
      ))}
    </div>
  );
}

function ProcessingBanner({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl bg-[#E8F5EE] border border-[#0F5132]/20 px-3.5 py-2.5 text-[#0F5132]"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium">
        <span>{label}</span>
        <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
          AI
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0F5132]/15">
        <div className="h-full w-2/3 rounded-full bg-[#0F5132] animate-pulse" />
      </div>
    </div>
  );
}

export function CaptureActionHub({
  variant,
  isRecording,
  recordingSeconds,
  audioLevels,
  isProcessing,
  processingLabel,
  onToggleRecording,
  onCancelRecording,
  onSelectRegisterFile,
  onSubmitUrduText,
}: CaptureActionHubProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isRailTextOpen, setIsRailTextOpen] = useState(false);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [urduText, setUrduText] = useState('');
  const mobileSheetTitleId = useId();
  const railTextInputId = useId();
  const mobileTextInputId = useId();

  const resolvedProcessingLabel =
    processingLabel ?? 'RozNaam hisaab samajh raha hai…';
  const formattedTimer = formatRecordingTimer(recordingSeconds);
  const canSubmitText =
    urduText.trim().length > 0 && !isProcessing && !isRecording;

  useEffect(() => {
    if (!isMobileSheetOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileSheetOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileSheetOpen]);

  const handleTriggerFileInput = () => {
    if (isProcessing || isRecording) {
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    event.target.value = '';
    if (selectedFile) {
      onSelectRegisterFile(selectedFile);
    }
  };

  const handleTextFormSubmit = (
    event: FormEvent<HTMLFormElement>,
    closeMobileSheet: boolean,
  ) => {
    event.preventDefault();
    const trimmed = urduText.trim();
    if (!trimmed || isProcessing || isRecording) {
      return;
    }
    onSubmitUrduText(trimmed);
    setUrduText('');
    if (closeMobileSheet) {
      setIsMobileSheetOpen(false);
    }
  };

  const handleSampleClick = (sampleUrduText: string, closeMobileSheet: boolean) => {
    if (isProcessing || isRecording) {
      return;
    }
    onSubmitUrduText(sampleUrduText);
    if (closeMobileSheet) {
      setIsMobileSheetOpen(false);
    }
  };

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      capture="environment"
      onChange={handleFileChange}
      className="hidden"
      aria-label="Scan paper khata register photo"
    />
  );

  if (variant === 'rail') {
    return (
      <section
        aria-label="Quick ledger entry"
        className="bg-white border border-[#E5E7EB] rounded-2xl p-5"
      >
        {hiddenFileInput}

        <div className="mb-4">
          <h2 className="font-display text-base font-bold text-[#111827] tracking-tight">
            Quick Entry
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Speak in Urdu/Punjabi or scan a paper khata page
          </p>
        </div>

        {/* Primary Voice Action or Active Recording Panel */}
        {isRecording ? (
          <div className="rounded-xl border border-[#0F5132] bg-[#0F5132] p-4 text-white">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
                <span className="text-xs font-semibold tracking-wide uppercase text-[#E8F5EE]">
                  Recording
                </span>
              </div>
              <span className="font-display text-sm font-bold tabular-nums text-white bg-white/15 px-2.5 py-0.5 rounded-md">
                {formattedTimer}
              </span>
            </div>

            <div className="mt-3.5 mb-4 flex items-center justify-center rounded-lg bg-black/15 px-4 py-3">
              <AcousticLevelMeter
                levels={audioLevels}
                barClassName="bg-[#E8F5EE]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleRecording}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white font-display text-sm font-semibold px-3.5 py-2.5 transition-colors cursor-pointer"
              >
                <Square className="h-4 w-4 fill-current shrink-0" />
                <span>Sun raha hoon… Tap to Stop</span>
              </button>
              <button
                type="button"
                onClick={onCancelRecording}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-medium px-3 py-2.5 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4 shrink-0" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleRecording}
            disabled={isProcessing}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#0F5132] hover:bg-[#0B3D26] active:bg-[#082E1C] disabled:opacity-50 disabled:cursor-not-allowed text-white font-display text-[15px] font-semibold py-3.5 px-4 transition-colors cursor-pointer"
          >
            <Mic className="h-5 w-5 shrink-0" />
            <span>Bol Kar Likhein</span>
          </button>
        )}

        {/* Processing Status Banner */}
        {isProcessing && (
          <div className="mt-3">
            <ProcessingBanner label={resolvedProcessingLabel} />
          </div>
        )}

        {/* Secondary Actions */}
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleTriggerFileInput}
            disabled={isProcessing || isRecording}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] hover:bg-[#E8F5EE] hover:border-[#0F5132]/30 disabled:opacity-50 disabled:cursor-not-allowed text-[#111827] text-sm font-medium py-2.5 px-3 transition-colors cursor-pointer"
          >
            <Camera className="h-4 w-4 text-[#0F5132] shrink-0" />
            <span>Scan Khata</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRailTextOpen((prev) => !prev)}
            disabled={isRecording}
            aria-expanded={isRailTextOpen}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-medium py-2.5 px-3 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isRailTextOpen
                ? 'border-[#0F5132] bg-[#E8F5EE] text-[#0F5132]'
                : 'border-[#E5E7EB] bg-[#F7F8F5] hover:bg-[#E8F5EE] hover:border-[#0F5132]/30 text-[#111827]'
            }`}
          >
            <FileText className="h-4 w-4 text-[#0F5132] shrink-0" />
            <span>Type Urdu</span>
          </button>
        </div>

        {/* Collapsible Urdu / Roman Urdu Text Box */}
        {isRailTextOpen && (
          <form
            onSubmit={(event) => handleTextFormSubmit(event, false)}
            className="mt-3 rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] p-3"
          >
            <label
              htmlFor={railTextInputId}
              className="block text-xs font-semibold text-[#111827] mb-1.5"
            >
              Urdu / Roman Urdu Note
            </label>
            <textarea
              id={railTextInputId}
              rows={3}
              value={urduText}
              onChange={(event) => setUrduText(event.target.value)}
              disabled={isProcessing || isRecording}
              placeholder="e.g. Tariq bhai ko 2kg atta 320 ka diya, 100 cash mila..."
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15 resize-none"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="submit"
                disabled={!canSubmitText}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold px-3.5 py-2 transition-colors cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>Extract Entry</span>
              </button>
            </div>
          </form>
        )}

        {/* Try Instant Sample Chips */}
        <div className="mt-4 pt-4 border-t border-[#E5E7EB]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
            Try Instant Sample
          </p>
          <div className="space-y-2">
            {DEMO_SAMPLE_PHRASES.map((phrase) => (
              <button
                key={phrase.label}
                type="button"
                disabled={isProcessing || isRecording}
                onClick={() => handleSampleClick(phrase.urduText, false)}
                className="w-full text-left rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] hover:bg-[#E8F5EE] hover:border-[#0F5132]/30 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-2 transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-[#0F5132]">
                  {phrase.label}
                </div>
                <div className="text-[11px] text-[#6B7280] line-clamp-1 mt-0.5">
                  &ldquo;{phrase.urduText}&rdquo;
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // Mobile Sticky Thumb-Zone Bottom Dock (< 840px)
  return (
    <>
      {hiddenFileInput}

      <div
        role="region"
        aria-label="Quick entry controls"
        className="fixed inset-x-0 bottom-0 z-30 bg-white/95 border-t border-[#E5E7EB] pb-safe shadow-[0_-2px_12px_rgba(17,24,39,0.06)]"
      >
        {isProcessing && !isRecording && (
          <div className="px-3 pt-2.5 pb-1">
            <ProcessingBanner label={resolvedProcessingLabel} />
          </div>
        )}

        {isRecording ? (
          <div className="px-4 pt-3 pb-1">
            <div className="rounded-xl bg-[#0F5132] text-white px-3.5 py-3">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
                  <span className="text-xs font-semibold text-[#E8F5EE]">
                    Sun raha hoon…
                  </span>
                </div>
                <span className="font-display text-sm font-bold tabular-nums bg-white/15 px-2 py-0.5 rounded-md">
                  {formattedTimer}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 flex items-center justify-center rounded-lg bg-black/15 px-3 py-2">
                  <AcousticLevelMeter
                    levels={audioLevels}
                    barClassName="bg-[#E8F5EE]"
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onCancelRecording}
                    aria-label="Cancel recording"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={onToggleRecording}
                    aria-label="Stop recording"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white font-display text-sm font-semibold px-4 transition-colors cursor-pointer"
                  >
                    <Square className="h-4 w-4 fill-current shrink-0" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2 px-3 pt-2">
            <button
              type="button"
              onClick={handleTriggerFileInput}
              disabled={isProcessing}
              className="flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl py-1.5 px-2 text-[#111827] hover:bg-[#F7F8F5] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Camera className="h-5 w-5 text-[#0F5132]" />
              <span className="text-[11px] font-semibold">Scan</span>
            </button>

            <button
              type="button"
              onClick={onToggleRecording}
              disabled={isProcessing}
              className="-mt-4 inline-flex items-center justify-center gap-2 min-h-[52px] rounded-2xl bg-[#0F5132] hover:bg-[#0B3D26] active:bg-[#082E1C] disabled:opacity-50 disabled:cursor-not-allowed text-white font-display text-sm font-semibold px-5 py-3 border-2 border-white shadow-[0_4px_12px_rgba(15,81,50,0.22)] transition-colors cursor-pointer"
            >
              <Mic className="h-5 w-5 shrink-0" />
              <span>Bol Kar Likhein</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMobileSheetOpen(true)}
              disabled={isProcessing}
              className="flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl py-1.5 px-2 text-[#111827] hover:bg-[#F7F8F5] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <FileText className="h-5 w-5 text-[#0F5132]" />
              <span className="text-[11px] font-semibold">Type Urdu</span>
            </button>
          </div>
        )}
      </div>

      {/* Local Mobile Bottom Sheet for Urdu Text + Instant Samples */}
      {isMobileSheetOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center">
          <div
            className="fixed inset-0 bg-[#111827]/45"
            aria-hidden="true"
            onClick={() => setIsMobileSheetOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={mobileSheetTitleId}
            className="relative z-50 w-full max-h-[88dvh] overflow-y-auto rounded-t-2xl bg-white border-t border-[#E5E7EB] px-4 pt-2.5 pb-safe"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D1D5DB]" />

            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
              <div>
                <h2
                  id={mobileSheetTitleId}
                  className="font-display text-base font-bold text-[#111827]"
                >
                  Type Urdu / Roman Urdu
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Enter a shopkeeper note or try a 1-tap sample
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSheetOpen(false)}
                aria-label="Close text entry sheet"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#6B7280] hover:bg-[#F7F8F5] hover:text-[#111827] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(event) => handleTextFormSubmit(event, true)}
              className="mt-3.5"
            >
              <label
                htmlFor={mobileTextInputId}
                className="block text-xs font-semibold text-[#111827] mb-1.5"
              >
                Khata Note
              </label>
              <textarea
                id={mobileTextInputId}
                rows={3}
                value={urduText}
                onChange={(event) => setUrduText(event.target.value)}
                disabled={isProcessing}
                placeholder="e.g. Tariq bhai ko 2kg cheeni 340 ki di, 100 cash mila..."
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] focus:bg-white focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15 resize-none"
              />
              <button
                type="submit"
                disabled={!canSubmitText}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F5132] hover:bg-[#0B3D26] disabled:opacity-45 disabled:cursor-not-allowed text-white font-display text-sm font-semibold py-3 px-4 transition-colors cursor-pointer"
              >
                <Send className="h-4 w-4 shrink-0" />
                <span>Extract Entry</span>
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[#E5E7EB]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2.5">
                Try Instant Sample
              </p>
              <div className="space-y-2">
                {DEMO_SAMPLE_PHRASES.map((phrase) => (
                  <button
                    key={phrase.label}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleSampleClick(phrase.urduText, true)}
                    className="w-full text-left rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] hover:bg-[#E8F5EE] hover:border-[#0F5132]/30 disabled:opacity-50 disabled:cursor-not-allowed px-3.5 py-2.5 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-[#0F5132]">
                      {phrase.label}
                    </div>
                    <div className="text-xs text-[#6B7280] mt-0.5 line-clamp-2">
                      &ldquo;{phrase.urduText}&rdquo;
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
