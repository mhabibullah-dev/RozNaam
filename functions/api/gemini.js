const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_BASE_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
});

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function sanitizeSecrets(text, apiKey) {
  if (typeof text !== 'string' || !text || !apiKey) {
    return text;
  }
  const encodedKey = encodeURIComponent(apiKey);
  return text.split(apiKey).join('[REDACTED]').split(encodedKey).join('[REDACTED]');
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function handleGeminiPost(request, env, fetchImpl = fetch) {
  const apiKey = typeof env?.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Server Gemini API key is not configured. Add GEMINI_API_KEY in Cloudflare Pages settings or enter a personal key in Settings.',
      },
      500,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { error: 'Invalid JSON request body.' },
      400,
    );
  }

  if (!body || !Array.isArray(body.contents) || body.contents.length === 0) {
    return jsonResponse(
      { error: 'Request body must include a non-empty contents array.' },
      400,
    );
  }

  const upstreamPayload = {
    contents: body.contents,
  };
  const systemInstruction = body.system_instruction ?? body.systemInstruction;
  if (systemInstruction !== undefined) {
    upstreamPayload.system_instruction = systemInstruction;
  }
  if (body.generationConfig !== undefined) {
    upstreamPayload.generationConfig = body.generationConfig;
  }

  const upstreamUrl = `${GEMINI_BASE_URL}?key=${encodeURIComponent(apiKey)}`;

  let upstreamResponse;
  try {
    upstreamResponse = await fetchImpl(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(upstreamPayload),
    });
  } catch {
    return jsonResponse(
      { error: 'Unable to reach Gemini API right now. Please try again.' },
      502,
    );
  }

  const rawText = sanitizeSecrets(await upstreamResponse.text(), apiKey);

  try {
    const parsed = JSON.parse(rawText);
    return jsonResponse(parsed, upstreamResponse.status);
  } catch {
    return jsonResponse(
      {
        error: 'Upstream Gemini API returned a non-JSON response.',
        status: upstreamResponse.status,
      },
      upstreamResponse.ok ? 502 : upstreamResponse.status,
    );
  }
}

export async function onRequestPost(context) {
  return handleGeminiPost(context?.request, context?.env);
}
