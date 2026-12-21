import { NextResponse } from 'next/server';

import { errorResponse, readJson } from '@/lib/respond';
import { projectSchema } from '@/lib/schemas';
import { getStudio } from '@/lib/studio';

export const dynamic = 'force-dynamic';

export async function GET() {
  const studio = await getStudio();
  const projects = await studio.listProjects();
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }

  const parsed = projectSchema.safeParse(body.value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.') ?? 'body';
    return errorResponse({
      code: 'invalid_request',
      message: first?.message ?? 'The project request is not valid.',
      recovery: {
        remediation: `Fix "${field}" and send the request again.`,
        retry: 'changed_request',
      },
      field,
    });
  }

  const studio = await getStudio();
  const result = await studio.createProject(parsed.data);

  if (!result.ok) {
    return errorResponse(result.error);
  }

  return NextResponse.json({ project: result.value });
}
