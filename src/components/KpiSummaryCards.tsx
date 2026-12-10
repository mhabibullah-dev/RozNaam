import { formatPkr } from '../utils/format';

export interface KpiSummaryCardsProps {
  totalReceivableUdhaar: number;
  todaysCashCollected: number;
  dueCustomerCount: number;
  settledCustomerCount: number;
  compact?: boolean;
}

export function KpiSummaryCards({
  totalReceivableUdhaar,
  todaysCashCollected,
  dueCustomerCount,
  settledCustomerCount,
  compact = false,
}: KpiSummaryCardsProps) {
  const cardPadding = compact ? 'p-3' : 'p-4';
  const figureSize = compact
    ? 'text-[1.125rem] min-[400px]:text-xl'
    : 'text-xl min-[840px]:text-[1.375rem]';

  return (
    <section
      aria-label="Ledger summary"
      className="grid grid-cols-2 gap-3"
    >
      {/* Card 1: Total Receivable Udhaar */}
      <div
        className={`min-w-0 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] ${cardPadding}`}
      >
        <div className="flex items-start justify-between gap-1.5">
          <p
            title="Total Receivable Udhaar"
            className="min-w-0 truncate text-xs font-medium text-[#6B7280]"
          >
            Total Receivable Udhaar
          </p>
        </div>

        <p
          className={`mt-1.5 truncate font-display font-extrabold tracking-tight text-[#B91C1C] tabular-nums ${figureSize}`}
        >
          {formatPkr(totalReceivableUdhaar)}
        </p>

        <div className="mt-2 flex items-center">
          <span className="inline-flex items-center rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C] tabular-nums">
            {dueCustomerCount} due
          </span>
        </div>
      </div>

      {/* Card 2: Today's Cash Collected */}
      <div
        className={`min-w-0 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] ${cardPadding}`}
      >
        <div className="flex items-start justify-between gap-1.5">
          <p
            title="Today's Cash Collected"
            className="min-w-0 truncate text-xs font-medium text-[#6B7280]"
          >
            Today&apos;s Cash Collected
          </p>
        </div>

        <p
          className={`mt-1.5 truncate font-display font-extrabold tracking-tight text-[#15803D] tabular-nums ${figureSize}`}
        >
          {formatPkr(todaysCashCollected)}
        </p>

        <div className="mt-2 flex items-center">
          <span className="inline-flex items-center rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-semibold text-[#15803D] tabular-nums">
            {settledCustomerCount} settled
          </span>
        </div>
      </div>
    </section>
  );
}
