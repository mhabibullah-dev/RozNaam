import type {
  ApiSettings,
  GeminiConnectionMode,
  ParsedEntryResult,
  ParsedTransactionDraft,
  TransactionSource,
} from '../types/ledger';
import { inferTransactionType, normalizeTransactionType } from '../utils/format';

export const GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_PROXY_PATH = '/api/gemini';
const GEMINI_DIRECT_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const DEFAULT_TIMEOUT_MS = 35_000;

export const DEMO_SAMPLE_PHRASES: ReadonlyArray<{ label: string; urduText: string }> = [
  {
    label: 'Mixed Sale + Udhaar (Tariq Bhai)',
    urduText:
      'Tariq bhai ko 2 kilo cheeni 340 ki aur 1 kilo ghee 550 ka diya, 500 cash mila, baqi khate mein daal do',
  },
  {
    label: 'Cash Vasooli (Ustad Aslam)',
    urduText: 'Ustad Aslam ne 1000 rupay pichla udhaar cash jama karwaya hai',
  },
];

export class GeminiServiceError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

export type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiRequestBody {
  system_instruction: {
    parts: Array<{ text: string }>;
  };
  contents: Array<{
    role: 'user';
    parts: GeminiContentPart[];
  }>;
  generationConfig: {
    temperature: number;
    responseMimeType: 'application/json';
    responseSchema: Record<string, unknown>;
  };
}

export interface GeminiRequestOptions {
  existingCustomers: readonly string[];
  settings: ApiSettings;
  fetchImpl?: typeof fetch;
  envApiKey?: string;
  timeoutMs?: number;
}

export interface ParseVoiceAudioParams extends GeminiRequestOptions {
  base64: string;
  mimeType: string;
}

export interface ParseRegisterPhotoParams extends GeminiRequestOptions {
  base64: string;
  mimeType: string;
}

export interface ParseUrduTextParams extends GeminiRequestOptions {
  text: string;
}

const ROZNAAM_SYSTEM_INSTRUCTION = `You are RozNaam AI, a precise Pakistani kiryana & retail shopkeeper khata (udhaar ledger) bookkeeper.
Your job is to extract structured ledger transactions from Urdu, Punjabi, Roman Urdu, mixed English voice recordings, typed shopkeeper notes, or handwritten paper bahi-khata register photos.

RULES:
1. Customer Matching:
   - You will receive an "existing_customers" list.
   - If the spoken, typed, or written customer matches an existing customer (including common Pakistani honorific variations such as bhai, sb, sahab, sahib, ustad, haji, ji, uncle, tailor), use the EXACT spelling from existing_customers and set "matched_existing_customer": true.
   - If the customer is genuinely new, clean up the name in title case and set "matched_existing_customer": false.
2. Pakistani Number & Currency Vocabulary (PKR):
   - Accurately parse Urdu/Punjabi spoken amounts: pachas = 50, sau = 100, dhai so = 250, saarhe teen so = 350, saarhe char so = 450, paanch so = 500, saarhe paanch so = 550, saarhe saath so = 750, ek hazaar = 1000, barah so = 1200, dedh hazaar / pandrah so = 1500, atharah so = 1800, do hazaar = 2000, dhai hazaar = 2500.
   - Sum multiple purchased item prices into "total_purchase_pkr" (e.g. 340 + 550 = 890).
3. Accounting Math Invariants:
   - "total_purchase_pkr": non-negative PKR amount for goods/services purchased (0 if pure cash recovery / vasooli).
   - "cash_paid_pkr": non-negative PKR amount of cash received immediately (0 if pure credit / udhaar).
   - "net_udhaar_change": ALWAYS equal to (total_purchase_pkr - cash_paid_pkr).
     * Positive (> 0): customer owes more udhaar.
     * Negative (< 0): cash vasooli / payment received reducing udhaar.
     * Zero (0): full cash sale.
   - "transaction_type":
     * "UDHAAR_ADDED" when total_purchase_pkr > 0 and cash_paid_pkr == 0.
     * "PAYMENT_RECEIVED" when total_purchase_pkr == 0 and cash_paid_pkr > 0.
     * "MIXED" when total_purchase_pkr > 0 and cash_paid_pkr > 0.
4. Multi-Row Paper Register Photos:
   - Extract EVERY distinct customer or ledger line visible on the handwritten register page as a separate item in the "transactions" array.
   - Mention any unclear handwriting, crossed-out numbers, or assumptions concisely in "confidence_note".
5. Polite WhatsApp Reminder:
   - Write "polite_urdu_reminder" in warm, respectful Pakistani Roman Urdu suitable for WhatsApp (e.g. "Assalam-o-Alaikum Tariq Bhai, aap ke aaj ke saman aur khate ki tafseel update kar di gayi hai. Meherbani farma kar baqi udhaar sahulat se ada kar dein. JazakAllah!").
6. Output Format:
   - Return ONLY valid JSON strictly matching the response schema. Do not wrap in markdown or add extra commentary.`;

const ROZNAAM_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  required: ['detected_transcript', 'confidence_note', 'transactions'],
  properties: {
    detected_transcript: {
      type: 'STRING',
      description:
        'Transcribed voice note, handwritten paper register OCR summary, or normalized Urdu/Roman Urdu input.',
    },
    confidence_note: {
      type: 'STRING',
      description:
        'Concise merchant-friendly note on clarity or any item/amount to double-check before saving.',
    },
    transactions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: [
          'customer_name',
          'matched_existing_customer',
          'items_summary',
          'total_purchase_pkr',
          'cash_paid_pkr',
          'net_udhaar_change',
          'transaction_type',
          'polite_urdu_reminder',
        ],
        properties: {
          customer_name: { type: 'STRING' },
          matched_existing_customer: { type: 'BOOLEAN' },
          items_summary: { type: 'STRING' },
          total_purchase_pkr: { type: 'NUMBER' },
          cash_paid_pkr: { type: 'NUMBER' },
          net_udhaar_change: { type: 'NUMBER' },
          transaction_type: {
            type: 'STRING',
            enum: ['UDHAAR_ADDED', 'PAYMENT_RECEIVED', 'MIXED'],
          },
          polite_urdu_reminder: { type: 'STRING' },
        },
      },
    },
  },
};

function readViteEnvApiKey(): string {
  const meta = import.meta as ImportMeta & { env?: Record<string, unknown> };
  const raw = meta.env?.VITE_GEMINI_API_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function resolveGeminiConnectionMode(
  settings: ApiSettings,
  envApiKey?: string,
): GeminiConnectionMode {
  if (settings.apiKey.trim().length > 0 && !settings.useProxy) {
    return 'direct_user';
  }
  if (settings.useProxy) {
    return 'proxy';
  }
  const resolvedEnvKey = (envApiKey !== undefined ? envApiKey : readViteEnvApiKey()).trim();
  if (resolvedEnvKey.length > 0) {
    return 'direct_env';
  }
  return 'unconfigured';
}

export function buildGeminiRequestBody(
  parts: GeminiContentPart[],
  existingCustomers: readonly string[],
): GeminiRequestBody {
  const rosterJson = JSON.stringify(existingCustomers);
  const rosterPart: GeminiContentPart = {
    text: `existing_customers: ${rosterJson}\nMatch customer_name to an exact entry from existing_customers whenever the customer is already on the ledger.`,
  };

  return {
    system_instruction: {
      parts: [{ text: ROZNAAM_SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: 'user',
        parts: [rosterPart, ...parts],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: ROZNAAM_RESPONSE_SCHEMA,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readTrimmedString(record: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return '';
}

function readBoolean(record: Record<string, unknown>, ...keys: string[]): boolean {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      if (value.trim().toLowerCase() === 'true') {
        return true;
      }
      if (value.trim().toLowerCase() === 'false') {
        return false;
      }
    }
  }
  return false;
}

function coerceNonNegativePkr(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return 0;
    }
    return Math.round(value);
  }

  if (typeof value === 'string') {
    const cleaned = value
      .replace(/rs\.?/gi, '')
      .replace(/pkr/gi, '')
      .replace(/,/g, '')
      .trim();
    if (!cleaned) {
      return 0;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return 0;
    }
    return Math.round(parsed);
  }

  return 0;
}

function stripMarkdownFences(text: string): string {
  const trimmed = text.trim();
  const fencedMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

function extractCandidateText(rawJson: unknown): string {
  if (!isRecord(rawJson)) {
    throw new GeminiServiceError('AI returned an unexpected response format. Please try again.');
  }

  const promptFeedback = rawJson.promptFeedback;
  if (isRecord(promptFeedback) && typeof promptFeedback.blockReason === 'string') {
    throw new GeminiServiceError(
      'AI could not process this input due to safety filters. Please rephrase or retake the photo.',
    );
  }

  const candidates = rawJson.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new GeminiServiceError(
      'AI returned an empty response. Please try again with clearer audio, text, or photo.',
    );
  }

  const firstCandidate = candidates[0];
  if (!isRecord(firstCandidate) || !isRecord(firstCandidate.content)) {
    throw new GeminiServiceError('AI response did not contain parsed ledger content. Please try again.');
  }

  const parts = firstCandidate.content.parts;
  if (!Array.isArray(parts)) {
    throw new GeminiServiceError('AI response did not contain any text parts. Please try again.');
  }

  const textChunks: string[] = [];
  for (const part of parts) {
    if (isRecord(part) && typeof part.text === 'string' && part.text.trim().length > 0) {
      textChunks.push(part.text);
    }
  }

  const combined = textChunks.join('\n').trim();
  if (!combined) {
    throw new GeminiServiceError(
      'AI could not extract text from your input. Please try speaking clearly or typing the entry.',
    );
  }

  return combined;
}

function buildFallbackReminder(customerName: string, netUdhaarChange: number): string {
  if (netUdhaarChange < 0) {
    return `Assalam-o-Alaikum ${customerName}, aap ki cash payment khate mein darj kar li gayi hai. JazakAllah!`;
  }
  return `Assalam-o-Alaikum ${customerName}, aap ka aaj ka hisab RozNaam mein update ho gaya hai. Meherbani farma kar baqi udhaar sahulat se ada kar dein. JazakAllah!`;
}

function parseTransactionDraft(rawItem: unknown): ParsedTransactionDraft | null {
  if (!isRecord(rawItem)) {
    return null;
  }

  const customerName = readTrimmedString(rawItem, 'customer_name', 'customerName');
  if (!customerName) {
    return null;
  }

  const totalPurchasePkr = coerceNonNegativePkr(
    rawItem.total_purchase_pkr ?? rawItem.totalPurchasePkr,
  );
  const cashPaidPkr = coerceNonNegativePkr(rawItem.cash_paid_pkr ?? rawItem.cashPaidPkr);
  const netUdhaarChange = totalPurchasePkr - cashPaidPkr;

  const rawType = rawItem.transaction_type ?? rawItem.transactionType;
  const transactionType =
    totalPurchasePkr > 0 || cashPaidPkr > 0
      ? inferTransactionType(totalPurchasePkr, cashPaidPkr)
      : normalizeTransactionType(rawType, totalPurchasePkr, cashPaidPkr);

  const itemsSummary =
    readTrimmedString(rawItem, 'items_summary', 'itemsSummary') ||
    (transactionType === 'PAYMENT_RECEIVED' ? 'Cash vasooli' : 'Kiryana items');

  const politeUrduReminder =
    readTrimmedString(rawItem, 'polite_urdu_reminder', 'politeUrduReminder') ||
    buildFallbackReminder(customerName, netUdhaarChange);

  const matchedExistingCustomer = readBoolean(
    rawItem,
    'matched_existing_customer',
    'matchedExistingCustomer',
  );

  return {
    customerName,
    matchedExistingCustomer,
    itemsSummary,
    totalPurchasePkr,
    cashPaidPkr,
    netUdhaarChange,
    transactionType,
    politeUrduReminder,
  };
}

export function parseGeminiApiResponse(
  rawJson: unknown,
  source: TransactionSource,
): ParsedEntryResult {
  const candidateText = extractCandidateText(rawJson);
  const cleanedJsonText = stripMarkdownFences(candidateText);

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(cleanedJsonText);
  } catch {
    throw new GeminiServiceError(
      'AI returned malformed ledger data. Please try again with a clearer phrase or photo.',
    );
  }

  if (!isRecord(parsedPayload)) {
    throw new GeminiServiceError(
      'AI returned an unexpected ledger payload. Please try again.',
    );
  }

  const rawTransactions = parsedPayload.transactions;
  if (!Array.isArray(rawTransactions)) {
    throw new GeminiServiceError(
      'No ledger transactions were found in the AI response. Please try again.',
    );
  }

  const transactions: ParsedTransactionDraft[] = [];
  for (const item of rawTransactions) {
    const draft = parseTransactionDraft(item);
    if (draft) {
      transactions.push(draft);
    }
  }

  if (transactions.length === 0) {
    throw new GeminiServiceError(
      'No valid khata entries were detected. Mention the customer name and amount clearly, then try again.',
    );
  }

  const detectedTranscript =
    readTrimmedString(parsedPayload, 'detected_transcript', 'detectedTranscript') ||
    transactions.map((entry) => `${entry.customerName}: ${entry.itemsSummary}`).join('; ');

  const confidenceNote =
    readTrimmedString(parsedPayload, 'confidence_note', 'confidenceNote') ||
    'Please review the extracted names and PKR amounts before saving.';

  return {
    detectedTranscript,
    confidenceNote,
    transactions,
    source,
  };
}

function scrubSecret(message: string, secret: string): string {
  if (!secret) {
    return message;
  }
  const encoded = encodeURIComponent(secret);
  return message.split(secret).join('[REDACTED]').split(encoded).join('[REDACTED]');
}

function extractUpstreamErrorMessage(payload: unknown): string {
  if (!isRecord(payload)) {
    return '';
  }
  if (typeof payload.error === 'string') {
    return payload.error;
  }
  if (isRecord(payload.error) && typeof payload.error.message === 'string') {
    return payload.error.message;
  }
  return '';
}

function mapHttpError(
  status: number,
  mode: GeminiConnectionMode,
  payload: unknown,
  secret: string,
): GeminiServiceError {
  const upstreamMessage = scrubSecret(extractUpstreamErrorMessage(payload), secret);

  if (status === 400) {
    return new GeminiServiceError(
      'RozNaam AI could not read this input. Try clearer audio, a sharper register photo, or shorter text.',
      status,
    );
  }

  if (status === 401 || status === 403) {
    return new GeminiServiceError(
      mode === 'proxy'
        ? 'The server Gemini API key is invalid or unauthorized. Open Settings to configure a personal key.'
        : 'Your Gemini API key was rejected. Please verify the key in Settings or switch back to the default proxy.',
      status,
    );
  }

  if (status === 429) {
    return new GeminiServiceError(
      'Gemini AI rate limit reached. Please wait a few seconds and try again.',
      status,
    );
  }

  if (status === 500) {
    if (mode === 'proxy' && upstreamMessage.toLowerCase().includes('gemini_api_key')) {
      return new GeminiServiceError(
        'Server Gemini API key is not configured yet. Add GEMINI_API_KEY in Cloudflare Pages or enter your own key in Settings.',
        status,
      );
    }
    return new GeminiServiceError(
      'RozNaam AI encountered a temporary server error. Please try again shortly.',
      status,
    );
  }

  if (status === 502 || status === 503 || status === 504) {
    return new GeminiServiceError(
      'Unable to reach Gemini AI right now. Please check your internet connection and try again.',
      status,
    );
  }

  return new GeminiServiceError(
    `RozNaam AI request failed (HTTP ${status}). Please try again.`,
    status,
  );
}

async function sendGeminiRequest(
  body: GeminiRequestBody,
  source: TransactionSource,
  options: GeminiRequestOptions,
): Promise<ParsedEntryResult> {
  const mode = resolveGeminiConnectionMode(options.settings, options.envApiKey);
  if (mode === 'unconfigured') {
    throw new GeminiServiceError(
      'Gemini AI is not configured. Enable the default RozNaam proxy or enter a personal Gemini API key in Settings.',
    );
  }

  let url = GEMINI_PROXY_PATH;
  let secretToScrub = '';

  if (mode === 'direct_user') {
    secretToScrub = options.settings.apiKey.trim();
    url = `${GEMINI_DIRECT_ENDPOINT}?key=${encodeURIComponent(secretToScrub)}`;
  } else if (mode === 'direct_env') {
    secretToScrub = (
      options.envApiKey !== undefined ? options.envApiKey : readViteEnvApiKey()
    ).trim();
    url = `${GEMINI_DIRECT_ENDPOINT}?key=${encodeURIComponent(secretToScrub)}`;
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId =
    controller !== null ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'AbortError'
    ) {
      throw new GeminiServiceError(
        'AI analysis timed out. Please check your internet connection and try again.',
      );
    }
    throw new GeminiServiceError(
      'Could not connect to RozNaam AI. Please check your internet connection and try again.',
    );
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }

  let rawJson: unknown = null;
  try {
    rawJson = await response.json();
  } catch {
    if (!response.ok) {
      throw mapHttpError(response.status, mode, null, secretToScrub);
    }
    throw new GeminiServiceError(
      'RozNaam AI returned an unreadable response. Please try again.',
      response.status,
    );
  }

  if (!response.ok) {
    throw mapHttpError(response.status, mode, rawJson, secretToScrub);
  }

  return parseGeminiApiResponse(rawJson, source);
}

export async function parseVoiceAudio(
  params: ParseVoiceAudioParams,
): Promise<ParsedEntryResult> {
  const cleanedBase64 = params.base64.trim();
  if (!cleanedBase64) {
    throw new GeminiServiceError('No voice audio was captured. Please record again.');
  }

  const mimeType = params.mimeType.trim() || 'audio/webm';
  const requestBody = buildGeminiRequestBody(
    [
      {
        text: 'Transcribe this Pakistani shopkeeper voice note (Urdu / Punjabi / Roman Urdu / English) and extract all udhaar or cash vasooli ledger transactions as strict JSON.',
      },
      {
        inlineData: {
          mimeType,
          data: cleanedBase64,
        },
      },
    ],
    params.existingCustomers,
  );

  return sendGeminiRequest(requestBody, 'voice', params);
}

export async function parseRegisterPhoto(
  params: ParseRegisterPhotoParams,
): Promise<ParsedEntryResult> {
  const cleanedBase64 = params.base64.trim();
  if (!cleanedBase64) {
    throw new GeminiServiceError('No register image data found. Please choose a photo again.');
  }

  const mimeType = params.mimeType.trim() || 'image/jpeg';
  const requestBody = buildGeminiRequestBody(
    [
      {
        text: 'Read this handwritten Pakistani paper khata / bahi-khata register photo. Extract every visible customer line item into the transactions array as strict JSON, and note any faint or ambiguous handwriting in confidence_note.',
      },
      {
        inlineData: {
          mimeType,
          data: cleanedBase64,
        },
      },
    ],
    params.existingCustomers,
  );

  return sendGeminiRequest(requestBody, 'register_scan', params);
}

export async function parseUrduText(
  params: ParseUrduTextParams,
): Promise<ParsedEntryResult> {
  const trimmedText = params.text.trim();
  if (!trimmedText) {
    throw new GeminiServiceError(
      'Please type an Urdu, Roman Urdu, or English ledger note before analyzing.',
    );
  }

  const requestBody = buildGeminiRequestBody(
    [
      {
        text: `Shopkeeper note:\n"${trimmedText}"\n\nParse all udhaar or cash payment entries into strict JSON.`,
      },
    ],
    params.existingCustomers,
  );

  return sendGeminiRequest(requestBody, 'text', params);
}
