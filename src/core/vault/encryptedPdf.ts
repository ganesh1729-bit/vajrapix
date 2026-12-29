import { PDF_CHARACTER_ERROR, pdfPasswordError } from '../../utils/pdfPassword';
import { PDF_AES256_VERSION, type EncryptedPdfOptions } from '../../types/vault';

export async function createEncryptedPdf({
  imageBytes, mimeType, userPassword, ownerPassword, pageFit,
}: EncryptedPdfOptions): Promise<Uint8Array> {
  if (!userPassword || !ownerPassword) throw new Error('Enter both PDF passwords.');
  const error = pdfPasswordError(userPassword) ?? pdfPasswordError(ownerPassword);
  if (error) throw new Error(error);
  const bytes = new Uint8Array(imageBytes);
  const png = bytes[0] === 137 && bytes[1] === 80;
  const jpeg = bytes[0] === 255 && bytes[1] === 216;
  if (!(mimeType === 'image/png' ? png : jpeg)) throw new Error('Choose a PNG or JPEG image.');

  const { default: PDFDocument } = await import('pdfkit');
  // PDFKit supports null to skip loading Helvetica. Its declarations omit null and openImage.
  let doc: PDFKit.PDFDocument & { openImage(src: ArrayBuffer): { width: number; height: number } };
  try {
    doc = new PDFDocument({
      autoFirstPage: false,
      font: null as unknown as string,
      pdfVersion: PDF_AES256_VERSION,
      userPassword,
      ownerPassword,
    }) as typeof doc;
  } catch (cause) {
    // PDFKit also checks Unicode 3.2 assignments and bidirectional text rules.
    if (cause instanceof Error && /rfc4013|rfc3454/i.test(cause.message)) throw new Error(PDF_CHARACTER_ERROR);
    throw cause;
  }

  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    doc.on('error', reject);
    doc.on('data', (chunk: Uint8Array) => {
      size += chunk.length;
      chunks.push(chunk);
    });
    doc.on('end', () => {
      const pdf = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        pdf.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(pdf);
    });

    const image = doc.openImage(imageBytes);
    const actual = pageFit === 'actual-size';
    doc.addPage({
      size: actual ? [image.width, image.height] : 'A4',
      layout: !actual && image.width > image.height ? 'landscape' : 'portrait',
      margin: 0,
    });
    const bounds: [number, number] = [doc.page.width, doc.page.height];
    const placement = pageFit === 'cover' ? { cover: bounds } : { fit: bounds };
    // PDFKit accepts its decoded image object, avoiding a second PNG decode.
    doc.image(image as unknown as ArrayBuffer, 0, 0, { ...placement, align: 'center', valign: 'center' });
    doc.end();
  });
}
