import { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileText,
  Mic,
  Plus,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Customer,
  ParsedEntryResult,
  ParsedTransactionDraft,
  TransactionSource,
} from '../types/ledger';
import {
  findMatchingCustomer,
  formatPkr,
  inferTransactionType,
} from '../utils/format';

export interface ReviewEntryModalProps {
  result: ParsedEntryResult | null;
  customers: readonly Customer[];
  onDiscard: () => void;
  onConfirmSave: (
    drafts: ParsedTransactionDraft[],
    source: TransactionSource,
  ) => void;
}

interface EditableDraftRow {
  rowId: string;
  customerName: string;
  itemsSummary: string;
  totalPurchaseInput: string;
  cashPaidInput: string;
  politeUrduReminder: string;
}

function clampNonNegativePkr(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value);
}

function parsePkrInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  const parsed = Number(trimmed);
  return clampNonNegativePkr(parsed);
}

function sanitizeNumericInput(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return '';
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return '0';
  }
  return String(Math.round(parsed));
}

function buildEditableRows(result: ParsedEntryResult | null): EditableDraftRow[] {
  if (!result) {
    return [];
  }
  return result.transactions.map((draft, index) => ({
    rowId: `draft-${index}-${draft.customerName}`,
    customerName: draft.customerName,
    itemsSummary: draft.itemsSummary,
    totalPurchaseInput: String(clampNonNegativePkr(draft.totalPurchasePkr)),
    cashPaidInput: String(clampNonNegativePkr(draft.cashPaidPkr)),
    politeUrduReminder: draft.politeUrduReminder,
  }));
}

function getSourceMeta(source: TransactionSource): {
  label: string;
  icon: 'voice' | 'scan' | 'text';
} {
  switch (source) {
    case 'voice':
      return { label: 'Voice Note', icon: 'voice' };
    case 'register_scan':
      return { label: 'Paper Khata Scan', icon: 'scan' };
    case 'text':
      return { label: 'Urdu Text', icon: 'text' };
    case 'manual':
      return { label: 'Manual Entry', icon: 'text' };
  }
}

export function ReviewEntryModal({
  result,
  customers,
  onDiscard,
  onConfirmSave,
}: ReviewEntryModalProps) {
  const titleId = useId();
  const [syncedResult, setSyncedResult] = useState<ParsedEntryResult | null>(
    result,
  );
  const [rows, setRows] = useState<EditableDraftRow[]>(() =>
    buildEditableRows(result),
  );

  if (syncedResult !== result) {
    setSyncedResult(result);
    setRows(buildEditableRows(result));
  }

  useEffect(() => {
    if (!result) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDiscard();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [result, onDiscard]);

  if (!result) {
    return null;
  }

  const sourceMeta = getSourceMeta(result.source);
  const hasInvalidRow =
    rows.length === 0 || rows.some((row) => row.customerName.trim().length === 0);

  const updateRow = (
    rowId: string,
    patch: Partial<Omit<EditableDraftRow, 'rowId'>>,
  ) => {
    setRows((previous) =>
      previous.map((row) =>
        row.rowId === rowId ? { ...row, ...patch } : row,
      ),
    );
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((previous) =>
      previous.length <= 1
        ? previous
        : previous.filter((row) => row.rowId !== rowId),
    );
  };

  const handleConfirm = () => {
    if (hasInvalidRow) {
      return;
    }

    const finalDrafts: ParsedTransactionDraft[] = rows.map((row) => {
      const trimmedName = row.customerName.trim();
      const totalPurchasePkr = parsePkrInput(row.totalPurchaseInput);
      const cashPaidPkr = parsePkrInput(row.cashPaidInput);
      const netUdhaarChange = totalPurchasePkr - cashPaidPkr;
      const transactionType = inferTransactionType(
        totalPurchasePkr,
        cashPaidPkr,
      );
      const matchedCustomer = findMatchingCustomer(customers, trimmedName);
      const itemsSummary =
        row.itemsSummary.trim() ||
        (transactionType === 'PAYMENT_RECEIVED'
          ? 'Cash vasooli'
          : 'Kiryana items');

      return {
        customerName: trimmedName,
        matchedExistingCustomer: matchedCustomer !== null,
        itemsSummary,
        totalPurchasePkr,
        cashPaidPkr,
        netUdhaarChange,
        transactionType,
        politeUrduReminder: row.politeUrduReminder.trim(),
      };
    });

    onConfirmSave(finalDrafts, result.source);
  };

  const confirmButtonLabel =
    rows.length > 1
      ? `Confirm & Save ${rows.length} Entries`
      : 'Confirm & Save to Khata';

  return (
    <div className="fixed inset-0 z-50 flex items-end min-[840px]:items-center justify-center min-[840px]:p-6">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#111827]/50"
        aria-hidden="true"
        onClick={onDiscard}
      />

      {/* Dialog Sheet / Centered Modal */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex flex-col w-full min-[840px]:max-w-2xl max-h-[92dvh] min-[840px]:max-h-[88vh] rounded-t-2xl min-[840px]:rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_12px_32px_rgba(17,24,39,0.16)] overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="min-[840px]:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="h-1 w-10 rounded-full bg-[#D1D5DB]" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 min-[840px]:pt-5 pb-3.5 border-b border-[#E5E7EB] shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={titleId}
                className="font-display text-lg font-bold text-[#111827] tracking-tight"
              >
                Review &amp; Confirm Entry
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F5EE] border border-[#0F5132]/15 px-2.5 py-0.5 text-xs font-semibold text-[#0F5132]">
                {sourceMeta.icon === 'voice' && (
                  <Mic className="h-3.5 w-3.5 shrink-0" />
                )}
                {sourceMeta.icon === 'scan' && (
                  <ScanLine className="h-3.5 w-3.5 shrink-0" />
                )}
                {sourceMeta.icon === 'text' && (
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{sourceMeta.label}</span>
              </span>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Verify customer names and PKR amounts before updating the khata
            </p>
          </div>

          <button
            type="button"
            onClick={onDiscard}
            aria-label="Discard review"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#6B7280] hover:bg-[#F7F8F5] hover:text-[#111827] transition-colors shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Verbatim Transcript Quote */}
          <div className="rounded-xl bg-[#F7F8F5] border border-[#E5E7EB] p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
              Detected Transcript
            </div>
            <p className="text-sm text-[#111827] leading-relaxed">
              &ldquo;{result.detectedTranscript}&rdquo;
            </p>
          </div>

          {/* Optional Confidence Note */}
          {result.confidenceNote.trim().length > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs text-[#B45309]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{result.confidenceNote}</p>
            </div>
          )}

          {/* Editable Draft Cards */}
          <div className="space-y-4">
            {rows.map((row, index) => {
              const matchedCustomer = findMatchingCustomer(
                customers,
                row.customerName,
              );
              const totalPurchasePkr = parsePkrInput(row.totalPurchaseInput);
              const cashPaidPkr = parsePkrInput(row.cashPaidInput);
              const netUdhaarChange = totalPurchasePkr - cashPaidPkr;
              const currentBalancePkr = matchedCustomer
                ? matchedCustomer.balancePkr
                : 0;
              const projectedBalancePkr = currentBalancePkr + netUdhaarChange;
              const isNameEmpty = row.customerName.trim().length === 0;

              const nameFieldId = `${titleId}-name-${index}`;
              const itemsFieldId = `${titleId}-items-${index}`;
              const totalFieldId = `${titleId}-total-${index}`;
              const cashFieldId = `${titleId}-cash-${index}`;
              const reminderFieldId = `${titleId}-reminder-${index}`;

              return (
                <div
                  key={row.rowId}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-3.5"
                >
                  {/* Row Header for multi-row scans or match badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {rows.length > 1 && (
                        <span className="font-display text-xs font-bold uppercase tracking-wider text-[#6B7280]">
                          Entry #{index + 1}
                        </span>
                      )}

                      {matchedCustomer ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] px-2.5 py-0.5 text-xs font-semibold text-[#15803D]">
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>Matched existing</span>
                          {matchedCustomer.name.trim().toLowerCase() !==
                            row.customerName.trim().toLowerCase() && (
                            <span className="font-normal opacity-80">
                              ({matchedCustomer.name})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-0.5 text-xs font-semibold text-[#B45309]">
                          <Plus className="h-3.5 w-3.5 shrink-0" />
                          <span>New customer</span>
                        </span>
                      )}
                    </div>

                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.rowId)}
                        aria-label="Remove row"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] hover:border-[#FECACA] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  {/* Customer Name */}
                  <div>
                    <label
                      htmlFor={nameFieldId}
                      className="block text-xs font-semibold text-[#111827] mb-1"
                    >
                      Customer Name
                    </label>
                    <input
                      id={nameFieldId}
                      type="text"
                      value={row.customerName}
                      onChange={(event) =>
                        updateRow(row.rowId, {
                          customerName: event.target.value,
                        })
                      }
                      placeholder="Enter customer name"
                      className={`w-full rounded-xl border px-3 py-2 text-sm text-[#111827] focus:outline-none focus:ring-2 ${
                        isNameEmpty
                          ? 'border-[#B91C1C] bg-[#FEF2F2]/40 focus:border-[#B91C1C] focus:ring-[#B91C1C]/15'
                          : 'border-[#E5E7EB] bg-white focus:border-[#0F5132] focus:ring-[#0F5132]/15'
                      }`}
                    />
                    {isNameEmpty && (
                      <p className="mt-1 text-xs text-[#B91C1C]">
                        Customer name is required to save this entry.
                      </p>
                    )}
                  </div>

                  {/* Items Summary */}
                  <div>
                    <label
                      htmlFor={itemsFieldId}
                      className="block text-xs font-semibold text-[#111827] mb-1"
                    >
                      Items Summary
                    </label>
                    <input
                      id={itemsFieldId}
                      type="text"
                      value={row.itemsSummary}
                      onChange={(event) =>
                        updateRow(row.rowId, {
                          itemsSummary: event.target.value,
                        })
                      }
                      placeholder="e.g. 2kg Atta, 1L Oil or Cash vasooli"
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
                    />
                  </div>

                  {/* 2-Column Numeric PKR Inputs */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor={totalFieldId}
                        className="block text-xs font-semibold text-[#111827] mb-1"
                      >
                        Total Bill (PKR)
                      </label>
                      <input
                        id={totalFieldId}
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={row.totalPurchaseInput}
                        onChange={(event) =>
                          updateRow(row.rowId, {
                            totalPurchaseInput: sanitizeNumericInput(
                              event.target.value,
                            ),
                          })
                        }
                        onBlur={() =>
                          updateRow(row.rowId, {
                            totalPurchaseInput: String(totalPurchasePkr),
                          })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-display text-sm font-semibold tabular-nums text-[#111827] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={cashFieldId}
                        className="block text-xs font-semibold text-[#111827] mb-1"
                      >
                        Cash Paid (PKR)
                      </label>
                      <input
                        id={cashFieldId}
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={row.cashPaidInput}
                        onChange={(event) =>
                          updateRow(row.rowId, {
                            cashPaidInput: sanitizeNumericInput(
                              event.target.value,
                            ),
                          })
                        }
                        onBlur={() =>
                          updateRow(row.rowId, {
                            cashPaidInput: String(cashPaidPkr),
                          })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-display text-sm font-semibold tabular-nums text-[#111827] focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
                      />
                    </div>
                  </div>

                  {/* Receipt-Style Live Calculation Summary */}
                  <div className="rounded-xl bg-[#F7F8F5] border border-[#E5E7EB] p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#6B7280]">
                        Net Udhaar Change
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-display text-sm font-bold tabular-nums ${
                            netUdhaarChange > 0
                              ? 'text-[#B91C1C]'
                              : 'text-[#15803D]'
                          }`}
                        >
                          {formatPkr(netUdhaarChange, { showSign: true })}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                            netUdhaarChange > 0
                              ? 'bg-[#FEF2F2] text-[#B91C1C]'
                              : 'bg-[#F0FDF4] text-[#15803D]'
                          }`}
                        >
                          {netUdhaarChange > 0
                            ? 'Udhaar Added'
                            : netUdhaarChange < 0
                              ? 'Payment Received'
                              : 'Settled'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#6B7280]">
                        Projected Balance
                      </span>
                      <div className="font-display text-sm font-bold tabular-nums flex items-center gap-1.5">
                        <span className="text-[#6B7280]">
                          {formatPkr(currentBalancePkr)}
                        </span>
                        <span className="text-[#6B7280]" aria-hidden="true">
                          &rarr;
                        </span>
                        <span
                          className={
                            projectedBalancePkr > 0
                              ? 'text-[#B91C1C]'
                              : 'text-[#15803D]'
                          }
                        >
                          {formatPkr(projectedBalancePkr)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Editable Polite Urdu WhatsApp Reminder */}
                  <div>
                    <label
                      htmlFor={reminderFieldId}
                      className="block text-xs font-semibold text-[#111827] mb-1"
                    >
                      Polite Urdu WhatsApp Reminder
                    </label>
                    <textarea
                      id={reminderFieldId}
                      rows={2}
                      value={row.politeUrduReminder}
                      onChange={(event) =>
                        updateRow(row.rowId, {
                          politeUrduReminder: event.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827] leading-relaxed focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15 resize-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 pt-3.5 pb-safe border-t border-[#E5E7EB] bg-white shrink-0">
          <button
            type="button"
            onClick={onDiscard}
            className="rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F7F8F5] text-[#111827] font-medium text-sm px-4 py-2.5 transition-colors cursor-pointer"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={hasInvalidRow}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F5132] hover:bg-[#0B3D26] active:bg-[#082E1C] disabled:opacity-45 disabled:cursor-not-allowed text-white font-display text-sm font-semibold px-5 py-2.5 transition-colors cursor-pointer"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{confirmButtonLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
