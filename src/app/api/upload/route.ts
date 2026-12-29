import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { acceptsAttachment, attachmentType, extractAttachmentText } from '@/lib/fileProcessor'

export const maxDuration = 30

const maxUploadBytes = 4 * 1024 * 1024

export async function POST(request: NextRequest) {
  const token = await getToken({ req: request })
  if (!token?.sub) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })

  const contentLength = Number(request.headers.get('content-length'))
  if (contentLength > maxUploadBytes + 65536) {
    return NextResponse.json({ error: 'Files must be 4 MiB or smaller.' }, { status: 413 })
  }
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File) || !file.size) {
    return NextResponse.json({ error: 'Select a nonempty file.' }, { status: 400 })
  }
  if (file.size > maxUploadBytes) {
    return NextResponse.json({ error: 'Files must be 4 MiB or smaller.' }, { status: 413 })
  }

  const mimeType = attachmentType(file)
  if (!acceptsAttachment(mimeType)) {
    return NextResponse.json(
      { error: 'Choose a PDF, DOCX, text, Markdown or JSON document.' },
      { status: 415 },
    )
  }

  try {
    const content = await extractAttachmentText(Buffer.from(await file.arrayBuffer()), mimeType)
    if (!content) {
      return NextResponse.json(
        { error: 'No readable text found. Scanned documents require OCR first.' },
        { status: 422 },
      )
    }
    return NextResponse.json(
      {
        success: true,
        file: { originalName: file.name, size: file.size, mimeType, content },
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch {
    return NextResponse.json({ error: 'Unable to read this file.' }, { status: 422 })
  }
}
