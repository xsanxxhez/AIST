import * as mammoth from 'mammoth';
import PDFParser from 'pdf2json';

const maxCharacters = 10000;
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function attachmentType(file: File) {
  const hints: Record<string, string> = {
    pdf: 'application/pdf',
    docx: docxType,
    txt: 'text/plain',
    md: 'text/markdown',
    json: 'application/json',
  };
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  return hints[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? file.type;
}

export function acceptsAttachment(mimeType: string) {
  return mimeType === 'application/pdf' || mimeType === docxType ||
    mimeType === 'application/json' || mimeType.startsWith('text/') || mimeType.startsWith('image/');
}

function readPdf(buffer: Buffer): Promise<string> {
  const parser = new PDFParser(null, true);
  return new Promise<string>((resolve, reject) => {
    parser.once('pdfParser_dataReady', () => resolve(parser.getRawTextContent()));
    parser.once('pdfParser_dataError', reject);
    parser.parseBuffer(buffer);
  }).finally(() => parser.destroy());
}

export async function extractAttachmentText(buffer: Buffer, mimeType: string) {
  if (mimeType.startsWith('image/')) return '';

  const text = mimeType === 'application/pdf' ? await readPdf(buffer)
    : mimeType === docxType ? (await mammoth.extractRawText({ buffer })).value
      : buffer.toString('utf-8');

  return text.replace(/^-+Page \(\d+\) Break-+$/gm, '').trim().slice(0, maxCharacters);
}
