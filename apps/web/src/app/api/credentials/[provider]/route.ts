import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/respond';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  const studio = await getStudio();
  const result = await studio.removeCredential(provider);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ removed: result.value });
}
