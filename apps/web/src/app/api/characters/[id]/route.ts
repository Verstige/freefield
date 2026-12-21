import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/respond';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const studio = await getStudio();
  const result = await studio.getCharacter(id);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ character: result.value });
}
