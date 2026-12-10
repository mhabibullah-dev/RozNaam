import { MessageCircle } from 'lucide-react';
import type { Customer } from '../types/ledger';
import {
  buildWhatsAppUrl,
  formatPkr,
  formatRelativeDate,
  normalizePakistaniPhone,
} from '../utils/format';

export interface CustomerListRowProps {
  customer: Customer;
  isSelected?: boolean;
  onSelect: (customerId: string) => void;
}

function getCustomerInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);

  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? '';
    const second = parts[1]?.[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }

  if (parts.length === 1 && parts[0]) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return 'BK';
}

function formatDisplayPhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return '';
  }

  const normalized = normalizePakistaniPhone(trimmed);
  if (normalized.startsWith('92') && normalized.length === 12) {
    return `0${normalized.slice(2, 5)}-${normalized.slice(5)}`;
  }

  return trimmed;
}

export function CustomerListRow({
  customer,
  isSelected = false,
  onSelect,
}: CustomerListRowProps) {
  const isDue = customer.balancePkr > 0;
  const isSettled = customer.balancePkr === 0;
  const isAdvance = customer.balancePkr < 0;

  const initials = getCustomerInitials(customer.name);
  const relativeDate = formatRelativeDate(customer.lastUpdated);
  const displayPhone = formatDisplayPhone(customer.phone);

  const initialsBadgeClasses = isSelected
    ? 'bg-[#FFFFFF] text-[#0F5132] border border-[#0F5132]/20'
    : isSettled
      ? 'bg-[#F0FDF4] text-[#15803D]'
      : 'bg-[#E8F5EE] text-[#0F5132]';

  return (
    <div
      className={`group flex items-center gap-1.5 rounded-xl border transition-colors ${
        isSelected
          ? 'border-[#0F5132] bg-[#E8F5EE]'
          : 'border-[#E5E7EB] bg-[#FFFFFF] hover:border-[#D1D5DB] hover:bg-[#FAFBF9]'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(customer.id)}
        aria-pressed={isSelected}
        className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F5132]"
      >
        {/* Left: Initials badge + Customer name & metadata */}
        <div className="flex min-w-0 items-center gap-3">
          <div
            aria-hidden="true"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold tracking-wide ${initialsBadgeClasses}`}
          >
            {initials}
          </div>

          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-tight text-[#111827]">
              {customer.name}
            </p>
            <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#6B7280]">
              {relativeDate && <span className="shrink-0">{relativeDate}</span>}
              {relativeDate && displayPhone && (
                <span aria-hidden="true" className="text-[#D1D5DB]">
                  ·
                </span>
              )}
              {displayPhone && (
                <span className="truncate tabular-nums">{displayPhone}</span>
              )}
            </p>
          </div>
        </div>

        {/* Right: Tabular PKR balance badge */}
        <div className="shrink-0 text-right">
          {isDue && (
            <span className="inline-flex items-center rounded-lg bg-[#FEF2F2] px-2.5 py-1 font-display text-sm font-bold text-[#B91C1C] tabular-nums whitespace-nowrap">
              {formatPkr(customer.balancePkr)}
            </span>
          )}

          {isSettled && (
            <span className="inline-flex flex-col items-end rounded-lg bg-[#F0FDF4] px-2.5 py-1 text-[#15803D]">
              <span className="font-display text-xs font-bold leading-tight tabular-nums whitespace-nowrap">
                {formatPkr(0)}
              </span>
              <span className="text-[10px] font-semibold leading-tight">
                Settled
              </span>
            </span>
          )}

          {isAdvance && (
            <span className="inline-flex flex-col items-end rounded-lg bg-[#E8F5EE] px-2.5 py-1 text-[#0F5132]">
              <span className="font-display text-xs font-bold leading-tight tabular-nums whitespace-nowrap">
                {formatPkr(Math.abs(customer.balancePkr))}
              </span>
              <span className="text-[10px] font-semibold leading-tight">
                Advance
              </span>
            </span>
          )}
        </div>
      </button>

      {/* 1-tap WhatsApp reminder button for customers with udhaar due */}
      {isDue && (
        <div className="pr-3">
          <a
            href={buildWhatsAppUrl(customer)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Send WhatsApp reminder to ${customer.name}`}
            title={`Send WhatsApp reminder to ${customer.name}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#15803D] transition-colors hover:border-[#15803D]/40 hover:bg-[#F0FDF4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}
