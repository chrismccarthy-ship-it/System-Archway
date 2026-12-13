// Validation of uploaded import payloads (images and PDFs) before anything is sent to a model.
//
// Uploaded content is untrusted. The declared media type is never believed on its own: the
// bytes must carry the matching signature, stay under the size limits, and decode as strict
// base64. SVG is refused on purpose: it is XML that can carry script and external references,
// and no vision model takes it as an image.
import { createHash } from 'node:crypto';

const MB = 1024 * 1024;
const envInt = (name, fallback, max) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};

/** Limits are read at call time so tests and deployments can lower them. Hard caps keep a
 *  misconfigured environment from raising them past what one serverless request can carry. */
export const limits = () => ({
  // Vercel rejects request bodies over 4.5 MB, and base64 adds a third, so 3 MB of file is the
  // most one upload can be while leaving room for the JSON around it.
  maxFileBytes: envInt('ARCHWAY_IMPORT_MAX_FILE_BYTES', 3 * MB, 3 * MB),
  maxRequestBytes: envInt('ARCHWAY_IMPORT_MAX_REQUEST_BYTES', Math.floor(4.4 * MB), Math.floor(4.4 * MB)),
  maxImageSide: envInt('ARCHWAY_IMPORT_MAX_IMAGE_SIDE', 8000, 12000),
  maxPageImages: envInt('ARCHWAY_IMPORT_MAX_PAGE_IMAGES', 3, 6),
  maxPdfPages: envInt('ARCHWAY_IMPORT_PDF_MAX_PAGES', 3, 6),
  maxPdfDocumentPages: envInt('ARCHWAY_IMPORT_PDF_MAX_DOCUMENT_PAGES', 200, 1000),
});

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const PDF_TYPE = 'application/pdf';

/** An error the endpoint turns into a specific HTTP status. */
export class ImportError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ImportError';
    this.status = status;
    this.code = code;
  }
}

const startsWith = (buf, bytes, offset = 0) => bytes.every((b, i) => buf[offset + i] === b);

/** Identify a file by its leading bytes. Returns a media type or null. */
export function sniff(buf) {
  if (buf.length >= 8 && startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (buf.length >= 3 && startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (buf.length >= 6 && (buf.toString('latin1', 0, 6) === 'GIF87a' || buf.toString('latin1', 0, 6) === 'GIF89a')) return 'image/gif';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  // The PDF header may be preceded by a little junk; readers accept it within the first 1 KB.
  if (buf.subarray(0, 1024).includes('%PDF-')) return PDF_TYPE;
  return null;
}

/** Pixel size of a PNG, JPEG, GIF or WebP, or null when the header cannot be read. */
export function imageSize(buf, type) {
  try {
    if (type === 'image/png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (type === 'image/gif') return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    if (type === 'image/webp') {
      const kind = buf.toString('latin1', 12, 16);
      if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) }; }
      return null;
    }
    if (type === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i += 1; continue; }
        const marker = buf[i + 1];
        if (marker === 0xff) { i += 1; continue; }
        // Start-of-frame markers hold the size; C4, C8 and CC are not frames.
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch { /* fall through */ }
  return null;
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Decode strict base64 (a data: URL prefix is tolerated). Throws ImportError on anything else. */
export function decodeBase64(data, what = 'file') {
  if (typeof data !== 'string' || !data) throw new ImportError(400, 'missing_data', `The ${what} has no data.`);
  const m = /^data:[^;,]*;base64,/.exec(data);
  const b64 = m ? data.slice(m[0].length) : data;
  const { maxFileBytes } = limits();
  // Check the encoded length first so an oversized upload is refused before it is decoded.
  if (b64.length > Math.ceil(maxFileBytes / 3) * 4 + 4) {
    throw new ImportError(413, 'file_too_large', `The ${what} is larger than the ${(maxFileBytes / MB).toFixed(1)} MB limit.`);
  }
  if (b64.length % 4 !== 0 || !BASE64.test(b64)) throw new ImportError(400, 'bad_encoding', `The ${what} is not valid base64.`);
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) throw new ImportError(400, 'missing_data', `The ${what} is empty.`);
  if (buf.length > maxFileBytes) throw new ImportError(413, 'file_too_large', `The ${what} is larger than the ${(maxFileBytes / MB).toFixed(1)} MB limit.`);
  return buf;
}

const safeName = (s, fallback) => String(s ?? '').replace(/[^\w .()-]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || fallback;

/**
 * Validate one uploaded image. `expectedTypes` narrows what is accepted.
 * Returns { mediaType, bytes, sha256, width, height, base64, filename }.
 */
export function validateImage({ data, mediaType, filename } = {}, what = 'image') {
  const buf = decodeBase64(data, what);
  const actual = sniff(buf);
  const declared = String(mediaType || '').toLowerCase().replace('image/jpg', 'image/jpeg');
  if (!actual || !IMAGE_TYPES.includes(actual)) {
    throw new ImportError(415, 'unsupported_format', `The ${what} is not a supported format. Use PNG, JPEG, WebP or GIF${declared === 'image/svg+xml' ? ' (SVG is not accepted for extraction)' : ''}.`);
  }
  if (declared && declared !== actual) {
    throw new ImportError(415, 'type_mismatch', `The ${what} says it is ${declared} but its contents are ${actual}.`);
  }
  const size = imageSize(buf, actual);
  const { maxImageSide } = limits();
  if (!size || !size.width || !size.height) throw new ImportError(415, 'unreadable_image', `The ${what} header could not be read.`);
  if (size.width > maxImageSide || size.height > maxImageSide) {
    throw new ImportError(413, 'image_too_large', `The ${what} is ${size.width}×${size.height} pixels. The limit is ${maxImageSide} on a side.`);
  }
  return {
    mediaType: actual, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'),
    width: size.width, height: size.height, base64: buf.toString('base64'), filename: safeName(filename, 'diagram'),
  };
}

/** Validate an uploaded PDF. Returns { mediaType, bytes, sha256, buffer, filename }. */
export function validatePdf({ data, mediaType, filename } = {}) {
  const buf = decodeBase64(data, 'PDF');
  const declared = String(mediaType || '').toLowerCase();
  if (sniff(buf) !== PDF_TYPE) throw new ImportError(415, 'unsupported_format', 'The file is not a PDF.');
  if (declared && declared !== PDF_TYPE) throw new ImportError(415, 'type_mismatch', `The file says it is ${declared} but its contents are a PDF.`);
  return { mediaType: PDF_TYPE, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), buffer: buf, filename: safeName(filename, 'document.pdf') };
}

/** Read a JSON request body with a byte limit. Vercel hands over a parsed body; the local server does not. */
export async function readLimitedJson(req) {
  const { maxRequestBytes } = limits();
  const tooLarge = () => new ImportError(413, 'request_too_large', `The request is larger than the ${(maxRequestBytes / MB).toFixed(1)} MB limit.`);
  const declared = Number(req.headers?.['content-length']);
  if (Number.isFinite(declared) && declared > maxRequestBytes) throw tooLarge();
  const type = String(req.headers?.['content-type'] || '').toLowerCase();
  if (type && !type.startsWith('application/json')) throw new ImportError(415, 'unsupported_content_type', 'Send the upload as application/json.');
  let parsed;
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) parsed = req.body;
  else if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(req.body) > maxRequestBytes) throw tooLarge();
    try { parsed = JSON.parse(String(req.body) || '{}'); } catch { throw new ImportError(400, 'bad_json', 'The request body is not valid JSON.'); }
  } else {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxRequestBytes) throw tooLarge();
      chunks.push(chunk);
    }
    try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new ImportError(400, 'bad_json', 'The request body is not valid JSON.'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new ImportError(400, 'bad_json', 'The request body must be a JSON object.');
  return parsed;
}
