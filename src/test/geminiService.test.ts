import { describe, expect, it, vi } from 'vitest';
import {
  GEMINI_MODEL,
  GEMINI_PROXY_PATH,
  GeminiServiceError,
  buildGeminiRequestBody,
  parseGeminiApiResponse,
  parseRegisterPhoto,
  parseUrduText,
  parseVoiceAudio,
  resolveGeminiConnectionMode,
} from '../services/geminiService';

function makeGeminiSuccessResponse(textPayload: string): Record<string, unknown> {
  return {
    candidates: [
      {
        content: {
          parts: [{ text: textPayload }],
        },
      },
    ],
  };
}

function makeMockFetchResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe('resolveGeminiConnectionMode', () => {
  it('returns direct_user when user API key is set and proxy is off', () => {
    expect(
      resolveGeminiConnectionMode(
        { apiKey: 'AIzaSyUserKey123', useProxy: false },
        'AIzaSyEnvKey999',
      ),
    ).toBe('direct_user');
  });

  it('returns proxy when useProxy is true regardless of API keys', () => {
    expect(resolveGeminiConnectionMode({ apiKey: '', useProxy: true }, '')).toBe('proxy');
    expect(
      resolveGeminiConnectionMode(
        { apiKey: 'AIzaSyUserKey123', useProxy: true },
        'AIzaSyEnvKey999',
      ),
    ).toBe('proxy');
  });

  it('returns direct_env when proxy is off, user key is empty, and env key is set', () => {
    expect(
      resolveGeminiConnectionMode({ apiKey: '   ', useProxy: false }, 'AIzaSyLocalEnvKey'),
    ).toBe('direct_env');
  });

  it('returns unconfigured when proxy is off and no keys are available', () => {
    expect(resolveGeminiConnectionMode({ apiKey: '', useProxy: false }, '')).toBe(
      'unconfigured',
    );
  });
});

describe('buildGeminiRequestBody', () => {
  it('includes system_instruction, JSON responseMimeType, responseSchema, and customer roster context', () => {
    const existingCustomers = ['Tariq Bhai', 'Ustad Aslam', 'Bilal Tailor'];
    const body = buildGeminiRequestBody(
      [{ text: 'Tariq bhai ko 2 kilo cheeni 340 ki di' }],
      existingCustomers,
    );

    expect(body.system_instruction.parts[0]?.text).toContain('RozNaam AI');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toBeDefined();
    expect(body.generationConfig.responseSchema.type).toBe('OBJECT');

    const userParts = body.contents[0]?.parts ?? [];
    expect(userParts).toHaveLength(2);
    expect('text' in (userParts[0] ?? {})).toBe(true);
    const rosterText =
      userParts[0] && 'text' in userParts[0] ? userParts[0].text : '';
    expect(rosterText).toContain('existing_customers');
    expect(rosterText).toContain('Tariq Bhai');
    expect(rosterText).toContain('Ustad Aslam');
    expect(userParts[1]).toEqual({ text: 'Tariq bhai ko 2 kilo cheeni 340 ki di' });
  });
});

describe('parseGeminiApiResponse', () => {
  it('parses clean JSON response and maps fields accurately', () => {
    const raw = makeGeminiSuccessResponse(
      JSON.stringify({
        detected_transcript: 'Tariq bhai 2kg cheeni 340, 1kg ghee 550, 500 cash diya',
        confidence_note: 'Clear audio with exact PKR amounts.',
        transactions: [
          {
            customer_name: 'Tariq Bhai',
            matched_existing_customer: true,
            items_summary: '2kg Cheeni, 1kg Ghee',
            total_purchase_pkr: 890,
            cash_paid_pkr: 500,
            net_udhaar_change: 390,
            transaction_type: 'MIXED',
            polite_urdu_reminder: 'Assalam-o-Alaikum Tariq Bhai, hisab update ho gaya.',
          },
        ],
      }),
    );

    const parsed = parseGeminiApiResponse(raw, 'voice');
    expect(parsed.source).toBe('voice');
    expect(parsed.detectedTranscript).toContain('Tariq bhai');
    expect(parsed.confidenceNote).toBe('Clear audio with exact PKR amounts.');
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0]).toEqual({
      customerName: 'Tariq Bhai',
      matchedExistingCustomer: true,
      itemsSummary: '2kg Cheeni, 1kg Ghee',
      totalPurchasePkr: 890,
      cashPaidPkr: 500,
      netUdhaarChange: 390,
      transactionType: 'MIXED',
      politeUrduReminder: 'Assalam-o-Alaikum Tariq Bhai, hisab update ho gaya.',
    });
  });

  it('strips accidental markdown code fences, coerces numeric strings, recomputes netUdhaarChange, and normalizes lowercase transaction_type', () => {
    const fencedJson = [
      '```json',
      JSON.stringify({
        detected_transcript: 'Paper khata 2 lines',
        confidence_note: 'Verify handwritten totals.',
        transactions: [
          {
            customer_name: 'Tariq Bhai',
            matched_existing_customer: 'true',
            items_summary: 'Atta aur Oil',
            total_purchase_pkr: 'Rs. 1,890',
            cash_paid_pkr: '500 PKR',
            net_udhaar_change: 999999, // wrong on purpose; must be recomputed as 1390
            transaction_type: 'mixed',
            polite_urdu_reminder: 'Assalam-o-Alaikum Tariq Bhai',
          },
          {
            customer_name: 'Haji Rasheed',
            matched_existing_customer: true,
            items_summary: 'Zero check',
            total_purchase_pkr: 0,
            cash_paid_pkr: 0,
            net_udhaar_change: 0,
            transaction_type: 'payment_received',
            polite_urdu_reminder: 'Shukriya Haji Rasheed',
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseGeminiApiResponse(
      makeGeminiSuccessResponse(fencedJson),
      'register_scan',
    );

    expect(parsed.source).toBe('register_scan');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]).toMatchObject({
      customerName: 'Tariq Bhai',
      matchedExistingCustomer: true,
      totalPurchasePkr: 1890,
      cashPaidPkr: 500,
      netUdhaarChange: 1390,
      transactionType: 'MIXED',
    });
    expect(parsed.transactions[1]).toMatchObject({
      customerName: 'Haji Rasheed',
      totalPurchasePkr: 0,
      cashPaidPkr: 0,
      netUdhaarChange: 0,
      transactionType: 'PAYMENT_RECEIVED',
    });
  });

  it('throws friendly GeminiServiceError on empty, blocked, or malformed outputs', () => {
    expect(() => parseGeminiApiResponse({}, 'text')).toThrow(GeminiServiceError);
    expect(() => parseGeminiApiResponse({ candidates: [] }, 'text')).toThrow(
      GeminiServiceError,
    );
    expect(() =>
      parseGeminiApiResponse({ promptFeedback: { blockReason: 'SAFETY' } }, 'text'),
    ).toThrow(GeminiServiceError);
    expect(() =>
      parseGeminiApiResponse(makeGeminiSuccessResponse('not valid json {{{'), 'text'),
    ).toThrow(GeminiServiceError);
    expect(() =>
      parseGeminiApiResponse(
        makeGeminiSuccessResponse(
          JSON.stringify({
            detected_transcript: 'nothing',
            confidence_note: '',
            transactions: [],
          }),
        ),
        'text',
      ),
    ).toThrow(GeminiServiceError);
  });
});

describe('parseUrduText / parseVoiceAudio / parseRegisterPhoto network routing & error handling', () => {
  const validPayloadJson = JSON.stringify({
    detected_transcript: 'Ustad Aslam ne 1000 cash jama karwaya',
    confidence_note: 'Clear entry.',
    transactions: [
      {
        customer_name: 'Ustad Aslam',
        matched_existing_customer: true,
        items_summary: 'Cash vasooli',
        total_purchase_pkr: 0,
        cash_paid_pkr: 1000,
        net_udhaar_change: -1000,
        transaction_type: 'PAYMENT_RECEIVED',
        polite_urdu_reminder: 'Assalam-o-Alaikum Ustad Aslam, Rs. 1,000 mil gaye.',
      },
    ],
  });

  it('parseUrduText sends POST to /api/gemini in proxy mode', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeMockFetchResponse(makeGeminiSuccessResponse(validPayloadJson)));

    const result = await parseUrduText({
      text: 'Ustad Aslam ne 1000 cash diya',
      existingCustomers: ['Tariq Bhai', 'Ustad Aslam'],
      settings: { apiKey: '', useProxy: true },
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const firstCall = mockFetch.mock.calls[0];
    expect(firstCall).toBeDefined();
    const calledUrl = firstCall?.[0];
    const calledInit = firstCall?.[1];
    expect(calledUrl).toBe(GEMINI_PROXY_PATH);
    expect(calledInit?.method).toBe('POST');

    const sentBody = JSON.parse(String(calledInit?.body ?? '{}')) as {
      contents: Array<{ parts: Array<{ text?: string }> }>;
    };
    expect(sentBody.contents[0]?.parts[0]?.text).toContain('Ustad Aslam');
    expect(result.source).toBe('text');
    expect(result.transactions[0]?.netUdhaarChange).toBe(-1000);
  });

  it('parseVoiceAudio posts inline audio to direct Google Gemini URL when user key is active', async () => {
    const userKey = 'AIzaSyDirectVoiceSecret99';
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeMockFetchResponse(makeGeminiSuccessResponse(validPayloadJson)));

    const result = await parseVoiceAudio({
      base64: 'UklGRiQAAABXQVZFZm10',
      mimeType: 'audio/webm',
      existingCustomers: ['Ustad Aslam'],
      settings: { apiKey: userKey, useProxy: false },
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const firstCall = mockFetch.mock.calls[0];
    expect(firstCall).toBeDefined();
    const calledUrl = firstCall?.[0];
    const calledInit = firstCall?.[1];
    expect(calledUrl).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(userKey)}`,
    );

    const sentBody = JSON.parse(String(calledInit?.body ?? '{}')) as {
      contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
    };
    const inlinePart = sentBody.contents[0]?.parts.find((p) => p.inlineData);
    expect(inlinePart?.inlineData).toEqual({
      mimeType: 'audio/webm',
      data: 'UklGRiQAAABXQVZFZm10',
    });
    expect(result.source).toBe('voice');
  });

  it('parseRegisterPhoto posts resized image inlineData and returns register_scan source', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeMockFetchResponse(makeGeminiSuccessResponse(validPayloadJson)));

    const result = await parseRegisterPhoto({
      base64: '/9j/4AAQSkZJRgABAQAAAQABAAD',
      mimeType: 'image/jpeg',
      existingCustomers: ['Tariq Bhai'],
      settings: { apiKey: '', useProxy: true },
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const firstCall = mockFetch.mock.calls[0];
    expect(firstCall).toBeDefined();
    const calledUrl = firstCall?.[0];
    const calledInit = firstCall?.[1];
    expect(calledUrl).toBe(GEMINI_PROXY_PATH);

    const sentBody = JSON.parse(String(calledInit?.body ?? '{}')) as {
      contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
    };
    const inlinePart = sentBody.contents[0]?.parts.find((p) => p.inlineData);
    expect(inlinePart?.inlineData).toEqual({
      mimeType: 'image/jpeg',
      data: '/9j/4AAQSkZJRgABAQAAAQABAAD',
    });
    expect(result.source).toBe('register_scan');
  });

  it('handles HTTP 401, 429, and 500 cleanly without leaking the API key', async () => {
    const secretKey = 'AIzaSySUPER_SECRET_DO_NOT_LEAK_777';

    for (const status of [401, 429, 500] as const) {
      const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
        makeMockFetchResponse(
          {
            error: {
              message: `Request failed for key ${secretKey} with status ${status}`,
            },
          },
          status,
        ),
      );

      let caughtError: unknown;
      try {
        await parseUrduText({
          text: 'Tariq bhai 500 udhaar',
          existingCustomers: ['Tariq Bhai'],
          settings: { apiKey: secretKey, useProxy: false },
          fetchImpl: mockFetch,
        });
      } catch (error: unknown) {
        caughtError = error;
      }

      expect(caughtError).toBeInstanceOf(GeminiServiceError);
      const serviceError = caughtError as GeminiServiceError;
      expect(serviceError.statusCode).toBe(status);
      expect(serviceError.message).not.toContain(secretKey);
      expect(serviceError.message.length).toBeGreaterThan(10);
    }
  });

  it('throws GeminiServiceError immediately when unconfigured without calling fetch', async () => {
    const mockFetch = vi.fn<typeof fetch>();

    await expect(
      parseUrduText({
        text: 'Tariq bhai 500 udhaar',
        existingCustomers: ['Tariq Bhai'],
        settings: { apiKey: '', useProxy: false },
        envApiKey: '',
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(GeminiServiceError);

    expect(mockFetch).not.toHaveBeenCalled();
  });
});
