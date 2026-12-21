import { NextResponse } from 'next/server';

import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET() {
  const studio = await getStudio();
  const providers = studio.listProviders();
  const models = studio.listModels();
  const credentials = await studio.listCredentials();

  return NextResponse.json({ providers, models, credentials });
}
