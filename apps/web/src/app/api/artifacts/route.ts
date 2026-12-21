import { NextResponse } from 'next/server';

import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET() {
  const studio = await getStudio();
  const artifacts = await studio.listArtifacts();
  return NextResponse.json({ artifacts });
}
