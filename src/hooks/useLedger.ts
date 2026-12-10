import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  ApiSettings,
  Customer,
  LedgerFilter,
  LedgerState,
  ParsedTransactionDraft,
  Transaction,
  TransactionSource,
} from '../types/ledger';
import {
  loadApiSettings,
  loadLedgerState,
  resetLedgerToDemo,
  saveApiSettings,
  saveLedgerState,
} from '../services/storageService';
import {
  buildDefaultUrduReminder,
  findMatchingCustomer,
  normalizeCustomerId,
  normalizePakistaniPhone,
  normalizeTransactionType,
} from '../utils/format';

export interface ApplyDraftsResult {
  nextState: LedgerState;
  createdTransactions: Transaction[];
}

function isSameLocalCalendarDay(timestampIso: string, reference: Date): boolean {
  const parsed = new Date(timestampIso);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return (
    parsed.getFullYear() === reference.getFullYear() &&
    parsed.getMonth() === reference.getMonth() &&
    parsed.getDate() === reference.getDate()
  );
}

function generateUniqueCustomerId(
  name: string,
  existingCustomers: readonly Customer[]
): string {
  const baseId = normalizeCustomerId(name);
  const usedIds = new Set(existingCustomers.map((customer) => customer.id));

  if (!usedIds.has(baseId)) {
    return baseId;
  }

  let suffix = 2;
  while (usedIds.has(`${baseId}_${suffix}`)) {
    suffix += 1;
  }
  return `${baseId}_${suffix}`;
}

function createTransactionId(nowMs: number, index: number): string {
  const randomPart = Math.random().toString(36).slice(2, 7);
  return `txn_${nowMs}_${index}_${randomPart}`;
}

export function applyDraftsToLedger(
  state: LedgerState,
  drafts: readonly ParsedTransactionDraft[],
  source: TransactionSource,
  now: Date = new Date()
): ApplyDraftsResult {
  const nextCustomers: Customer[] = state.customers.map((customer) => ({
    ...customer,
  }));
  const createdTransactions: Transaction[] = [];
  const baseMs = now.getTime();

  drafts.forEach((draft, index) => {
    const cleanName = draft.customerName.trim();
    if (!cleanName) {
      return;
    }

    const totalPurchasePkr = Number.isFinite(draft.totalPurchasePkr)
      ? Math.max(0, Math.round(draft.totalPurchasePkr))
      : 0;
    const cashPaidPkr = Number.isFinite(draft.cashPaidPkr)
      ? Math.max(0, Math.round(draft.cashPaidPkr))
      : 0;
    const netUdhaarChange = totalPurchasePkr - cashPaidPkr;
    const transactionType = normalizeTransactionType(
      draft.transactionType,
      totalPurchasePkr,
      cashPaidPkr
    );
    const timestamp = new Date(baseMs + index).toISOString();

    const matched = findMatchingCustomer(nextCustomers, cleanName);
    let targetCustomer: Customer;

    if (matched) {
      matched.balancePkr = Math.round(matched.balancePkr + netUdhaarChange);
      matched.lastUpdated = timestamp;
      targetCustomer = matched;
    } else {
      const newCustomer: Customer = {
        id: generateUniqueCustomerId(cleanName, nextCustomers),
        name: cleanName,
        phone: '',
        balancePkr: netUdhaarChange,
        lastUpdated: timestamp,
      };
      nextCustomers.push(newCustomer);
      targetCustomer = newCustomer;
    }

    const itemsSummary =
      draft.itemsSummary.trim() ||
      (transactionType === 'PAYMENT_RECEIVED'
        ? 'Cash vasooli'
        : 'Khata entry');

    const politeUrduReminder =
      draft.politeUrduReminder.trim() ||
      buildDefaultUrduReminder(targetCustomer.name, targetCustomer.balancePkr);

    const transaction: Transaction = {
      id: createTransactionId(baseMs, index),
      customerId: targetCustomer.id,
      customerName: targetCustomer.name,
      source,
      itemsSummary,
      totalPurchasePkr,
      cashPaidPkr,
      netUdhaarChange,
      transactionType,
      politeUrduReminder,
      timestamp,
    };

    createdTransactions.push(transaction);
  });

  const nextTransactions: Transaction[] = [
    ...createdTransactions.slice().reverse(),
    ...state.transactions,
  ];

  return {
    nextState: {
      customers: nextCustomers,
      transactions: nextTransactions,
    },
    createdTransactions,
  };
}

export interface UseLedgerReturn {
  customers: Customer[];
  transactions: Transaction[];
  filter: LedgerFilter;
  searchQuery: string;
  selectedCustomerId: string | null;
  apiSettings: ApiSettings;
  totalReceivableUdhaar: number;
  todaysCashCollected: number;
  dueCustomerCount: number;
  settledCustomerCount: number;
  filteredCustomers: Customer[];
  selectedCustomer: Customer | null;
  existingCustomerNames: string[];
  getCustomerTransactions: (customerId: string) => Transaction[];
  setFilter: (filter: LedgerFilter) => void;
  setSearchQuery: (query: string) => void;
  selectCustomer: (customerId: string | null) => void;
  commitParsedEntries: (
    drafts: ParsedTransactionDraft[],
    source: TransactionSource
  ) => Transaction[];
  recordQuickCashReceive: (
    customerId: string,
    amountPkr: number,
    note?: string
  ) => Transaction | null;
  updateCustomerPhone: (customerId: string, phone: string) => void;
  updateApiSettings: (settings: ApiSettings) => void;
  resetDemoData: () => void;
}

export function useLedger(): UseLedgerReturn {
  const [ledger, setLedger] = useState<LedgerState>(() => loadLedgerState());
  const ledgerRef = useRef<LedgerState>(ledger);
  ledgerRef.current = ledger;

  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null
  );
  const [apiSettings, setApiSettings] = useState<ApiSettings>(() =>
    loadApiSettings()
  );

  const commitState = useCallback((nextState: LedgerState) => {
    ledgerRef.current = nextState;
    setLedger(nextState);
    saveLedgerState(nextState.customers, nextState.transactions);
  }, []);

  const commitParsedEntries = useCallback(
    (
      drafts: ParsedTransactionDraft[],
      source: TransactionSource
    ): Transaction[] => {
      if (drafts.length === 0) {
        return [];
      }

      const { nextState, createdTransactions } = applyDraftsToLedger(
        ledgerRef.current,
        drafts,
        source,
        new Date()
      );

      if (createdTransactions.length === 0) {
        return [];
      }

      commitState(nextState);
      return createdTransactions;
    },
    [commitState]
  );

  const recordQuickCashReceive = useCallback(
    (
      customerId: string,
      amountPkr: number,
      note?: string
    ): Transaction | null => {
      if (!Number.isFinite(amountPkr) || amountPkr <= 0) {
        return null;
      }

      const roundedAmount = Math.round(amountPkr);
      if (roundedAmount <= 0) {
        return null;
      }

      const current = ledgerRef.current;
      const existing = current.customers.find(
        (customer) => customer.id === customerId
      );
      if (!existing) {
        return null;
      }

      const now = new Date();
      const timestamp = now.toISOString();
      const updatedBalance = existing.balancePkr - roundedAmount;

      const nextCustomers = current.customers.map((customer) =>
        customer.id === customerId
          ? {
              ...customer,
              balancePkr: updatedBalance,
              lastUpdated: timestamp,
            }
          : customer
      );

      const createdTransaction: Transaction = {
        id: createTransactionId(now.getTime(), 0),
        customerId: existing.id,
        customerName: existing.name,
        source: 'manual',
        itemsSummary:
          note && note.trim().length > 0 ? note.trim() : 'Cash vasooli',
        totalPurchasePkr: 0,
        cashPaidPkr: roundedAmount,
        netUdhaarChange: -roundedAmount,
        transactionType: 'PAYMENT_RECEIVED',
        politeUrduReminder: buildDefaultUrduReminder(
          existing.name,
          updatedBalance
        ),
        timestamp,
      };

      commitState({
        customers: nextCustomers,
        transactions: [createdTransaction, ...current.transactions],
      });

      return createdTransaction;
    },
    [commitState]
  );

  const updateCustomerPhone = useCallback(
    (customerId: string, phone: string): void => {
      const current = ledgerRef.current;
      const normalizedPhone = normalizePakistaniPhone(phone);

      let found = false;
      const nextCustomers = current.customers.map((customer) => {
        if (customer.id !== customerId) {
          return customer;
        }
        found = true;
        return {
          ...customer,
          phone: normalizedPhone,
        };
      });

      if (!found) {
        return;
      }

      commitState({
        customers: nextCustomers,
        transactions: current.transactions,
      });
    },
    [commitState]
  );

  const updateApiSettings = useCallback((settings: ApiSettings): void => {
    const sanitized: ApiSettings = {
      apiKey: settings.apiKey.trim(),
      useProxy: Boolean(settings.useProxy),
    };
    setApiSettings(sanitized);
    saveApiSettings(sanitized);
  }, []);

  const resetDemoData = useCallback((): void => {
    const seeded = resetLedgerToDemo();
    ledgerRef.current = seeded;
    setLedger(seeded);
    setSelectedCustomerId((currentId) =>
      currentId && seeded.customers.some((c) => c.id === currentId)
        ? currentId
        : null
    );
  }, []);

  const totalReceivableUdhaar = useMemo(
    () =>
      ledger.customers.reduce(
        (sum, customer) =>
          customer.balancePkr > 0 ? sum + customer.balancePkr : sum,
        0
      ),
    [ledger.customers]
  );

  const todaysCashCollected = useMemo(() => {
    const today = new Date();
    return ledger.transactions.reduce((sum, transaction) => {
      if (
        transaction.cashPaidPkr > 0 &&
        isSameLocalCalendarDay(transaction.timestamp, today)
      ) {
        return sum + transaction.cashPaidPkr;
      }
      return sum;
    }, 0);
  }, [ledger.transactions]);

  const dueCustomerCount = useMemo(
    () => ledger.customers.filter((customer) => customer.balancePkr > 0).length,
    [ledger.customers]
  );

  const settledCustomerCount = useMemo(
    () =>
      ledger.customers.filter((customer) => customer.balancePkr <= 0).length,
    [ledger.customers]
  );

  const filteredCustomers = useMemo(() => {
    const trimmedQuery = searchQuery.trim().toLowerCase();
    const digitsQuery = trimmedQuery.replace(/\D/g, '');

    return ledger.customers
      .filter((customer) => {
        if (filter === 'udhaar_due' && customer.balancePkr <= 0) {
          return false;
        }
        if (filter === 'settled' && customer.balancePkr > 0) {
          return false;
        }

        if (!trimmedQuery) {
          return true;
        }

        if (customer.name.toLowerCase().includes(trimmedQuery)) {
          return true;
        }

        if (digitsQuery && customer.phone.includes(digitsQuery)) {
          return true;
        }

        return customer.phone.toLowerCase().includes(trimmedQuery);
      })
      .slice()
      .sort(
        (a, b) =>
          new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime()
      );
  }, [ledger.customers, filter, searchQuery]);

  const selectedCustomer = useMemo(
    () =>
      selectedCustomerId
        ? (ledger.customers.find(
            (customer) => customer.id === selectedCustomerId
          ) ?? null)
        : null,
    [ledger.customers, selectedCustomerId]
  );

  const existingCustomerNames = useMemo(
    () => ledger.customers.map((customer) => customer.name),
    [ledger.customers]
  );

  const getCustomerTransactions = useCallback(
    (customerId: string): Transaction[] =>
      ledger.transactions
        .filter((transaction) => transaction.customerId === customerId)
        .slice()
        .sort(
          (a, b) =>
            new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        ),
    [ledger.transactions]
  );

  return {
    customers: ledger.customers,
    transactions: ledger.transactions,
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
    selectCustomer: setSelectedCustomerId,
    commitParsedEntries,
    recordQuickCashReceive,
    updateCustomerPhone,
    updateApiSettings,
    resetDemoData,
  };
}
