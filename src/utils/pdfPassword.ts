export const PDF_CHARACTER_ERROR =
  'PDF passwords cannot use these characters. Remove emoji or special characters, or choose a .vj vault.';

export function pdfPasswordError(password: string): string | null {
  // PDFKit applies SASLprep before truncating the UTF-8 byte sequence.
  const prepared = password.replace(/[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000]/gu, ' ')
    .replace(/\u00ad|\u034f|\u1806|[\u180b-\u180d]|\u200c|\u200d|\u2060|[\ufe00-\ufe0f]|\ufeff/gu, '')
    .normalize('NFKC');
  if (!prepared || /[\p{Cc}\p{Cs}\p{Co}\p{Cn}\u{1f000}-\u{1ffff}]/u.test(prepared)) {
    return PDF_CHARACTER_ERROR;
  }
  if (new TextEncoder().encode(password).length > 127 || new TextEncoder().encode(prepared).length > 127) {
    return 'PDF passwords must fit in 127 UTF-8 bytes. Shorten the password or choose a .vj vault.';
  }
  return null;
}
