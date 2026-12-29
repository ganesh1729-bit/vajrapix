import { useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ConversionOptions, SanitizeOptions } from '../../types/image';
import { extensionForMime, generateSafeFilename, stripFileExtension } from '../../utils/format';
import { imageEngine, terminateImageWorker } from '../../workers/workerClient';
import type { SanitizeResponse } from '../../workers/image.worker';

interface LiveOutput {
  options: ConversionOptions;
  blob: Blob;
  durationMs: number;
  report?: SanitizeResponse;
}

const store = useWorkspaceStore.getState;

export function useLiveExport(options: ConversionOptions, scrub?: boolean) {
  const [output, setOutput] = useState<LiveOutput>();
  const [running, setRunning] = useState(true);
  const [safeId] = useState(() => generateSafeFilename('png').slice(0, -4));
  const [session] = useState(store);
  const { activeTab, originalBuffer, revision, name } = session;
  const extension = extensionForMime(options.format);
  const filename = scrub ? safeId + '.' + extension :
    (stripFileExtension(name) || 'image') + (activeTab === 'sanitizer' ? '_clean.' : '_converted.') + extension;

  const latestName = useRef(filename);
  useEffect(() => {
    latestName.current = filename;
    const state = store();
    if (state.processedMeta && output?.blob === state.processedBlob) {
      useWorkspaceStore.setState({ processedMeta: { ...state.processedMeta, filename } });
    }
  }, [filename, output]);

  useEffect(() => {
    if (!originalBuffer) return;
    let active = true;
    let inFlight = false;
    const clean = activeTab === 'sanitizer';
    const current = () => active && store().originalBuffer === originalBuffer &&
      store().activeTab === activeTab && store().revision === revision;
    setRunning(true);
    setOutput(undefined);
    store().setError(null);
    store().setLoading(true, clean ? 'Verifying clean export…' : 'Converting…');

    const timer = window.setTimeout(async () => {
      if (!current()) return;
      inFlight = true;
      const start = performance.now();
      try {
        const report = clean ? await imageEngine.sanitizeImage(originalBuffer, options as SanitizeOptions) : undefined;
        const result = report?.result ?? await imageEngine.convertImage(originalBuffer, options);
        if (!current()) return;
        const blob = new Blob([result.buffer], { type: result.mimeType });
        const durationMs = Math.round(performance.now() - start);
        const label = clean ? (report?.proof.isVerifiedClean ? 'Verified clean' : 'Review output') : 'Converted';
        store().setProcessedOutput(blob, {
          filename: latestName.current, label, durationMs, width: result.width, height: result.height,
          sizeBytes: blob.size, mimeType: blob.type, shareable: report?.proof.isVerifiedClean ?? true,
        });
        setOutput({ options, blob, durationMs, report });
      } catch (error) {
        if (current()) {
          store().clearProcessedOutput();
          store().setError(error instanceof Error ? error.message : 'Cannot create this image.');
        }
      } finally {
        inFlight = false;
        if (current()) {
          setRunning(false);
          store().setLoading(false);
        }
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      if (inFlight && current()) terminateImageWorker();
      active = false;
    };
  }, [options, originalBuffer, revision, activeTab]);

  return { output: output?.options === options ? output : undefined, running, filename };
}
