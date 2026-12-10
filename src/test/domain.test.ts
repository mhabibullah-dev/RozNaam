import { beforeEach, describe, expect, it } from 'vitest';
import type { Customer, LedgerState, ParsedTransactionDraft } from '../types/ledger';
import {
  buildWhatsAppUrl,
  findMatchingCustomer,
  formatPkr,
  normalizeCustomerId,
  normalizePakistaniPhone,
} from '../utils/format';
import {
  CUSTOMERS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  TRANSACTIONS_STORAGE_KEY,
  createSeedData,
  loadApiSettings,
  loadLedgerState,
  resetLedgerToDemo,
  saveApiSettings,
  saveLedgerState,
} from '../services/storageService';
import { applyDraftsToLedger } from '../hooks/useLedger';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
  };
}

describe('formatPkr', () => {
  it('formats zero, positive, and negative PKR amounts with thousands separators', () => {
    expect(formatPkr(0)).toBe('Rs. 0');
    expect(formatPkr(500)).toBe('Rs. 500');
    expect(formatPkr(1890)).toBe('Rs. 1,890');
    expect(formatPkr(125000)).toBe('Rs. 125,000');
    expect(formatPkr(-1000)).toBe('-Rs. 1,000');
    expect(formatPkr(-390)).toBe('-Rs. 390');
  });

  it('supports explicit plus sign when showSign is true', () => {
    expect(formatPkr(390, { showSign: true })).toBe('+Rs. 390');
    expect(formatPkr(1890, { showSign: true })).toBe('+Rs. 1,890');
    expect(formatPkr(-500, { showSign: true })).toBe('-Rs. 500');
    expect(formatPkr(0, { showSign: true })).toBe('Rs. 0');
  });

  it('rounds fractional values and safely handles non-finite numbers', () => {
    expect(formatPkr(1890.6)).toBe('Rs. 1,891');
    expect(formatPkr(Number.NaN)).toBe('Rs. 0');
    expect(formatPkr(Number.POSITIVE_INFINITY)).toBe('Rs. 0');
  });
});

describe('normalizeCustomerId & normalizePakistaniPhone', () => {
  it('normalizes customer names into stable lowercase snake_case IDs', () => {
    expect(normalizeCustomerId('Tariq Bhai')).toBe('tariq_bhai');
    expect(normalizeCustomerId('  Ustad   Aslam!! ')).toBe('ustad_aslam');
    expect(normalizeCustomerId('Bilal-Tailor #2')).toBe('bilal_tailor_2');
    expect(normalizeCustomerId('   ---  ')).toBe('customer');
  });

  it('normalizes Pakistani mobile numbers into 923XXXXXXXXX format', () => {
    expect(normalizePakistaniPhone('0300-1112233')).toBe('923001112233');
    expect(normalizePakistaniPhone('+923214445566')).toBe('923214445566');
    expect(normalizePakistaniPhone('3337778899')).toBe('923337778899');
    expect(normalizePakistaniPhone('0092 345 9990011')).toBe('923459990011');
    expect(normalizePakistaniPhone('')).toBe('');
    expect(normalizePakistaniPhone('---')).toBe('');
  });
});

describe('findMatchingCustomer', () => {
  const seedCustomers: Customer[] = createSeedData(new Date('2026-04-10T12:00:00Z')).customers;

  it('matches exact and case-insensitive customer names', () => {
    expect(findMatchingCustomer(seedCustomers, 'Tariq Bhai')?.id).toBe('tariq_bhai');
    expect(findMatchingCustomer(seedCustomers, 'tariq bhai')?.id).toBe('tariq_bhai');
    expect(findMatchingCustomer(seedCustomers, '  USTAD ASLAM  ')?.id).toBe('ustad_aslam');
  });

  it('strips Pakistani honorifics when matching spoken or written names', () => {
    expect(findMatchingCustomer(seedCustomers, 'Tariq')?.id).toBe('tariq_bhai');
    expect(findMatchingCustomer(seedCustomers, 'Tariq sb')?.id).toBe('tariq_bhai');
    expect(findMatchingCustomer(seedCustomers, 'Tariq Sahib')?.id).toBe('tariq_bhai');
    expect(findMatchingCustomer(seedCustomers, 'Aslam')?.id).toBe('ustad_aslam');
    expect(findMatchingCustomer(seedCustomers, 'Aslam Bhai')?.id).toBe('ustad_aslam');
    expect(findMatchingCustomer(seedCustomers, 'Bilal')?.id).toBe('bilal_tailor');
  });

  it('returns null for unknown, empty, or honorific-only queries', () => {
    expect(findMatchingCustomer(seedCustomers, 'Kamran Bakery')).toBeNull();
    expect(findMatchingCustomer(seedCustomers, '')).toBeNull();
    expect(findMatchingCustomer(seedCustomers, 'Bhai')).toBeNull();
  });
});

describe('buildWhatsAppUrl', () => {
  const tariq: Customer = {
    id: 'tariq_bhai',
    name: 'Tariq Bhai',
    phone: '0300-1112233',
    balancePkr: 1500,
    lastUpdated: '2026-04-10T10:00:00.000Z',
  };

  it('builds a valid wa.me deep link with normalized Pakistani phone and polite Urdu balance text', () => {
    const url = buildWhatsAppUrl(tariq);
    expect(url.startsWith('https://wa.me/923001112233?text=')).toBe(true);

    const decodedText = decodeURIComponent(url.split('?text=')[1] ?? '');
    expect(decodedText).toContain('Assalam-o-Alaikum Tariq Bhai');
    expect(decodedText).toContain('Rs. 1,500');
    expect(decodedText).toContain('RozNaam');
  });

  it('falls back to https://wa.me/?text=... when customer phone is empty', () => {
    const noPhoneCustomer: Customer = {
      ...tariq,
      phone: '',
      balancePkr: 0,
    };

    const url = buildWhatsAppUrl(noPhoneCustomer);
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);

    const decodedText = decodeURIComponent(url.split('?text=')[1] ?? '');
    expect(decodedText).toContain('Rs. 0');
  });

  it('uses custom reminder message when provided', () => {
    const custom = 'Assalam-o-Alaikum Tariq Bhai, meherbani farma kar Rs. 1,890 jama karwa dein.';
    const url = buildWhatsAppUrl(tariq, custom);
    expect(url).toBe(`https://wa.me/923001112233?text=${encodeURIComponent(custom)}`);
  });
});

describe('storageService', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
  });

  it('uses versioned RozNaam localStorage keys', () => {
    expect(CUSTOMERS_STORAGE_KEY).toBe('roznaam_customers_v1');
    expect(TRANSACTIONS_STORAGE_KEY).toBe('roznaam_transactions_v1');
    expect(SETTINGS_STORAGE_KEY).toBe('roznaam_settings_v1');
  });

  it('createSeedData totals Rs. 5,000 receivable udhaar and Rs. 1,200 today cash collected', () => {
    const fixedNow = new Date(2026, 3, 10, 14, 30, 0);
    const seed = createSeedData(fixedNow);

    const totalReceivableUdhaar = seed.customers.reduce(
      (sum, customer) => (customer.balancePkr > 0 ? sum + customer.balancePkr : sum),
      0,
    );
    expect(totalReceivableUdhaar).toBe(5000);

    const todaysCashCollected = seed.transactions.reduce((sum, txn) => {
      const txnDate = new Date(txn.timestamp);
      const isToday =
        txnDate.getFullYear() === fixedNow.getFullYear() &&
        txnDate.getMonth() === fixedNow.getMonth() &&
        txnDate.getDate() === fixedNow.getDate();
      return isToday && txn.cashPaidPkr > 0 ? sum + txn.cashPaidPkr : sum;
    }, 0);
    expect(todaysCashCollected).toBe(1200);
  });

  it('loadLedgerState seeds only when absent and preserves saved state on subsequent loads', () => {
    expect(memoryStorage.getItem(CUSTOMERS_STORAGE_KEY)).toBeNull();

    const firstLoad = loadLedgerState(memoryStorage);
    expect(firstLoad.customers).toHaveLength(4);
    expect(memoryStorage.getItem(CUSTOMERS_STORAGE_KEY)).not.toBeNull();

    const customCustomers: Customer[] = [
      {
        id: 'nadeem_milk',
        name: 'Nadeem Milk',
        phone: '923015556677',
        balancePkr: 950,
        lastUpdated: '2026-04-10T09:00:00.000Z',
      },
    ];
    saveLedgerState(customCustomers, [], memoryStorage);

    const secondLoad = loadLedgerState(memoryStorage);
    expect(secondLoad.customers).toHaveLength(1);
    expect(secondLoad.customers[0]?.name).toBe('Nadeem Milk');
    expect(secondLoad.customers[0]?.balancePkr).toBe(950);
    expect(secondLoad.transactions).toHaveLength(0);
  });

  it('resetLedgerToDemo restores fresh seed data over modified storage', () => {
    saveLedgerState([], [], memoryStorage);
    expect(loadLedgerState(memoryStorage).customers).toHaveLength(0);

    const resetState = resetLedgerToDemo(memoryStorage);
    expect(resetState.customers).toHaveLength(4);
    expect(resetState.transactions).toHaveLength(5);

    const reloaded = loadLedgerState(memoryStorage);
    expect(reloaded.customers).toHaveLength(4);
    expect(memoryStorage.getItem(TRANSACTIONS_STORAGE_KEY)).not.toBeNull();
  });

  it('loads default API settings and persists updates cleanly', () => {
    expect(loadApiSettings(memoryStorage)).toEqual({ apiKey: '', useProxy: true });

    saveApiSettings({ apiKey: '  AIzaSyTestKey123  ', useProxy: false }, memoryStorage);
    expect(loadApiSettings(memoryStorage)).toEqual({
      apiKey: 'AIzaSyTestKey123',
      useProxy: false,
    });
  });
});

describe('applyDraftsToLedger', () => {
  const fixedNow = new Date('2026-04-10T15:00:00.000Z');
  let baseState: LedgerState;

  beforeEach(() => {
    baseState = createSeedData(fixedNow);
  });

  it('applies UDHAAR_ADDED draft to an existing customer without mutating input state', () => {
    const draft: ParsedTransactionDraft = {
      customerName: 'Tariq Bhai',
      matchedExistingCustomer: true,
      itemsSummary: '10kg Atta',
      totalPurchasePkr: 1400,
      cashPaidPkr: 0,
      netUdhaarChange: 1400,
      transactionType: 'UDHAAR_ADDED',
      politeUrduReminder: 'Assalam-o-Alaikum Tariq Bhai, 10kg Atta darj ho gaya.',
    };

    const { nextState, createdTransactions } = applyDraftsToLedger(
      baseState,
      [draft],
      'voice',
      fixedNow,
    );

    expect(createdTransactions).toHaveLength(1);
    expect(createdTransactions[0]?.transactionType).toBe('UDHAAR_ADDED');
    expect(createdTransactions[0]?.netUdhaarChange).toBe(1400);
    expect(createdTransactions[0]?.source).toBe('voice');

    const updatedTariq = nextState.customers.find((c) => c.id === 'tariq_bhai');
    expect(updatedTariq?.balancePkr).toBe(2900);

    // Original state remains untouched (immutability)
    const originalTariq = baseState.customers.find((c) => c.id === 'tariq_bhai');
    expect(originalTariq?.balancePkr).toBe(1500);
  });

  it('applies PAYMENT_RECEIVED draft reducing outstanding udhaar', () => {
    const draft: ParsedTransactionDraft = {
      customerName: 'Ustad Aslam',
      matchedExistingCustomer: true,
      itemsSummary: 'Cash vasooli',
      totalPurchasePkr: 0,
      cashPaidPkr: 1000,
      netUdhaarChange: -1000,
      transactionType: 'PAYMENT_RECEIVED',
      politeUrduReminder: '',
    };

    const { nextState, createdTransactions } = applyDraftsToLedger(
      baseState,
      [draft],
      'text',
      fixedNow,
    );

    expect(createdTransactions).toHaveLength(1);
    expect(createdTransactions[0]?.transactionType).toBe('PAYMENT_RECEIVED');
    expect(createdTransactions[0]?.netUdhaarChange).toBe(-1000);
    expect(createdTransactions[0]?.politeUrduReminder).toContain('Rs. 1,850');

    const updatedAslam = nextState.customers.find((c) => c.id === 'ustad_aslam');
    expect(updatedAslam?.balancePkr).toBe(1850);
  });

  it('applies MIXED partial payment (890 bill - 500 cash = +390 net udhaar)', () => {
    const draft: ParsedTransactionDraft = {
      customerName: 'Tariq sb',
      matchedExistingCustomer: true,
      itemsSummary: '2kg Cheeni, 1kg Ghee',
      totalPurchasePkr: 890,
      cashPaidPkr: 500,
      netUdhaarChange: 9999, // intentionally wrong to verify recomputation
      transactionType: 'UDHAAR_ADDED', // intentionally wrong to verify normalization
      politeUrduReminder: 'Assalam-o-Alaikum Tariq Bhai, hisab update ho gaya.',
    };

    const { nextState, createdTransactions } = applyDraftsToLedger(
      baseState,
      [draft],
      'voice',
      fixedNow,
    );

    expect(createdTransactions).toHaveLength(1);
    expect(createdTransactions[0]?.customerId).toBe('tariq_bhai');
    expect(createdTransactions[0]?.customerName).toBe('Tariq Bhai');
    expect(createdTransactions[0]?.netUdhaarChange).toBe(390);
    expect(createdTransactions[0]?.transactionType).toBe('MIXED');

    const updatedTariq = nextState.customers.find((c) => c.id === 'tariq_bhai');
    expect(updatedTariq?.balancePkr).toBe(1890);
  });

  it('applies multi-row batch paper register scan updating existing and creating new customers', () => {
    const batchDrafts: ParsedTransactionDraft[] = [
      {
        customerName: 'Aslam',
        matchedExistingCustomer: true,
        itemsSummary: '5kg Chawal',
        totalPurchasePkr: 1500,
        cashPaidPkr: 500,
        netUdhaarChange: 1000,
        transactionType: 'MIXED',
        politeUrduReminder: '',
      },
      {
        customerName: 'Kamran Bakery',
        matchedExistingCustomer: false,
        itemsSummary: '10kg Maida, 2L Oil',
        totalPurchasePkr: 3200,
        cashPaidPkr: 0,
        netUdhaarChange: 3200,
        transactionType: 'UDHAAR_ADDED',
        politeUrduReminder: '',
      },
    ];

    const { nextState, createdTransactions } = applyDraftsToLedger(
      baseState,
      batchDrafts,
      'register_scan',
      fixedNow,
    );

    expect(createdTransactions).toHaveLength(2);
    expect(createdTransactions.every((t) => t.source === 'register_scan')).toBe(true);
    expect(nextState.customers).toHaveLength(5);

    const updatedAslam = nextState.customers.find((c) => c.id === 'ustad_aslam');
    expect(updatedAslam?.balancePkr).toBe(3850);

    const createdKamran = nextState.customers.find((c) => c.id === 'kamran_bakery');
    expect(createdKamran).toBeDefined();
    expect(createdKamran?.name).toBe('Kamran Bakery');
    expect(createdKamran?.balancePkr).toBe(3200);
    expect(createdKamran?.phone).toBe('');
  });

  it('clamps negative numeric inputs to zero and ignores blank customer names', () => {
    const drafts: ParsedTransactionDraft[] = [
      {
        customerName: '   ',
        matchedExistingCustomer: false,
        itemsSummary: 'Invalid empty name',
        totalPurchasePkr: 500,
        cashPaidPkr: 0,
        netUdhaarChange: 500,
        transactionType: 'UDHAAR_ADDED',
        politeUrduReminder: '',
      },
      {
        customerName: 'Bilal Tailor',
        matchedExistingCustomer: true,
        itemsSummary: 'Negative clamp check',
        totalPurchasePkr: -450,
        cashPaidPkr: -200,
        netUdhaarChange: -250,
        transactionType: 'UDHAAR_ADDED',
        politeUrduReminder: '',
      },
    ];

    const { nextState, createdTransactions } = applyDraftsToLedger(
      baseState,
      drafts,
      'manual',
      fixedNow,
    );

    expect(createdTransactions).toHaveLength(1);
    expect(createdTransactions[0]?.totalPurchasePkr).toBe(0);
    expect(createdTransactions[0]?.cashPaidPkr).toBe(0);
    expect(createdTransactions[0]?.netUdhaarChange).toBe(0);

    const bilal = nextState.customers.find((c) => c.id === 'bilal_tailor');
    expect(bilal?.balancePkr).toBe(650);
  });
});
