import { NextResponse } from 'next/server';

import { errorResponse, readJson } from '@/lib/respond';
import { characterSchema } from '@/lib/schemas';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET() {
  const studio = await getStudio();
  const characters = await studio.listCharacters();
  return NextResponse.json({ characters });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = characterSchema.safeParse(body.value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.') ?? 'body';
    return errorResponse({
      code: 'invalid_request',
      message: first?.message ?? 'The character request is not valid.',
      recovery: {
        remediation: `Fix "${field}" and send the request again.`,
        retry: 'changed_request',
      },
      field,
    });
  }

  const studio = await getStudio();
  const result = await studio.createCharacter(parsed.data);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ character: result.value });
}
