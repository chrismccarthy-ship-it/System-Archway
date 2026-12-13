// Native PDF text extraction with pdf.js (pdfjs-dist, Apache-2.0).
//
// Reading the text layer gives the extractor words it does not have to recognise from a
// picture, and gives the server something to check the model's quotes against. Pages are not
// rendered here: drawing a page needs a canvas library with native code, which is a poor fit
// for a serverless function. The browser renders the page (it has to anyway, for the tracing
// underlay) and sends that picture alongside.
//
// A PDF is untrusted input to a parser. Script evaluation is switched off, and only text is read.
import { ImportError } from './media.mjs';

export async function readPdf(buffer, { maxDocumentPages = 200 } = {}) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer), // a copy: pdf.js takes ownership of the array it is given
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      stopAtErrors: true,
      verbosity: 0,
    }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') throw new ImportError(422, 'pdf_encrypted', 'The PDF is password-protected. Remove the password and try again.');
    throw new ImportError(422, 'pdf_unreadable', 'The PDF could not be read. It may be damaged.');
  }
  if (doc.numPages > maxDocumentPages) {
    const pages = doc.numPages;
    await doc.destroy();
    throw new ImportError(413, 'pdf_too_long', `The PDF has ${pages} pages. The limit is ${maxDocumentPages}.`);
  }
  return {
    pageCount: doc.numPages,
    /** Text of one page (1-based), in reading order as the file stores it. Empty for a scanned page. */
    async pageText(pageNumber) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      let out = '';
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        out += item.str + (item.hasEOL ? '\n' : ' ');
      }
      return out.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
    },
    close: () => doc.destroy(),
  };
}
