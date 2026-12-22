import path from 'node:path';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import XLSX from 'xlsx';

export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
export const MAX_DOCUMENT_CHARS = 200_000;

const SUPPORTED_MESSAGE =
  '目前支持 Markdown（.md / .markdown）、纯文本（.txt）、Word（.docx）、PDF 和 Excel（.xlsx / .xls）文件。';

const FORMATS = {
  '.md': { label: 'Markdown', kind: 'text' },
  '.markdown': { label: 'Markdown', kind: 'text' },
  '.txt': { label: '纯文本', kind: 'text' },
  '.docx': { label: 'Word', kind: 'word' },
  '.pdf': { label: 'PDF', kind: 'pdf' },
  '.xlsx': { label: 'Excel', kind: 'excel' },
  '.xls': { label: 'Excel', kind: 'excel' },
  '.xlsm': { label: 'Excel', kind: 'excel' },
};

export class DocumentImportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'DocumentImportError';
    this.status = status;
  }
}

export function importTitleFromName(fileName) {
  const base = String(fileName ?? '').replace(/\\/g, '/').split('/').pop() || '';
  return base.replace(/\.[^.]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 100) || '导入的文档';
}

export function getImportFormat(fileName) {
  const extension = path.extname(String(fileName ?? '')).toLowerCase();
  return FORMATS[extension] ? { ...FORMATS[extension], extension } : null;
}

/** Decode the base64 payload produced by FileReader.readAsDataURL in the browser. */
export function decodeImportData(data) {
  if (typeof data !== 'string' || !data.trim()) {
    throw new DocumentImportError('没有收到文件内容，请重新选择文件。');
  }
  const comma = data.startsWith('data:') ? data.indexOf(',') : -1;
  const encoded = (comma >= 0 ? data.slice(comma + 1) : data).replace(/\s+/g, '');
  if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new DocumentImportError('文件内容格式不正确，请重新选择文件。');
  }
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  const decodedSize = Math.floor((encoded.length * 3) / 4) - padding;
  if (decodedSize > MAX_IMPORT_BYTES) {
    throw new DocumentImportError('文件超过 20MB，建议拆分后再导入。', 413);
  }
  const buffer = Buffer.from(encoded, 'base64');
  if (buffer.length === 0) {
    throw new DocumentImportError('没有收到文件内容，请重新选择文件。');
  }
  return buffer;
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractWord(buffer) {
  try {
    // Keep the document's headings, lists and links, but do not inline images as
    // base64 data URIs — they are not useful in the knowledge base and would
    // quickly eat the 200,000-character budget.
    const result = await mammoth.convertToMarkdown(
      { buffer },
      {
        convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: '', alt: '' })),
      },
    );
    return { content: result.value };
  } catch {
    throw new DocumentImportError('无法读取这份 Word 文档。请确认它是有效的 .docx 文件后重试。');
  }
}

async function extractPdf(buffer) {
  try {
    const result = await pdfParse(buffer);
    return { content: result.text, pages: result.numpages };
  } catch {
    throw new DocumentImportError('无法读取这份 PDF。请确认文件未加密、未损坏后重试。');
  }
}

function extractExcel(buffer) {
  try {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const parts = [];
    const sheetNames = [];
    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
      });
      if (rows.length === 0) continue;
      const width = Math.max(...rows.map((row) => row.length));
      if (width === 0) continue;
      const cleanCell = (value) =>
        String(value ?? '')
          .replace(/\r?\n/g, ' ')
          .replace(/\|/g, '\\|')
          .trim();
      const toRow = (row) =>
        `| ${Array.from({ length: width }, (_, index) => cleanCell(row[index])).join(' | ')} |`;
      const table = [toRow(rows[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`];
      for (let index = 1; index < rows.length; index += 1) table.push(toRow(rows[index]));
      const safeName = String(name).replace(/\s+/g, ' ').trim() || '工作表';
      sheetNames.push(safeName);
      parts.push(`## 工作表：${safeName}\n\n${table.join('\n')}`);
    }
    return { content: parts.join('\n\n'), sheets: sheetNames.length };
  } catch {
    throw new DocumentImportError('无法读取这份 Excel 文件。请确认它是有效的 .xlsx / .xls 文件后重试。');
  }
}

/**
 * Turn an uploaded knowledge document into the Markdown/plain-text content used
 * by the workbench. Throws a user-facing DocumentImportError on unsupported,
 * empty or unreadable files.
 */
export async function extractDocument(fileName, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new DocumentImportError('没有收到文件内容，请重新选择文件。');
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new DocumentImportError('文件超过 20MB，建议拆分后再导入。', 413);
  }
  const extension = path.extname(String(fileName ?? '')).toLowerCase();
  if (extension === '.doc') {
    throw new DocumentImportError('暂不支持旧版 .doc 文件，请在 Word 中另存为 .docx 后导入。', 415);
  }
  const format = getImportFormat(fileName);
  if (!format) throw new DocumentImportError(SUPPORTED_MESSAGE, 415);

  let extracted;
  if (format.kind === 'text') {
    extracted = { content: buffer.toString('utf8').replace(/^\uFEFF/, '') };
  } else if (format.kind === 'word') {
    extracted = await extractWord(buffer);
  } else if (format.kind === 'pdf') {
    extracted = await extractPdf(buffer);
  } else {
    extracted = extractExcel(buffer);
  }

  const normalized = normalizeText(extracted.content);
  if (!normalized) {
    const emptyMessage =
      format.kind === 'pdf'
        ? '没有从这份 PDF 中提取到文字，可能是扫描版。请先做文字识别（OCR）后重试。'
        : format.kind === 'excel'
          ? '这份 Excel 中没有可提取的单元格内容。'
          : format.kind === 'word'
            ? '没有从这份 Word 文档中提取到文字，请确认文件内容完整。'
            : '文件内容为空，换一个文件试试。';
    throw new DocumentImportError(emptyMessage);
  }

  const truncated = normalized.length > MAX_DOCUMENT_CHARS;
  return {
    label: format.label,
    content: truncated ? normalized.slice(0, MAX_DOCUMENT_CHARS) : normalized,
    truncated,
    ...(extracted.pages ? { pages: extracted.pages } : {}),
    ...(extracted.sheets ? { sheets: extracted.sheets } : {}),
  };
}
