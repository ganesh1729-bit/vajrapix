import type { BatchInput } from '../../types/v2';

export async function readBatchFiles(files: readonly File[], current: () => boolean) {
  const entries: BatchInput[] = [];
  for (const [index, file] of files.entries()) {
    const base = { id: String(index), filename: file.name };
    try {
      entries.push({ ...base, mimeType: file.type, bytes: await file.arrayBuffer() });
    } catch {
      entries.push({ ...base, originalBytes: file.size, readError: 'Could not read this file. Select it again.' });
    }
    if (!current()) return null;
  }
  return entries;
}
