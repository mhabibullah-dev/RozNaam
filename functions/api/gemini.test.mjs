import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CORS_HEADERS,
  handleGeminiPost,
  onRequestOptions,
  onRequestPost,
} from './gemini.js';

function assertCorsHeaders(response) {
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(
    response.headers.get('Access-Control-Allow-Methods'),
    'POST, OPTIONS',
  );
  assert.equal(
    response.headers.get('Access-Control-Allow-Headers'),
    'Content-Type',
  );
}

function makePostRequest(body, { raw = false } = {}) {
  return new Request('https://roznaam.pages.dev/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });
}

test('onRequestOptions returns 204 with required CORS headers', async () => {
  const response = await onRequestOptions();
  assert.equal(response.status, 204);
  assertCorsHeaders(response);
  assert.deepEqual(CORS_HEADERS, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
});

test('missing or blank GEMINI_API_KEY returns 500 with helpful error message', async () => {
  let fetchCalled = false;
  const mockFetch = async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  };

  for (const env of [undefined, {}, { GEMINI_API_KEY: '' }, { GEMINI_API_KEY: '   ' }]) {
    const response = await handleGeminiPost(
      makePostRequest({ contents: [{ parts: [{ text: 'hello' }] }] }),
      env,
      mockFetch,
    );
    assert.equal(response.status, 500);
    assertCorsHeaders(response);
    const data = await response.json();
    assert.equal(
      data.error,
      'Server Gemini API key is not configured. Add GEMINI_API_KEY in Cloudflare Pages settings or enter a personal key in Settings.',
    );
  }
  assert.equal(fetchCalled, false);
});

test('invalid JSON body returns 400 with CORS headers', async () => {
  let fetchCalled = false;
  const response = await handleGeminiPost(
    makePostRequest('{not valid json', { raw: true }),
    { GEMINI_API_KEY: 'test-secret-key' },
    async () => {
      fetchCalled = true;
      return new Response('{}');
    },
  );

  assert.equal(response.status, 400);
  assertCorsHeaders(response);
  const data = await response.json();
  assert.equal(typeof data.error, 'string');
  assert.ok(data.error.length > 0);
  assert.equal(fetchCalled, false);
});

test('missing or empty contents returns 400 with CORS headers', async () => {
  let fetchCalled = false;
  const mockFetch = async () => {
    fetchCalled = true;
    return new Response('{}');
  };

  for (const payload of [{}, { contents: [] }, { contents: 'not-an-array' }, null]) {
    const response = await handleGeminiPost(
      makePostRequest(payload),
      { GEMINI_API_KEY: 'test-secret-key' },
      mockFetch,
    );
    assert.equal(response.status, 400);
    assertCorsHeaders(response);
    const data = await response.json();
    assert.equal(typeof data.error, 'string');
    assert.ok(data.error.length > 0);
  }
  assert.equal(fetchCalled, false);
});

test('valid POST forwards contents, system_instruction, and generationConfig to gemini-2.5-flash and returns 200 JSON + CORS', async () => {
  const secretKey = 'AIzaSyTest+Key/With=SpecialChars';
  let capturedUrl = '';
  let capturedInit = null;

  const mockGeminiResponse = {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                detected_transcript: 'Tariq Bhai 500 vasooli',
                confidence_note: 'Clear entry',
                transactions: [],
              }),
            },
          ],
        },
      },
    ],
  };

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return new Response(JSON.stringify(mockGeminiResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const requestPayload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Tariq Bhai ne 500 diye' }],
      },
    ],
    system_instruction: {
      parts: [{ text: 'You are RozNaam.' }],
    },
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
    unexpectedField: 'should-not-be-forwarded',
  };

  const response = await handleGeminiPost(
    makePostRequest(requestPayload),
    { GEMINI_API_KEY: secretKey },
    mockFetch,
  );

  assert.equal(response.status, 200);
  assertCorsHeaders(response);
  assert.equal(
    capturedUrl,
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(secretKey)}`,
  );
  assert.equal(capturedInit.method, 'POST');
  assert.equal(capturedInit.headers['Content-Type'], 'application/json');

  const forwardedBody = JSON.parse(capturedInit.body);
  assert.deepEqual(forwardedBody, {
    contents: requestPayload.contents,
    system_instruction: requestPayload.system_instruction,
    generationConfig: requestPayload.generationConfig,
  });
  assert.equal('unexpectedField' in forwardedBody, false);

  const responseBody = await response.json();
  assert.deepEqual(responseBody, mockGeminiResponse);
});

test('upstream 429 and 401 errors pass status cleanly and never leak the secret API key', async () => {
  const secretKey = 'AIzaSySuperSecretKey_12345+6789';
  const encodedKey = encodeURIComponent(secretKey);

  for (const statusCode of [429, 401]) {
    const upstreamError = {
      error: {
        code: statusCode,
        message: `Request failed for key ${secretKey} (url param key=${encodedKey})`,
        status: statusCode === 429 ? 'RESOURCE_EXHAUSTED' : 'UNAUTHENTICATED',
      },
    };

    const response = await handleGeminiPost(
      makePostRequest({ contents: [{ parts: [{ text: 'test' }] }] }),
      { GEMINI_API_KEY: secretKey },
      async () =>
        new Response(JSON.stringify(upstreamError), {
          status: statusCode,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    assert.equal(response.status, statusCode);
    assertCorsHeaders(response);

    const text = await response.text();
    assert.equal(text.includes(secretKey), false);
    assert.equal(text.includes(encodedKey), false);
    assert.ok(text.includes('[REDACTED]'));

    const parsed = JSON.parse(text);
    assert.equal(parsed.error.code, statusCode);
  }
});

test('upstream fetch rejection returns 502 with clean JSON error and CORS headers', async () => {
  const secretKey = 'AIzaSyNetworkErrorSecretKey';
  const response = await handleGeminiPost(
    makePostRequest({ contents: [{ parts: [{ text: 'test' }] }] }),
    { GEMINI_API_KEY: secretKey },
    async () => {
      throw new TypeError(`fetch failed for key=${secretKey}`);
    },
  );

  assert.equal(response.status, 502);
  assertCorsHeaders(response);

  const text = await response.text();
  assert.equal(text.includes(secretKey), false);

  const data = JSON.parse(text);
  assert.deepEqual(data, {
    error: 'Unable to reach Gemini API right now. Please try again.',
  });
});

test('onRequestPost delegates to handleGeminiPost with context request and env', async () => {
  const response = await onRequestPost({
    request: makePostRequest({ contents: [{ parts: [{ text: 'test' }] }] }),
    env: {},
  });

  assert.equal(response.status, 500);
  assertCorsHeaders(response);
  const data = await response.json();
  assert.equal(
    data.error,
    'Server Gemini API key is not configured. Add GEMINI_API_KEY in Cloudflare Pages settings or enter a personal key in Settings.',
  );
});
