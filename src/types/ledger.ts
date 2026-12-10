export type TransactionSource = 'voice' | 'register_scan' | 'text' | 'manual';

export type TransactionType = 'UDHAAR_ADDED' | 'PAYMENT_RECEIVED' | 'MIXED';

export type LedgerFilter = 'all' | 'udhaar_due' | 'settled';

export type GeminiConnectionMode =
  | 'proxy'
  | 'direct_user'
  | 'direct_env'
  | 'unconfigured';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  balancePkr: number;
  lastUpdated: string;
}

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  source: TransactionSource;
  itemsSummary: string;
  totalPurchasePkr: number;
  cashPaidPkr: number;
  netUdhaarChange: number;
  transactionType: TransactionType;
  politeUrduReminder: string;
  timestamp: string;
}

export interface ParsedTransactionDraft {
  customerName: string;
  matchedExistingCustomer: boolean;
  itemsSummary: string;
  totalPurchasePkr: number;
  cashPaidPkr: number;
  netUdhaarChange: number;
  transactionType: TransactionType;
  politeUrduReminder: string;
}

export interface ParsedEntryResult {
  detectedTranscript: string;
  confidenceNote: string;
  transactions: ParsedTransactionDraft[];
  source: TransactionSource;
}

export interface ApiSettings {
  apiKey: string;
  useProxy: boolean;
}

export interface LedgerState {
  customers: Customer[];
  transactions: Transaction[];
}
