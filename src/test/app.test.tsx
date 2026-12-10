import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import {
  CUSTOMERS_STORAGE_KEY,
  TRANSACTIONS_STORAGE_KEY,
} from '../services/storageService';
import type { Customer, Transaction } from '../types/ledger';

function getKpiRegions(): HTMLElement[] {
  return screen.getAllByRole('region', { name: 'Ledger summary' });
}

function expectKpiTotals(receivableText: string, cashCollectedText: string): void {
  const kpiRegions = getKpiRegions();
  expect(kpiRegions.length).toBeGreaterThan(0);

  for (const region of kpiRegions) {
    const scope = within(region);
    expect(scope.getByText('Total Receivable Udhaar')).toBeInTheDocument();
    expect(scope.getByText(receivableText)).toBeInTheDocument();
    expect(scope.getByText("Today's Cash Collected")).toBeInTheDocument();
    expect(scope.getByText(cashCollectedText)).toBeInTheDocument();
  }
}

function getLedgerRegion(): HTMLElement {
  return screen.getByRole('region', { name: 'Customer Udhaar Ledger' });
}

function getCustomerRowButton(customerName: string): HTMLElement {
  const ledger = within(getLedgerRegion());
  return ledger.getByRole('button', { name: new RegExp(customerName, 'i') });
}

function readStoredCustomers(): Customer[] {
  const raw = localStorage.getItem(CUSTOMERS_STORAGE_KEY);
  expect(raw).not.toBeNull();
  return JSON.parse(raw ?? '[]') as Customer[];
}

function readStoredTransactions(): Transaction[] {
  const raw = localStorage.getItem(TRANSACTIONS_STORAGE_KEY);
  expect(raw).not.toBeNull();
  return JSON.parse(raw ?? '[]') as Transaction[];
}

describe('RozNaam <App /> end-to-end integration flows', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders RozNaam branding, seeded KPI totals, and all 4 Pakistani customers on initial load', () => {
    render(<App />);

    expect(screen.getByText('RozNaam')).toBeInTheDocument();
    expectKpiTotals('Rs. 5,000', 'Rs. 1,200');

    const ledger = within(getLedgerRegion());
    expect(ledger.getByRole('button', { name: /Tariq Bhai/i })).toHaveTextContent(
      'Rs. 1,500',
    );
    expect(ledger.getByRole('button', { name: /Ustad Aslam/i })).toHaveTextContent(
      'Rs. 2,850',
    );
    expect(ledger.getByRole('button', { name: /Bilal Tailor/i })).toHaveTextContent(
      'Rs. 650',
    );
    expect(ledger.getByRole('button', { name: /Haji Rasheed/i })).toHaveTextContent(
      'Settled',
    );
  });

  it('filters customers by Settled, Udhaar Due, and search query', async () => {
    const user = userEvent.setup();
    render(<App />);

    const ledger = within(getLedgerRegion());

    // Filter: Settled -> only Haji Rasheed
    await user.click(ledger.getByRole('tab', { name: /Settled/i }));
    expect(ledger.getByRole('button', { name: /Haji Rasheed/i })).toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Tariq Bhai/i })).not.toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Ustad Aslam/i })).not.toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Bilal Tailor/i })).not.toBeInTheDocument();

    // Filter: Udhaar Due -> 3 due customers
    await user.click(ledger.getByRole('tab', { name: /Udhaar Due/i }));
    expect(ledger.getByRole('button', { name: /Tariq Bhai/i })).toBeInTheDocument();
    expect(ledger.getByRole('button', { name: /Ustad Aslam/i })).toBeInTheDocument();
    expect(ledger.getByRole('button', { name: /Bilal Tailor/i })).toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Haji Rasheed/i })).not.toBeInTheDocument();

    // Search: "Tariq" -> only Tariq Bhai
    const searchInput = ledger.getByRole('searchbox', {
      name: /Search customer name or phone/i,
    });
    await user.type(searchInput, 'Tariq');
    expect(ledger.getByRole('button', { name: /Tariq Bhai/i })).toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Ustad Aslam/i })).not.toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Bilal Tailor/i })).not.toBeInTheDocument();
    expect(ledger.queryByRole('button', { name: /Haji Rasheed/i })).not.toBeInTheDocument();
  });

  it('opens Customer Detail Drawer, verifies WhatsApp link, records Quick Cash Receive, and persists to localStorage', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(getCustomerRowButton('Tariq Bhai'));

    const drawer = screen.getByRole('dialog', { name: 'Tariq Bhai' });
    const drawerScope = within(drawer);

    // Verify polite WhatsApp reminder deep link for Tariq Bhai (923001112233)
    const whatsAppLink = drawerScope.getByRole('link', {
      name: /Send WhatsApp Reminder/i,
    });
    const href = whatsAppLink.getAttribute('href') ?? '';
    expect(href).toMatch(/^https:\/\/wa\.me\/923001112233\?text=.+/);

    // Expand Quick Cash Receive, select Rs. 500, and record cash vasooli
    await user.click(
      drawerScope.getByRole('button', { name: /Quick Cash Receive/i }),
    );
    await user.click(drawerScope.getByRole('button', { name: 'Rs. 500' }));

    expect(drawerScope.getByLabelText('Cash Amount (PKR)')).toHaveValue(500);
    await user.click(drawerScope.getByRole('button', { name: /Record Cash/i }));

    // Updated balances in drawer, ledger row, and KPI cards
    expect(drawerScope.getByText('Rs. 1,000')).toBeInTheDocument();
    expect(getCustomerRowButton('Tariq Bhai')).toHaveTextContent('Rs. 1,000');
    expectKpiTotals('Rs. 4,500', 'Rs. 1,700');

    // Persisted cleanly in localStorage
    const storedCustomers = readStoredCustomers();
    const storedTariq = storedCustomers.find((c) => c.id === 'tariq_bhai');
    expect(storedTariq?.balancePkr).toBe(1000);

    const storedTransactions = readStoredTransactions();
    const vasooliTx = storedTransactions.find(
      (tx) =>
        tx.customerId === 'tariq_bhai' &&
        tx.transactionType === 'PAYMENT_RECEIVED' &&
        tx.cashPaidPkr === 500,
    );
    expect(vasooliTx).toBeDefined();
    expect(vasooliTx?.netUdhaarChange).toBe(-500);
  });

  it('enforces human-in-the-loop AI review from Demo Chip -> mocked /api/gemini -> ReviewEntryModal edit -> Confirm & Save', async () => {
    const user = userEvent.setup();

    const geminiPayload = {
      detected_transcript:
        'Tariq bhai ko 2 kilo cheeni 340 ki aur 1 kilo ghee 550 ka diya, 500 cash mila, baqi khate mein daal do',
      confidence_note: 'Bill 890 PKR minus 500 PKR cash leaves +390 PKR udhaar.',
      transactions: [
        {
          customer_name: 'Tariq Bhai',
          matched_existing_customer: true,
          items_summary: '2kg Cheeni, 1kg Ghee',
          total_purchase_pkr: 890,
          cash_paid_pkr: 500,
          net_udhaar_change: 390,
          transaction_type: 'MIXED',
          polite_urdu_reminder:
            'Assalam-o-Alaikum Tariq Bhai, aaj ka bill Rs. 890 tha aur Rs. 500 cash mila. Baqi Rs. 390 khate mein darj kar diye gaye hain. JazakAllah!',
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(geminiPayload) }],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    render(<App />);

    // Click Demo Sample Phrase chip inside Desktop Quick Entry rail
    const quickEntryRail = within(
      screen.getByRole('region', { name: 'Quick ledger entry' }),
    );
    await user.click(
      quickEntryRail.getByRole('button', {
        name: /Mixed Sale \+ Udhaar \(Tariq Bhai\)/i,
      }),
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/gemini');

    // ReviewEntryModal opens
    const reviewDialog = await screen.findByRole('dialog', {
      name: /Review & Confirm Entry/i,
    });
    const reviewScope = within(reviewDialog);

    expect(reviewScope.getByText('Matched existing')).toBeInTheDocument();
    expect(reviewScope.getByText('+Rs. 390')).toBeInTheDocument();
    expect(reviewScope.getByText('Rs. 1,890')).toBeInTheDocument();

    // Financial safety invariant: ledger balance MUST NOT mutate before confirmation
    expect(getCustomerRowButton('Tariq Bhai')).toHaveTextContent('Rs. 1,500');
    expectKpiTotals('Rs. 5,000', 'Rs. 1,200');

    // Verify editing inside ReviewEntryModal updates summary & live math before save
    const itemsInput = reviewScope.getByLabelText('Items Summary');
    await user.clear(itemsInput);
    await user.type(itemsInput, '2kg Cheeni, 1kg Ghee (Verified)');

    const totalBillInput = reviewScope.getByLabelText('Total Bill (PKR)');
    await user.clear(totalBillInput);
    await user.type(totalBillInput, '990');
    expect(reviewScope.getByText('+Rs. 490')).toBeInTheDocument();
    expect(reviewScope.getByText('Rs. 1,990')).toBeInTheDocument();
    expect(getCustomerRowButton('Tariq Bhai')).toHaveTextContent('Rs. 1,500');

    // Restore Total Bill to 890 so final confirmed balance is Rs. 1,890
    await user.clear(totalBillInput);
    await user.type(totalBillInput, '890');
    expect(reviewScope.getByText('+Rs. 390')).toBeInTheDocument();
    expect(reviewScope.getByText('Rs. 1,890')).toBeInTheDocument();

    // Confirm & Save to Khata
    await user.click(
      reviewScope.getByRole('button', { name: /Confirm & Save to Khata/i }),
    );

    expect(
      screen.queryByRole('dialog', { name: /Review & Confirm Entry/i }),
    ).not.toBeInTheDocument();

    // Ledger balance, KPIs, and localStorage update cleanly
    expect(getCustomerRowButton('Tariq Bhai')).toHaveTextContent('Rs. 1,890');
    expectKpiTotals('Rs. 5,390', 'Rs. 1,700');

    const storedCustomers = readStoredCustomers();
    expect(storedCustomers.find((c) => c.id === 'tariq_bhai')?.balancePkr).toBe(
      1890,
    );
    const storedTransactions = readStoredTransactions();
    const savedTx = storedTransactions.find(
      (tx) => tx.itemsSummary === '2kg Cheeni, 1kg Ghee (Verified)',
    );
    expect(savedTx).toBeDefined();
    expect(savedTx?.totalPurchasePkr).toBe(890);
    expect(savedTx?.cashPaidPkr).toBe(500);
    expect(savedTx?.netUdhaarChange).toBe(390);
    expect(savedTx?.transactionType).toBe('MIXED');
  });

  it('resets modified ledger state cleanly via Settings Modal -> Reset Demo Data -> Confirm Reset', async () => {
    const user = userEvent.setup();
    render(<App />);

    // First modify the ledger so KPIs move away from defaults
    await user.click(getCustomerRowButton('Tariq Bhai'));
    const drawer = screen.getByRole('dialog', { name: 'Tariq Bhai' });
    await user.click(
      within(drawer).getByRole('button', { name: /Quick Cash Receive/i }),
    );
    await user.click(within(drawer).getByRole('button', { name: 'Rs. 500' }));
    await user.click(
      within(drawer).getByRole('button', { name: /Record Cash/i }),
    );
    await user.click(
      within(drawer).getByRole('button', { name: /Close customer details/i }),
    );

    expectKpiTotals('Rs. 4,500', 'Rs. 1,700');
    expect(getCustomerRowButton('Tariq Bhai')).toHaveTextContent('Rs. 1,000');

    // Open Settings Modal and confirm demo data reset
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settingsDialog = screen.getByRole('dialog', {
      name: /Ledger & AI Settings/i,
    });
    const settingsScope = within(settingsDialog);

    await user.click(
      settingsScope.getByRole('button', { name: /Reset Demo Data/i }),
    );
    await user.click(
      settingsScope.getByRole('button', { name: /Confirm Reset/i }),
    );

    expect(
      screen.queryByRole('dialog', { name: /Ledger & AI Settings/i }),
    ).not.toBeInTheDocument();

    // KPI totals and customer balance cleanly reset to initial demo values
    expectKpiTotals('Rs. 5,000', 'Rs. 1,200');
    expect(getCustomerRowButton('Tariq Bhai')).toHaveTextContent('Rs. 1,500');
  });
});
