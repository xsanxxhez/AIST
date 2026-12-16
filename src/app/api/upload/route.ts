import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { acceptsAttachment, attachmentType, extractAttachmentText } from '@/lib/fileProcessor';

export const maxDuration = 30;

const maxUploadBytes = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const token = await getToken({ req: request });
  if (!token?.sub) return NextResponse.json({ error: 'Не авторизован' }, { status: 401 });

  const contentLength = Number(request.headers.get('content-length'));
  if (contentLength > maxUploadBytes + 65536) {
    return NextResponse.json({ error: 'Размер файла не должен превышать 4 МБ' }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || !file.size) {
    return NextResponse.json({ error: 'Выберите непустой файл' }, { status: 400 });
  }
  if (file.size > maxUploadBytes) {
    return NextResponse.json({ error: 'Размер файла не должен превышать 4 МБ' }, { status: 413 });
  }

  const mimeType = attachmentType(file);
  if (!acceptsAttachment(mimeType)) {
    return NextResponse.json({ error: 'Поддерживаются PDF, DOCX, текст, JSON и изображения' }, { status: 415 });
  }

  try {
    const content = await extractAttachmentText(Buffer.from(await file.arrayBuffer()), mimeType);
    if (!content && !mimeType.startsWith('image/')) {
      return NextResponse.json({ error: 'В файле не найден текст для чтения' }, { status: 422 });
    }
    return NextResponse.json({
      success: true,
      file: { originalName: file.name, size: file.size, mimeType, content },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Не удалось прочитать файл' }, { status: 422 });
  }
}
