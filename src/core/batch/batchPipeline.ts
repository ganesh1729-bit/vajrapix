import { zipSync } from 'fflate';
import type { BatchFileEntry, BatchInput, BatchItemResult, BatchProgress, BatchRunResult } from '../../types/v2';

type Output = Pick<Extract<BatchItemResult, { ok: true }>, 'outputName' | 'bytes'>;
export type BatchProcessor = (entry: BatchFileEntry) => Output | Promise<Output>;

function uniqueName(path: string, used: Set<string>): string {
  // Flatten both POSIX and Windows paths before assigning collision suffixes.
  const leaf = path.normalize('NFC').split(/[\\/]/).pop() ?? '';
  let name = leaf.replace(/[<>:"|?*\p{Cc}]/gu, '_').trim().replace(/[. ]+$/, '') || 'output';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) || name === '__proto__') {
    name = '_' + name;
  }
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && name.length - dot <= 16 ? name.slice(dot) : '';
  const stem = Array.from(name.slice(0, name.length - extension.length));
  // Reserve room for both the output extension and the collision suffix.
  for (let i = 0; ; i++) {
    const suffix = i ? ' (' + i + ')' : '';
    const candidate = stem.slice(0, 200 - extension.length - suffix.length).join('') + suffix + extension;
    const key = candidate.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    return candidate;
  }
}

export async function batchPipeline(
  entries: readonly BatchInput[],
  processor: BatchProcessor,
  onProgress?: (progress: BatchProgress) => void,
): Promise<BatchRunResult> {
  const items: BatchItemResult[] = [];
  const files: Record<string, Uint8Array> = Object.create(null);
  const used = new Set<string>();
  let totalInputBytes = 0;
  let totalOutputBytes = 0;
  let succeeded = 0;

  for (const entry of entries) {
    const originalBytes = 'readError' in entry ? entry.originalBytes : entry.bytes.byteLength;
    const base = { id: entry.id, inputName: entry.filename, originalBytes };
    totalInputBytes += base.originalBytes;
    try {
      if ('readError' in entry) throw new Error(entry.readError);
      const output = await processor(entry);
      const bytes = output.bytes;
      const data = new Uint8Array(bytes);
      const outputName = uniqueName(output.outputName, used);
      files[outputName] = data;
      items.push({ ...base, ok: true, outputName, bytes, outputBytes: data.byteLength });
      totalOutputBytes += data.byteLength;
      succeeded++;
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      items.push({ ...base, ok: false, outputBytes: 0, error: error || 'Could not process this file.' });
    }
    onProgress?.({
      total: entries.length, completed: items.length,
      currentId: base.id, currentFilename: base.inputName,
    });
  }
  return {
    items, totalInputBytes, totalOutputBytes, succeeded, failed: items.length - succeeded,
    zipBytes: succeeded ? zipSync(files, { level: 0 }).buffer : null,
  };
}
