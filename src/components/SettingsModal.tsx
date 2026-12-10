import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  RotateCcw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ApiSettings, GeminiConnectionMode } from '../types/ledger';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ApiSettings;
  connectionMode: GeminiConnectionMode;
  onSaveSettings: (next: ApiSettings) => void;
  onResetDemoData: () => void;
}

interface ConnectionBadgeMeta {
  label: string;
  pillClasses: string;
  dotClasses: string;
}

function getConnectionBadge(mode: GeminiConnectionMode): ConnectionBadgeMeta {
  switch (mode) {
    case 'proxy':
      return {
        label: 'Cloudflare Proxy Active',
        pillClasses: 'bg-[#E8F5EE] text-[#0F5132] border-[#0F5132]/20',
        dotClasses: 'bg-[#0F5132]',
      };
    case 'direct_user':
      return {
        label: 'Personal API Key Active',
        pillClasses: 'bg-[#F0FDF4] text-[#15803D] border-[#15803D]/20',
        dotClasses: 'bg-[#15803D]',
      };
    case 'direct_env':
      return {
        label: 'Local Env Key Active',
        pillClasses: 'bg-[#F0FDF4] text-[#15803D] border-[#15803D]/20',
        dotClasses: 'bg-[#15803D]',
      };
    case 'unconfigured':
      return {
        label: 'Setup Needed',
        pillClasses: 'bg-[#FFFBEB] text-[#B45309] border-[#B45309]/25',
        dotClasses: 'bg-[#B45309]',
      };
  }
}

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  connectionMode,
  onSaveSettings,
  onResetDemoData,
}: SettingsModalProps) {
  const [useProxy, setUseProxy] = useState<boolean>(settings.useProxy);
  const [apiKey, setApiKey] = useState<string>(settings.apiKey);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [confirmingReset, setConfirmingReset] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setUseProxy(settings.useProxy);
      setApiKey(settings.apiKey);
      setShowKey(false);
      setConfirmingReset(false);
    }
  }, [isOpen, settings.apiKey, settings.useProxy]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const connectionBadge = getConnectionBadge(connectionMode);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSaveSettings({
      useProxy,
      apiKey: apiKey.trim(),
    });
    onClose();
  };

  const handleConfirmReset = () => {
    onResetDemoData();
    setConfirmingReset(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/45 p-0 min-[840px]:items-center min-[840px]:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-2xl border border-[#E5E7EB] bg-[#FFFFFF] shadow-xl pb-safe min-[840px]:rounded-2xl"
      >
        {/* Mobile sheet drag handle */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#D1D5DB] min-[840px]:hidden"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E8F5EE] text-[#0F5132]">
              <Settings className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="settings-modal-title"
                className="font-display text-base font-bold text-[#111827]"
              >
                Ledger &amp; AI Settings
              </h2>
              <p className="text-xs text-[#6B7280]">
                Configure Gemini 2.5 Flash routing and demo data
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#F7F8F5] hover:text-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-5 py-4">
          {/* Active connection status pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#6B7280]">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[#0F5132]"
                aria-hidden="true"
              />
              <span>AI Connection Status</span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${connectionBadge.pillClasses}`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${connectionBadge.dotClasses}`}
              />
              {connectionBadge.label}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Proxy Mode Toggle */}
            <label
              htmlFor="use-proxy-checkbox"
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-3.5 transition-colors hover:border-[#D1D5DB]"
            >
              <input
                id="use-proxy-checkbox"
                type="checkbox"
                checked={useProxy}
                onChange={(event) => setUseProxy(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-[#D1D5DB] accent-[#0F5132] focus:ring-2 focus:ring-[#0F5132]"
              />
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-[#111827]">
                  Use Cloudflare Pages Proxy (/api/gemini)
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[#6B7280]">
                  Recommended in production — keeps GEMINI_API_KEY server-side
                </span>
              </div>
            </label>

            {/* Personal API Key Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="personal-gemini-api-key"
                className="block text-sm font-semibold text-[#111827]"
              >
                Personal Gemini API Key (Optional Override)
              </label>

              <div className="relative">
                <input
                  id="personal-gemini-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="AIzaSy..."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] py-2.5 pl-3.5 pr-11 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
                />

                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-xl text-[#6B7280] transition-colors hover:text-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <p className="text-xs leading-relaxed text-[#6B7280]">
                Stored locally in this browser only; used when Proxy is turned
                off
              </p>
            </div>

            {/* Primary Save CTA */}
            <div className="pt-1">
              <button
                type="submit"
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0F5132] px-4 py-2.5 text-sm font-semibold text-[#FFFFFF] transition-colors hover:bg-[#0B3D26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] focus-visible:ring-offset-2"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Save Settings
              </button>
            </div>
          </form>

          {/* Separate Demo Reset Section */}
          <div className="border-t border-[#E5E7EB] pt-4">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111827]">
                    Demo Ledger Reset
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#6B7280]">
                    Restore the sample Pakistani kiryana ledger customers and
                    udhaar entries.
                  </p>
                </div>
              </div>

              {!confirmingReset ? (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#B91C1C] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Demo Data
                  </button>
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]"
                      aria-hidden="true"
                    />
                    <p className="text-xs font-medium leading-relaxed text-[#B91C1C]">
                      This replaces all current customers and transactions in
                      this browser with fresh demo data.
                    </p>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmReset}
                      className="cursor-pointer rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#991B1B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] focus-visible:ring-offset-1"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(false)}
                      className="cursor-pointer rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F7F8F5] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
