import type {
  ApiSettings,
  Customer,
  LedgerState,
  Transaction,
  TransactionSource,
} from '../types/ledger';
import {
  buildDefaultUrduReminder,
  normalizePakistaniPhone,
  normalizeTransactionType,
} from '../utils/format';

export const CUSTOMERS_STORAGE_KEY = 'roznaam_customers_v1';
export const TRANSACTIONS_STORAGE_KEY = 'roznaam_transactions_v1';
export const SETTINGS_STORAGE_KEY = 'roznaam_settings_v1';

const DEFAULT_API_SETTINGS: ApiSettings = {
  apiKey: '',
  useProxy: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) {
    return storage;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }

  return null;
}

function parseTransactionSource(value: unknown): TransactionSource {
  if (
    value === 'voice' ||
    value === 'register_scan' ||
    value === 'text' ||
    value === 'manual'
  ) {
    return value;
  }
  return 'manual';
}

function parseCustomer(value: unknown): Customer | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, phone, balancePkr, lastUpdated } = value;
  if (
    typeof id !== 'string' ||
    id.trim().length === 0 ||
    typeof name !== 'string' ||
    name.trim().length === 0 ||
    typeof balancePkr !== 'number' ||
    !Number.isFinite(balancePkr) ||
    typeof lastUpdated !== 'string'
  ) {
    return null;
  }

  return {
    id: id.trim(),
    name: name.trim(),
    phone: typeof phone === 'string' ? normalizePakistaniPhone(phone) : '',
    balancePkr: Math.round(balancePkr),
    lastUpdated,
  };
}

function parseTransaction(value: unknown): Transaction | null {
  if (!isRecord(value)) {
    return null;
  }

  const {
    id,
    customerId,
    customerName,
    source,
    itemsSummary,
    totalPurchasePkr,
    cashPaidPkr,
    transactionType,
    politeUrduReminder,
    timestamp,
  } = value;

  if (
    typeof id !== 'string' ||
    id.trim().length === 0 ||
    typeof customerId !== 'string' ||
    customerId.trim().length === 0 ||
    typeof customerName !== 'string' ||
    customerName.trim().length === 0 ||
    typeof totalPurchasePkr !== 'number' ||
    !Number.isFinite(totalPurchasePkr) ||
    typeof cashPaidPkr !== 'number' ||
    !Number.isFinite(cashPaidPkr) ||
    typeof timestamp !== 'string'
  ) {
    return null;
  }

  const safePurchase = Math.max(0, Math.round(totalPurchasePkr));
  const safePaid = Math.max(0, Math.round(cashPaidPkr));
  const netUdhaarChange = safePurchase - safePaid;
  const normalizedType = normalizeTransactionType(
    transactionType,
    safePurchase,
    safePaid
  );

  return {
    id: id.trim(),
    customerId: customerId.trim(),
    customerName: customerName.trim(),
    source: parseTransactionSource(source),
    itemsSummary:
      typeof itemsSummary === 'string' && itemsSummary.trim().length > 0
        ? itemsSummary.trim()
        : 'Khata entry',
    totalPurchasePkr: safePurchase,
    cashPaidPkr: safePaid,
    netUdhaarChange,
    transactionType: normalizedType,
    politeUrduReminder:
      typeof politeUrduReminder === 'string' ? politeUrduReminder : '',
    timestamp,
  };
}

function daysAgoAt(
  reference: Date,
  daysAgo: number,
  hours: number,
  minutes: number
): string {
  return new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() - daysAgo,
    hours,
    minutes,
    0,
    0
  ).toISOString();
}

export function createSeedData(now: Date = new Date()): LedgerState {
  const reference = new Date(now.getTime());
  const startOfToday = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate(),
    0,
    0,
    0,
    0
  );

  // Keep Haji Rasheed's vasooli strictly on today's local calendar day and <= now
  const todayTxnMs = Math.min(
    reference.getTime(),
    Math.max(startOfToday.getTime(), reference.getTime() - 30 * 60_000)
  );
  const hajiTimestamp = new Date(todayTxnMs).toISOString();
  const tariqTimestamp = daysAgoAt(reference, 1, 16, 45);
  const aslamRecentTimestamp = daysAgoAt(reference, 1, 11, 20);
  const aslamOlderTimestamp = daysAgoAt(reference, 2, 18, 10);
  const bilalTimestamp = daysAgoAt(reference, 2, 14, 30);

  const customers: Customer[] = [
    {
      id: 'haji_rasheed',
      name: 'Haji Rasheed',
      phone: '923459990011',
      balancePkr: 0,
      lastUpdated: hajiTimestamp,
    },
    {
      id: 'tariq_bhai',
      name: 'Tariq Bhai',
      phone: '923001112233',
      balancePkr: 1500,
      lastUpdated: tariqTimestamp,
    },
    {
      id: 'ustad_aslam',
      name: 'Ustad Aslam',
      phone: '923214445566',
      balancePkr: 2850,
      lastUpdated: aslamRecentTimestamp,
    },
    {
      id: 'bilal_tailor',
      name: 'Bilal Tailor',
      phone: '923337778899',
      balancePkr: 650,
      lastUpdated: bilalTimestamp,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'seed_txn_haji_1',
      customerId: 'haji_rasheed',
      customerName: 'Haji Rasheed',
      source: 'manual',
      itemsSummary: 'Pichla udhaar cash vasooli',
      totalPurchasePkr: 0,
      cashPaidPkr: 1200,
      netUdhaarChange: -1200,
      transactionType: 'PAYMENT_RECEIVED',
      politeUrduReminder: buildDefaultUrduReminder('Haji Rasheed', 0),
      timestamp: hajiTimestamp,
    },
    {
      id: 'seed_txn_tariq_1',
      customerId: 'tariq_bhai',
      customerName: 'Tariq Bhai',
      source: 'voice',
      itemsSummary: 'Atta 10kg, Sugar 2kg, Tapal Tea',
      totalPurchasePkr: 1500,
      cashPaidPkr: 0,
      netUdhaarChange: 1500,
      transactionType: 'UDHAAR_ADDED',
      politeUrduReminder: buildDefaultUrduReminder('Tariq Bhai', 1500),
      timestamp: tariqTimestamp,
    },
    {
      id: 'seed_txn_aslam_2',
      customerId: 'ustad_aslam',
      customerName: 'Ustad Aslam',
      source: 'voice',
      itemsSummary: 'Fresh Milk 2L, Bread',
      totalPurchasePkr: 500,
      cashPaidPkr: 0,
      netUdhaarChange: 500,
      transactionType: 'UDHAAR_ADDED',
      politeUrduReminder: buildDefaultUrduReminder('Ustad Aslam', 2850),
      timestamp: aslamRecentTimestamp,
    },
    {
      id: 'seed_txn_aslam_1',
      customerId: 'ustad_aslam',
      customerName: 'Ustad Aslam',
      source: 'register_scan',
      itemsSummary: 'Cooking Oil 5L, Daal Chana',
      totalPurchasePkr: 2350,
      cashPaidPkr: 0,
      netUdhaarChange: 2350,
      transactionType: 'UDHAAR_ADDED',
      politeUrduReminder: buildDefaultUrduReminder('Ustad Aslam', 2350),
      timestamp: aslamOlderTimestamp,
    },
    {
      id: 'seed_txn_bilal_1',
      customerId: 'bilal_tailor',
      customerName: 'Bilal Tailor',
      source: 'text',
      itemsSummary: 'Cold drinks, Biscuits, Tea bags',
      totalPurchasePkr: 1150,
      cashPaidPkr: 500,
      netUdhaarChange: 650,
      transactionType: 'MIXED',
      politeUrduReminder: buildDefaultUrduReminder('Bilal Tailor', 650),
      timestamp: bilalTimestamp,
    },
  ];

  return { customers, transactions };
}

export function saveLedgerState(
  customers: Customer[],
  transactions: Transaction[],
  storage?: Storage
): void {
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }

  try {
    target.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
    target.setItem(TRANSACTIONS_STORAGE_KEY, JSON.stringify(transactions));
  } catch {
    // Ignore storage quota / privacy mode write errors gracefully
  }
}

export function loadLedgerState(storage?: Storage): LedgerState {
  const target = resolveStorage(storage);
  if (!target) {
    return createSeedData();
  }

  try {
    const rawCustomers = target.getItem(CUSTOMERS_STORAGE_KEY);

    if (rawCustomers === null) {
      const seed = createSeedData();
      saveLedgerState(seed.customers, seed.transactions, target);
      return seed;
    }

    const parsedCustomersJson: unknown = JSON.parse(rawCustomers);
    if (!Array.isArray(parsedCustomersJson)) {
      const seed = createSeedData();
      saveLedgerState(seed.customers, seed.transactions, target);
      return seed;
    }

    const customers: Customer[] = [];
    for (const entry of parsedCustomersJson) {
      const customer = parseCustomer(entry);
      if (customer) {
        customers.push(customer);
      }
    }

    const rawTransactions = target.getItem(TRANSACTIONS_STORAGE_KEY);
    const transactions: Transaction[] = [];

    if (rawTransactions !== null) {
      try {
        const parsedTransactionsJson: unknown = JSON.parse(rawTransactions);
        if (Array.isArray(parsedTransactionsJson)) {
          for (const entry of parsedTransactionsJson) {
            const transaction = parseTransaction(entry);
            if (transaction) {
              transactions.push(transaction);
            }
          }
        }
      } catch {
        // Keep parsed customers even if transactions key was corrupted
      }
    }

    return { customers, transactions };
  } catch {
    const seed = createSeedData();
    saveLedgerState(seed.customers, seed.transactions, target);
    return seed;
  }
}

export function resetLedgerToDemo(storage?: Storage): LedgerState {
  const seed = createSeedData();
  saveLedgerState(seed.customers, seed.transactions, storage);
  return seed;
}

export function loadApiSettings(storage?: Storage): ApiSettings {
  const target = resolveStorage(storage);
  if (!target) {
    return { ...DEFAULT_API_SETTINGS };
  }

  try {
    const rawSettings = target.getItem(SETTINGS_STORAGE_KEY);
    if (rawSettings === null) {
      return { ...DEFAULT_API_SETTINGS };
    }

    const parsed: unknown = JSON.parse(rawSettings);
    if (!isRecord(parsed)) {
      return { ...DEFAULT_API_SETTINGS };
    }

    const apiKey =
      typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
    const useProxy =
      typeof parsed.useProxy === 'boolean'
        ? parsed.useProxy
        : DEFAULT_API_SETTINGS.useProxy;

    return { apiKey, useProxy };
  } catch {
    return { ...DEFAULT_API_SETTINGS };
  }
}

export function saveApiSettings(
  settings: ApiSettings,
  storage?: Storage
): void {
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }

  try {
    const sanitized: ApiSettings = {
      apiKey: settings.apiKey.trim(),
      useProxy: Boolean(settings.useProxy),
    };
    target.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage write errors gracefully
  }
}
