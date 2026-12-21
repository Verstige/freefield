import { NextResponse } from 'next/server';

import { errorResponse, readJson, requireString } from '@/lib/respond';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET() {
  const studio = await getStudio();
  const credentials = await studio.listCredentials();
  return NextResponse.json({ credentials });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }
  if (typeof body.value !== 'object' || body.value === null || Array.isArray(body.value)) {
    return errorResponse({
      code: 'invalid_request',
      message: 'The credential request body is not an object.',
      recovery: {
        remediation: 'Send {"provider": "fal", "secret": "..."} and try again.',
        retry: 'changed_request',
      },
      field: 'body',
    });
  }

  const record = body.value as Record<string, unknown>;
  const provider = requireString(record, 'provider');
  if (!provider.ok) {
    return provider.response;
  }
  const secret = requireString(record, 'secret');
  if (!secret.ok) {
    return secret.response;
  }

  const studio = await getStudio();
  const result = await studio.setCredential(provider.value, secret.value);
  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ credential: result.value });
}
