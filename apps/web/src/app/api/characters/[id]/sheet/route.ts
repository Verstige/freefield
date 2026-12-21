import { NextResponse } from 'next/server';

import { errorResponse, readJson } from '@/lib/respond';
import { sheetRequestSchema } from '@/lib/schemas';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = sheetRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.') ?? 'body';
    return errorResponse({
      code: 'invalid_request',
      message: first?.message ?? 'The sheet request is not valid.',
      recovery: {
        remediation: 'Send {"styleId": "shonen-hero"} with one of the preset ids from /api/styles.',
        retry: 'changed_request',
      },
      field,
    });
  }

  const studio = await getStudio();
  const result = await studio.buildCharacterSheet(id, parsed.data.styleId);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ character: result.value.character, views: result.value.views });
}
