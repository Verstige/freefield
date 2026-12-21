import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { NextResponse } from 'next/server';

import { errorResponse, invalidRequest } from '@/lib/respond';
import { dataDir } from '@/lib/studio';

export const dynamic = 'force-dynamic';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function safeName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '-');
  return base.length > 0 ? base : 'upload';
}

function stem(name: string): string {
  return safeName(name).replace(/\.[a-zA-Z0-9]+$/, '') || 'upload';
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return invalidRequest(
      'The upload body could not be read as multipart form data.',
      'Send the file as a multipart form field named "file".',
      'file',
    );
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return invalidRequest(
      'The request carried no file.',
      'Attach one image in a multipart form field named "file" and send the request again.',
      'file',
    );
  }

  if (file.size === 0) {
    return invalidRequest(
      'The uploaded file is empty.',
      'Choose an image with content in it and upload it again.',
      'file',
    );
  }

  const mimeType = file.type || 'application/octet-stream';
  const extension = EXTENSION_BY_MIME[mimeType] ?? path.extname(file.name) ?? '';
  const directory = path.join(dataDir, 'uploads');
  await mkdir(directory, { recursive: true });

  const id = `upl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const fileName = `${id}-${stem(file.name)}${extension}`;
  const target = path.join(directory, fileName);
  const bytes = new Uint8Array(await file.arrayBuffer());
  await writeFile(target, bytes);

  return NextResponse.json({
    upload: {
      id,
      path: target,
      name: file.name,
      mimeType,
      bytes: bytes.byteLength,
    },
  });
}
