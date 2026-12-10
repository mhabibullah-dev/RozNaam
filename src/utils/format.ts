import type { Customer, TransactionType } from '../types/ledger';

const PKR_NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const PAKISTANI_HONORIFICS: ReadonlySet<string> = new Set([
  'bhai',
  'sb',
  'sahib',
  'ustad',
  'haji',
  'ji',
  'uncle',
  'sahab',
  'tailor',
]);

export function formatPkr(
  amount: number,
  options?: { showSign?: boolean }
): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;

  if (safeAmount === 0) {
    return 'Rs. 0';
  }

  const formattedMagnitude = PKR_NUMBER_FORMATTER.format(Math.abs(safeAmount));

  if (safeAmount < 0) {
    return `-Rs. ${formattedMagnitude}`;
  }

  if (options?.showSign) {
    return `+Rs. ${formattedMagnitude}`;
  }

  return `Rs. ${formattedMagnitude}`;
}

export function formatRelativeDate(
  isoTimestamp: string,
  now: Date = new Date()
): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfTarget = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfTarget.getTime()) / 86_400_000
  );

  if (diffDays === 0) {
    const formattedTime = date
      .toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      .replace(/\s+/g, ' ')
      .trim();
    return `Today, ${formattedTime}`;
  }

  if (diffDays === 1) {
    return 'Yesterday';
  }

  const monthName = SHORT_MONTH_NAMES[date.getMonth()] ?? '';
  return `${date.getDate()} ${monthName}`;
}

export function normalizeCustomerId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return slug || 'customer';
}

export function normalizePakistaniPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return '';
  }

  if (digits.startsWith('0092') && digits.length >= 13) {
    return digits.slice(2);
  }

  if (digits.startsWith('03') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }

  if (digits.startsWith('3') && digits.length === 10) {
    return `92${digits}`;
  }

  return digits;
}

export function inferTransactionType(
  totalPurchasePkr: number,
  cashPaidPkr: number
): TransactionType {
  const purchase = Number.isFinite(totalPurchasePkr)
    ? Math.max(0, totalPurchasePkr)
    : 0;
  const paid = Number.isFinite(cashPaidPkr) ? Math.max(0, cashPaidPkr) : 0;

  if (purchase > 0 && paid > 0) {
    return 'MIXED';
  }

  if (purchase === 0 && paid > 0) {
    return 'PAYMENT_RECEIVED';
  }

  return 'UDHAAR_ADDED';
}

export function normalizeTransactionType(
  raw: unknown,
  totalPurchasePkr: number,
  cashPaidPkr: number
): TransactionType {
  const purchase = Number.isFinite(totalPurchasePkr)
    ? Math.max(0, totalPurchasePkr)
    : 0;
  const paid = Number.isFinite(cashPaidPkr) ? Math.max(0, cashPaidPkr) : 0;

  if (purchase > 0 || paid > 0) {
    return inferTransactionType(purchase, paid);
  }

  if (typeof raw === 'string') {
    const normalized = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (
      normalized === 'UDHAAR_ADDED' ||
      normalized === 'PAYMENT_RECEIVED' ||
      normalized === 'MIXED'
    ) {
      return normalized;
    }
  }

  return 'UDHAAR_ADDED';
}

function extractCoreNameTokens(name: string): string[] {
  return name
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9\u0600-\u06FF]+/)
    .filter((token) => token.length > 0 && !PAKISTANI_HONORIFICS.has(token));
}

export function findMatchingCustomer(
  customers: readonly Customer[],
  spokenName: string
): Customer | null {
  const trimmed = spokenName.trim();
  if (!trimmed || customers.length === 0) {
    return null;
  }

  const queryLower = trimmed.toLowerCase();
  const exactMatch = customers.find(
    (customer) => customer.name.trim().toLowerCase() === queryLower
  );
  if (exactMatch) {
    return exactMatch;
  }

  const querySlug = normalizeCustomerId(trimmed);
  const slugMatch = customers.find(
    (customer) =>
      normalizeCustomerId(customer.name) === querySlug ||
      customer.id === querySlug
  );
  if (slugMatch) {
    return slugMatch;
  }

  const queryTokens = extractCoreNameTokens(trimmed);
  if (queryTokens.length === 0) {
    return null;
  }

  const queryCoreKey = queryTokens.join(' ');
  const exactCoreMatch = customers.find((customer) => {
    const candidateTokens = extractCoreNameTokens(customer.name);
    return (
      candidateTokens.length > 0 && candidateTokens.join(' ') === queryCoreKey
    );
  });
  if (exactCoreMatch) {
    return exactCoreMatch;
  }

  const queryTokenSet = new Set(queryTokens);
  let bestCandidate: Customer | null = null;
  let bestScore = 0;

  for (const customer of customers) {
    const candidateTokens = extractCoreNameTokens(customer.name);
    if (candidateTokens.length === 0) {
      continue;
    }

    let overlapCount = 0;
    for (const token of candidateTokens) {
      if (token.length >= 2 && queryTokenSet.has(token)) {
        overlapCount += 1;
      }
    }

    if (overlapCount === 0) {
      continue;
    }

    const unionSize = new Set([...queryTokens, ...candidateTokens]).size;
    const score = overlapCount / unionSize;

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = customer;
    }
  }

  return bestCandidate;
}

export function buildDefaultUrduReminder(
  customerName: string,
  balancePkr: number
): string {
  const displayName = customerName.trim() || 'Mohtaram';
  const safeBalance = Number.isFinite(balancePkr) ? Math.round(balancePkr) : 0;

  if (safeBalance > 0) {
    return `Assalam-o-Alaikum ${displayName}, umeed hai aap khairiyat se honge. Aap ke khate mein ${formatPkr(safeBalance)} baqi hain. Meherbani farma kar sahulat ke mutabiq adaigi kar dein. Shukriya! - RozNaam`;
  }

  if (safeBalance < 0) {
    return `Assalam-o-Alaikum ${displayName}, aap ke khate mein ${formatPkr(Math.abs(safeBalance))} advance jama hai. Bohat shukriya! - RozNaam`;
  }

  return `Assalam-o-Alaikum ${displayName}, aap ka khata mukammal saaf hai (${formatPkr(0)} baqi). Adaigi ka bohat shukriya! - RozNaam`;
}

export function buildWhatsAppUrl(
  customer: Customer,
  customMessage?: string
): string {
  const message =
    customMessage && customMessage.trim().length > 0
      ? customMessage.trim()
      : buildDefaultUrduReminder(customer.name, customer.balancePkr);
  const encodedMessage = encodeURIComponent(message);
  const cleanPhone = normalizePakistaniPhone(customer.phone);

  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encodedMessage}`;
  }

  return `https://wa.me/?text=${encodedMessage}`;
}
