import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Banknote,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  MessageCircle,
  Mic,
  Pencil,
  Phone,
  ScanLine,
  X,
} from 'lucide-react';
import type { Customer, Transaction, TransactionSource } from '../types/ledger';
import {
  buildDefaultUrduReminder,
  buildWhatsAppUrl,
  formatPkr,
  formatRelativeDate,
} from '../utils/format';

export interface CustomerDetailDrawerProps {
  customer: Customer | null;
  transactions: readonly Transaction[];
  onClose: () => void;
  onUpdatePhone: (customerId: string, phone: string) => void;
  onRecordQuickCash: (customerId: string, amountPkr: number, note: string) => void;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return 'KH';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function formatDisplayPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) {
    return '';
  }
  if (digits.startsWith('92') && digits.length === 12) {
    return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
  }
  return rawPhone;
}

function getSourceMeta(source: TransactionSource): {
  label: string;
  Icon: typeof Mic;
  badgeClass: string;
} {
  switch (source) {
    case 'voice':
      return {
        label: 'Voice',
        Icon: Mic,
        badgeClass: 'bg-[#E8F5EE] text-[#0F5132] border-[#C6E6D5]',
      };
    case 'register_scan':
      return {
        label: 'Register Scan',
        Icon: ScanLine,
        badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
      };
    case 'text':
      return {
        label: 'Urdu Text',
        Icon: FileText,
        badgeClass: 'bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]',
      };
    case 'manual':
      return {
        label: 'Manual',
        Icon: BookOpen,
        badgeClass: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
      };
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy selection copy below.
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CustomerDetailDrawer({
  customer,
  transactions,
  onClose,
  onUpdatePhone,
  onRecordQuickCash,
}: CustomerDetailDrawerProps) {
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [isQuickCashOpen, setIsQuickCashOpen] = useState(false);
  const [cashAmountInput, setCashAmountInput] = useState('');
  const [cashNoteInput, setCashNoteInput] = useState('Cash vasooli');
  const [copiedReminder, setCopiedReminder] = useState(false);

  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setIsEditingPhone(false);
    setPhoneInput(customer?.phone ?? '');
    setIsQuickCashOpen(false);
    setCashAmountInput('');
    setCashNoteInput('Cash vasooli');
    setCopiedReminder(false);
  }, [customer?.id]);

  useEffect(() => {
    if (!isEditingPhone) {
      setPhoneInput(customer?.phone ?? '');
    }
  }, [customer?.phone, isEditingPhone]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const sortedTransactions = useMemo(
    () =>
      transactions
        .slice()
        .sort(
          (a, b) =>
            new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
        ),
    [transactions],
  );

  if (!customer) {
    return null;
  }

  const latestReminderFromTx = sortedTransactions.find(
    (tx) => tx.politeUrduReminder.trim().length > 0,
  )?.politeUrduReminder;
  const latestUrduReminder =
    latestReminderFromTx && latestReminderFromTx.trim().length > 0
      ? latestReminderFromTx.trim()
      : buildDefaultUrduReminder(customer.name, customer.balancePkr);
  const whatsAppHref = buildWhatsAppUrl(customer, latestUrduReminder);

  const isDue = customer.balancePkr > 0;
  const isAdvance = customer.balancePkr < 0;

  const parsedCashAmount = Number(cashAmountInput.replace(/[^\d.]/g, ''));
  const validCashAmount =
    Number.isFinite(parsedCashAmount) && parsedCashAmount > 0
      ? Math.round(parsedCashAmount)
      : 0;
  const projectedBalanceAfterCash = customer.balancePkr - validCashAmount;

  const handleSavePhone = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onUpdatePhone(customer.id, phoneInput.trim());
    setIsEditingPhone(false);
  };

  const handleCancelPhone = () => {
    setPhoneInput(customer.phone);
    setIsEditingPhone(false);
  };

  const handleCopyReminder = async () => {
    const copied = await copyTextToClipboard(latestUrduReminder);
    if (!copied) {
      return;
    }
    setCopiedReminder(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedReminder(false);
      copyTimerRef.current = null;
    }, 2200);
  };

  const handleSubmitQuickCash = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validCashAmount <= 0) {
      return;
    }
    onRecordQuickCash(
      customer.id,
      validCashAmount,
      cashNoteInput.trim() || 'Cash vasooli',
    );
    setCashAmountInput('');
    setCashNoteInput('Cash vasooli');
    setIsQuickCashOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end min-[840px]:items-stretch bg-[#111827]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-detail-title"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[90vh] mt-auto rounded-t-2xl bg-white pb-safe flex flex-col overflow-hidden border-t border-[#E5E7EB] min-[840px]:max-w-md min-[840px]:w-full min-[840px]:h-full min-[840px]:max-h-none min-[840px]:ml-auto min-[840px]:mt-0 min-[840px]:rounded-none min-[840px]:border-t-0 min-[840px]:border-l min-[840px]:border-[#E5E7EB]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Mobile bottom-sheet handle */}
        <div className="flex justify-center pt-2.5 pb-1 min-[840px]:hidden">
          <span
            className="h-1 w-10 rounded-full bg-[#D1D5DB]"
            aria-hidden="true"
          />
        </div>

        {/* Sticky Drawer Header */}
        <header className="shrink-0 px-5 pt-3 pb-4 border-b border-[#E5E7EB] bg-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`h-11 w-11 shrink-0 rounded-full flex items-center justify-center font-display text-sm font-bold ${
                  isDue
                    ? 'bg-[#E8F5EE] text-[#0F5132]'
                    : 'bg-[#F0FDF4] text-[#15803D]'
                }`}
                aria-hidden="true"
              >
                {getInitials(customer.name)}
              </div>
              <div className="min-w-0">
                <h2
                  id="customer-detail-title"
                  className="font-display text-lg font-bold text-[#111827] truncate"
                >
                  {customer.name}
                </h2>
                {!isEditingPhone && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                      {customer.phone
                        ? formatDisplayPhone(customer.phone)
                        : 'No WhatsApp number'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneInput(customer.phone);
                        setIsEditingPhone(true);
                      }}
                      className="inline-flex items-center gap-1 font-medium text-[#0F5132] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] rounded"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      {customer.phone ? 'Edit' : 'Add WhatsApp #'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close customer details"
              className="shrink-0 rounded-lg p-2 text-[#6B7280] hover:bg-[#F7F8F5] hover:text-[#111827] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {isEditingPhone && (
            <form
              onSubmit={handleSavePhone}
              className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#F7F8F5] border border-[#E5E7EB] p-2.5"
            >
              <input
                type="tel"
                value={phoneInput}
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder="0300-1234567"
                aria-label="Customer WhatsApp phone number"
                className="flex-1 min-w-[140px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-sm text-[#111827] tabular-nums placeholder:text-[#9CA3AF] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
                autoFocus
              />
              <button
                type="submit"
                className="rounded-lg bg-[#0F5132] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B3D26] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
              >
                Save
              </button>
              <button
                type="button"
                onClick={handleCancelPhone}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111827] transition-colors"
              >
                Cancel
              </button>
            </form>
          )}
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Outstanding Balance Summary Block */}
          <section
            className={`rounded-2xl border p-4 ${
              isDue
                ? 'bg-[#FEF2F2] border-[#FECACA]'
                : isAdvance
                  ? 'bg-[#E8F5EE] border-[#BBF7D0]'
                  : 'bg-[#F0FDF4] border-[#BBF7D0]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p
                  className={`text-xs font-semibold uppercase tracking-wide ${
                    isDue
                      ? 'text-[#B91C1C]'
                      : isAdvance
                        ? 'text-[#0F5132]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {isDue
                    ? 'Outstanding Udhaar'
                    : isAdvance
                      ? 'Advance Balance'
                      : 'Khata Settled'}
                </p>
                <p
                  className={`mt-1 font-display text-3xl font-extrabold tabular-nums ${
                    isDue
                      ? 'text-[#B91C1C]'
                      : isAdvance
                        ? 'text-[#0F5132]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {isAdvance
                    ? formatPkr(Math.abs(customer.balancePkr))
                    : formatPkr(customer.balancePkr)}
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                  isDue
                    ? 'bg-white/80 text-[#B91C1C]'
                    : isAdvance
                      ? 'bg-white/80 text-[#0F5132]'
                      : 'bg-white/80 text-[#15803D]'
                }`}
              >
                {isDue ? 'Udhaar Due' : isAdvance ? 'Advance' : 'Settled'}
              </span>
            </div>
            <p className="mt-2 text-xs text-[#6B7280]">
              Last updated: {formatRelativeDate(customer.lastUpdated) || 'Recently'}
            </p>
          </section>

          {/* Action Bar: WhatsApp Reminder + Copy + Quick Cash Receive */}
          <section className="space-y-2.5">
            <div className="flex items-stretch gap-2">
              <a
                href={whatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F5132] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] focus-visible:ring-offset-1"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Send WhatsApp Reminder</span>
              </a>

              <button
                type="button"
                onClick={() => void handleCopyReminder()}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${
                  copiedReminder
                    ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                    : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F7F8F5]'
                }`}
                aria-label="Copy Urdu reminder message"
              >
                {copiedReminder ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Copy Reminder</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsQuickCashOpen((open) => !open)}
              aria-expanded={isQuickCashOpen}
              className="w-full inline-flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-[#F7F8F5] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
            >
              <span className="inline-flex items-center gap-2">
                <Banknote className="h-4 w-4 text-[#0F5132]" aria-hidden="true" />
                <span>Quick Cash Receive</span>
              </span>
              {isQuickCashOpen ? (
                <ChevronUp className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
              )}
            </button>

            {/* Collapsible Quick Cash Vasooli Form */}
            {isQuickCashOpen && (
              <form
                onSubmit={handleSubmitQuickCash}
                className="rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] p-3.5 space-y-3"
              >
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCashAmountInput('500')}
                    className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-semibold text-[#111827] tabular-nums hover:border-[#0F5132] hover:bg-[#E8F5EE] hover:text-[#0F5132] transition-colors"
                  >
                    Rs. 500
                  </button>
                  <button
                    type="button"
                    onClick={() => setCashAmountInput('1000')}
                    className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-semibold text-[#111827] tabular-nums hover:border-[#0F5132] hover:bg-[#E8F5EE] hover:text-[#0F5132] transition-colors"
                  >
                    Rs. 1,000
                  </button>
                  {customer.balancePkr > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCashAmountInput(String(Math.round(customer.balancePkr)))
                      }
                      className="rounded-lg border border-[#C6E6D5] bg-[#E8F5EE] px-2.5 py-1 text-xs font-semibold text-[#0F5132] tabular-nums hover:bg-[#D5EFE1] transition-colors"
                    >
                      Full Balance ({formatPkr(customer.balancePkr)})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="quick-cash-amount"
                      className="block text-xs font-medium text-[#6B7280] mb-1"
                    >
                      Cash Amount (PKR)
                    </label>
                    <input
                      id="quick-cash-amount"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={cashAmountInput}
                      onChange={(event) => setCashAmountInput(event.target.value)}
                      placeholder="e.g. 500"
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm font-semibold text-[#111827] tabular-nums placeholder:font-normal placeholder:text-[#9CA3AF] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="quick-cash-note"
                      className="block text-xs font-medium text-[#6B7280] mb-1"
                    >
                      Note
                    </label>
                    <input
                      id="quick-cash-note"
                      type="text"
                      value={cashNoteInput}
                      onChange={(event) => setCashNoteInput(event.target.value)}
                      placeholder="Cash vasooli"
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
                    />
                  </div>
                </div>

                {validCashAmount > 0 && (
                  <div className="flex items-center justify-between rounded-lg bg-white border border-[#E5E7EB] px-3 py-2 text-xs">
                    <span className="text-[#6B7280]">Projected balance</span>
                    <span
                      className={`font-display font-bold tabular-nums ${
                        projectedBalanceAfterCash > 0
                          ? 'text-[#B91C1C]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      {formatPkr(customer.balancePkr)} →{' '}
                      {formatPkr(projectedBalanceAfterCash)}
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={validCashAmount <= 0}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F5132] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0B3D26] disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Record Cash</span>
                </button>
              </form>
            )}
          </section>

          {/* Polite Urdu Reminder Preview */}
          <section className="rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              WhatsApp Reminder Message
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#111827]">
              {latestUrduReminder}
            </p>
          </section>

          {/* Chronological Transaction History */}
          <section className="space-y-2.5 pb-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#111827]">
                Transaction History
              </h3>
              <span className="rounded-full bg-[#F7F8F5] border border-[#E5E7EB] px-2.5 py-0.5 text-xs font-semibold text-[#6B7280] tabular-nums">
                {sortedTransactions.length}{' '}
                {sortedTransactions.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {sortedTransactions.length === 0 ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F8F5] p-5 text-center">
                <p className="text-sm font-medium text-[#111827]">
                  No khata entries yet
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Record a voice note, paper scan, or quick cash payment to see history here.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {sortedTransactions.map((tx) => {
                  const sourceMeta = getSourceMeta(tx.source);
                  const SourceIcon = sourceMeta.Icon;
                  const deltaClass =
                    tx.netUdhaarChange > 0
                      ? 'text-[#B91C1C]'
                      : tx.netUdhaarChange < 0
                        ? 'text-[#15803D]'
                        : 'text-[#6B7280]';

                  const showBreakdown =
                    (tx.totalPurchasePkr > 0 && tx.cashPaidPkr > 0) ||
                    tx.totalPurchasePkr > 0 ||
                    tx.cashPaidPkr > 0;

                  return (
                    <li
                      key={tx.id}
                      className="rounded-xl border border-[#E5E7EB] bg-white p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${sourceMeta.badgeClass}`}
                        >
                          <SourceIcon className="h-3 w-3" aria-hidden="true" />
                          <span>{sourceMeta.label}</span>
                        </span>
                        <span className="text-xs text-[#6B7280] tabular-nums">
                          {formatRelativeDate(tx.timestamp)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#111827] leading-snug">
                            {tx.itemsSummary}
                          </p>
                          {showBreakdown && (
                            <p className="mt-1 text-xs text-[#6B7280] tabular-nums">
                              {tx.totalPurchasePkr > 0 && tx.cashPaidPkr > 0
                                ? `Bill ${formatPkr(tx.totalPurchasePkr)} • Cash ${formatPkr(tx.cashPaidPkr)}`
                                : tx.totalPurchasePkr > 0
                                  ? `Udhaar bill ${formatPkr(tx.totalPurchasePkr)}`
                                  : `Cash received ${formatPkr(tx.cashPaidPkr)}`}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className={`font-display text-sm font-bold tabular-nums ${deltaClass}`}
                          >
                            {formatPkr(tx.netUdhaarChange, { showSign: true })}
                          </p>
                          <p className="text-[11px] text-[#6B7280]">
                            {tx.netUdhaarChange > 0
                              ? 'Udhaar added'
                              : tx.netUdhaarChange < 0
                                ? 'Vasooli'
                                : 'Full cash'}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
