import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Customer, ParsedEntryResult } from '../types/ledger';
import { ReviewEntryModal } from '../components/ReviewEntryModal';
import { KpiSummaryCards } from '../components/KpiSummaryCards';
import { SettingsModal } from '../components/SettingsModal';

const MOCK_CUSTOMERS: Customer[] = [
  {
    id: 'tariq_bhai',
    name: 'Tariq Bhai',
    phone: '923001112233',
    balancePkr: 1500,
    lastUpdated: '2026-04-09T16:45:00.000Z',
  },
  {
    id: 'ustad_aslam',
    name: 'Ustad Aslam',
    phone: '923214445566',
    balancePkr: 2850,
    lastUpdated: '2026-04-09T11:20:00.000Z',
  },
];

describe('ReviewEntryModal (Human-in-the-Loop Financial Safety)', () => {
  it('renders transcript, confidence note, live-recalculates edited PKR values, and saves ONLY on Confirm & Save', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    const onConfirmSave = vi.fn();

    const parsedResult: ParsedEntryResult = {
      detectedTranscript:
        'Tariq bhai ko 2 kilo cheeni aur 1 kilo ghee diya, kuch cash mila',
      confidenceNote: 'Double-check total bill and cash received before saving.',
      source: 'voice',
      transactions: [
        {
          customerName: 'Tariq Bhai',
          matchedExistingCustomer: true,
          itemsSummary: '2kg Cheeni, 1kg Ghee',
          totalPurchasePkr: 1000,
          cashPaidPkr: 200,
          netUdhaarChange: 800,
          transactionType: 'MIXED',
          politeUrduReminder: 'Assalam-o-Alaikum Tariq Bhai, aaj ka hisab update ho gaya.',
        },
      ],
    };

    render(
      <ReviewEntryModal
        result={parsedResult}
        customers={MOCK_CUSTOMERS}
        onDiscard={onDiscard}
        onConfirmSave={onConfirmSave}
      />,
    );

    // Renders detectedTranscript & confidenceNote
    expect(
      screen.getByText(/Tariq bhai ko 2 kilo cheeni aur 1 kilo ghee diya/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Double-check total bill and cash received before saving.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Matched existing')).toBeInTheDocument();

    // Financial safety: AI extraction NEVER calls save automatically on mount
    expect(onConfirmSave).not.toHaveBeenCalled();

    // Edit Total Bill -> 890 and Cash Paid -> 500
    const totalBillInput = screen.getByLabelText('Total Bill (PKR)');
    const cashPaidInput = screen.getByLabelText('Cash Paid (PKR)');

    await user.clear(totalBillInput);
    await user.type(totalBillInput, '890');
    await user.clear(cashPaidInput);
    await user.type(cashPaidInput, '500');

    // Live-recalculates +Rs. 390 and projected balance Rs. 1,500 -> Rs. 1,890
    expect(screen.getByText('+Rs. 390')).toBeInTheDocument();
    expect(screen.getByText('Rs. 1,500')).toBeInTheDocument();
    expect(screen.getByText('Rs. 1,890')).toBeInTheDocument();

    // Still not saved until merchant clicks Confirm & Save
    expect(onConfirmSave).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Confirm & Save/i }));

    expect(onConfirmSave).toHaveBeenCalledTimes(1);
    expect(onConfirmSave).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          customerName: 'Tariq Bhai',
          matchedExistingCustomer: true,
          itemsSummary: '2kg Cheeni, 1kg Ghee',
          totalPurchasePkr: 890,
          cashPaidPkr: 500,
          netUdhaarChange: 390,
          transactionType: 'MIXED',
        }),
      ],
      'voice',
    );
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('supports removing a row in a multi-row paper register batch before saving', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    const onConfirmSave = vi.fn();

    const multiRowScan: ParsedEntryResult = {
      detectedTranscript: 'Paper register: Tariq Bhai 600, Kamran Bakery 1200',
      confidenceNote: '2 handwritten entries detected on register page.',
      source: 'register_scan',
      transactions: [
        {
          customerName: 'Tariq Bhai',
          matchedExistingCustomer: true,
          itemsSummary: 'Atta 5kg',
          totalPurchasePkr: 600,
          cashPaidPkr: 0,
          netUdhaarChange: 600,
          transactionType: 'UDHAAR_ADDED',
          politeUrduReminder: 'Assalam-o-Alaikum Tariq Bhai',
        },
        {
          customerName: 'Kamran Bakery',
          matchedExistingCustomer: false,
          itemsSummary: 'Maida 10kg',
          totalPurchasePkr: 1200,
          cashPaidPkr: 0,
          netUdhaarChange: 1200,
          transactionType: 'UDHAAR_ADDED',
          politeUrduReminder: 'Assalam-o-Alaikum Kamran Bakery',
        },
      ],
    };

    render(
      <ReviewEntryModal
        result={multiRowScan}
        customers={MOCK_CUSTOMERS}
        onDiscard={onDiscard}
        onConfirmSave={onConfirmSave}
      />,
    );

    expect(screen.getByText('Entry #1')).toBeInTheDocument();
    expect(screen.getByText('Entry #2')).toBeInTheDocument();
    expect(screen.getByText('New customer')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Confirm & Save 2 Entries' }),
    ).toBeInTheDocument();

    // Remove the first row
    const removeButtons = screen.getAllByRole('button', { name: 'Remove row' });
    expect(removeButtons).toHaveLength(2);
    await user.click(removeButtons[0]!);

    // Only Kamran Bakery remains, and confirm button reflects single entry
    expect(screen.queryByRole('button', { name: 'Remove row' })).not.toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: 'Confirm & Save to Khata' });
    await user.click(confirmBtn);

    expect(onConfirmSave).toHaveBeenCalledTimes(1);
    expect(onConfirmSave).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          customerName: 'Kamran Bakery',
          matchedExistingCustomer: false,
          totalPurchasePkr: 1200,
          cashPaidPkr: 0,
          netUdhaarChange: 1200,
        }),
      ],
      'register_scan',
    );
  });

  it('calls onDiscard when clicking Discard and does not save', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    const onConfirmSave = vi.fn();

    const parsedResult: ParsedEntryResult = {
      detectedTranscript: 'Ustad Aslam 500 cash',
      confidenceNote: '',
      source: 'text',
      transactions: [
        {
          customerName: 'Ustad Aslam',
          matchedExistingCustomer: true,
          itemsSummary: 'Cash vasooli',
          totalPurchasePkr: 0,
          cashPaidPkr: 500,
          netUdhaarChange: -500,
          transactionType: 'PAYMENT_RECEIVED',
          politeUrduReminder: '',
        },
      ],
    };

    render(
      <ReviewEntryModal
        result={parsedResult}
        customers={MOCK_CUSTOMERS}
        onDiscard={onDiscard}
        onConfirmSave={onConfirmSave}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onConfirmSave).not.toHaveBeenCalled();
  });
});

describe('KpiSummaryCards', () => {
  it('renders formatted tabular PKR values and customer counts', () => {
    render(
      <KpiSummaryCards
        totalReceivableUdhaar={5000}
        todaysCashCollected={1200}
        dueCustomerCount={3}
        settledCustomerCount={1}
      />,
    );

    const receivableFigure = screen.getByText('Rs. 5,000');
    const cashFigure = screen.getByText('Rs. 1,200');

    expect(receivableFigure).toBeInTheDocument();
    expect(receivableFigure).toHaveClass('tabular-nums');
    expect(cashFigure).toBeInTheDocument();
    expect(cashFigure).toHaveClass('tabular-nums');

    expect(screen.getByText('Total Receivable Udhaar')).toBeInTheDocument();
    expect(screen.getByText("Today's Cash Collected")).toBeInTheDocument();
    expect(screen.getByText('3 due')).toBeInTheDocument();
    expect(screen.getByText('1 settled')).toBeInTheDocument();
  });
});

describe('SettingsModal', () => {
  it('toggles proxy, updates API key, and saves settings on submit', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaveSettings = vi.fn();
    const onResetDemoData = vi.fn();

    render(
      <SettingsModal
        isOpen={true}
        onClose={onClose}
        settings={{ apiKey: '', useProxy: true }}
        connectionMode="proxy"
        onSaveSettings={onSaveSettings}
        onResetDemoData={onResetDemoData}
      />,
    );

    expect(screen.getByText('Cloudflare Proxy Active')).toBeInTheDocument();

    const proxyCheckbox = screen.getByRole('checkbox', {
      name: /Use Cloudflare Pages Proxy/i,
    });
    expect(proxyCheckbox).toBeChecked();
    await user.click(proxyCheckbox);
    expect(proxyCheckbox).not.toBeChecked();

    const apiKeyInput = screen.getByLabelText(/Personal Gemini API Key/i);
    expect(apiKeyInput).toHaveAttribute('type', 'password');
    await user.type(apiKeyInput, '  AIzaSyMerchantOverrideKey  ');

    await user.click(screen.getByRole('button', { name: 'Show API key' }));
    expect(apiKeyInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: 'Save Settings' }));

    expect(onSaveSettings).toHaveBeenCalledTimes(1);
    expect(onSaveSettings).toHaveBeenCalledWith({
      useProxy: false,
      apiKey: 'AIzaSyMerchantOverrideKey',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('requires 2-step confirmation for Reset Demo Data', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaveSettings = vi.fn();
    const onResetDemoData = vi.fn();

    render(
      <SettingsModal
        isOpen={true}
        onClose={onClose}
        settings={{ apiKey: '', useProxy: true }}
        connectionMode="proxy"
        onSaveSettings={onSaveSettings}
        onResetDemoData={onResetDemoData}
      />,
    );

    // Step 1: Click Reset Demo Data — should NOT reset immediately
    await user.click(screen.getByRole('button', { name: 'Reset Demo Data' }));
    expect(onResetDemoData).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Confirm Reset' }),
    ).toBeInTheDocument();

    // Cancelling returns to initial state without resetting
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onResetDemoData).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Reset Demo Data' }),
    ).toBeInTheDocument();

    // Step 1 + Step 2: Confirm Reset invokes callback and closes modal
    await user.click(screen.getByRole('button', { name: 'Reset Demo Data' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Reset' }));

    expect(onResetDemoData).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
