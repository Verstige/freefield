import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/respond';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function POST(
  _request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  const studio = await getStudio();
  const result = await studio.validateCredential(provider);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ credential: result.value });
}
