import { readFile } from 'node:fs/promises';

import { errorResponse } from '@/lib/respond';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const studio = await getStudio();
  const result = await studio.getArtifact(id);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  const artifact = result.value;

  try {
    const bytes = await readFile(artifact.uri);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': artifact.mimeType,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'private, max-age=3600',
        'Content-Disposition': `inline; filename="${artifact.id}"`,
      },
    });
  } catch {
    return errorResponse({
      code: 'artifact_missing',
      artifactId: artifact.id,
      locator: artifact.uri,
      message: 'The artifact record exists but its file is gone from disk.',
      recovery: {
        remediation:
          'Run the job again to produce a fresh copy, or clear the artifact record from the data directory.',
        retry: 'changed_request',
      },
    });
  }
}
