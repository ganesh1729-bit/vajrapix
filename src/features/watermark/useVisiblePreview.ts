import { extensionForMime, stripFileExtension } from '../../utils/format';
import { useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ExportFormat } from '../../types/image';
import type { VisibleWatermarkOpts } from '../../types/watermark';
import { imageEngine } from '../../workers/workerClient';

export function useVisiblePreview(options: VisibleWatermarkOpts | null, format: ExportFormat) {
  const [output, setOutput] = useState<{
    options: VisibleWatermarkOpts;
    blob: Blob;
  }>();
  const queue = useRef(Promise.resolve());
  const store = useWorkspaceStore.getState;
  const [session] = useState(() => store().originalBuffer);
  const [revision] = useState(() => store().revision);
  const current = () => store().originalBuffer === session && store().revision === revision &&
    store().activeTab === 'watermark';

  useEffect(() => () => {
    if (!current()) return;
    store().clearProcessedOutput();
    store().setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const valid = () => active && current();
    store().setError(null);
    setOutput(undefined);
    if (!options) {
      store().clearProcessedOutput();
      store().setLoading(false);
      return;
    }

    store().setLoading(true, 'Updating mark…');
    const render = async () => {
      if (!valid()) return;
      const start = performance.now();
      try {
        const source = await store().ensureRawPixels();
        if (!source || !valid()) return;
        store().setLoading(true, 'Rendering mark…');
        const pixels = await imageEngine.applyVisibleWatermark(source, options);
        if (!valid()) return;
        const data = await imageEngine.encodePixelsToImage(pixels, format);
        if (!valid()) return;
        const blob = new Blob([data], { type: format });
        store().setProcessedOutput(blob, {
          filename: stripFileExtension(store().name) + "_marked." + extensionForMime(format),
          width: pixels.width, height: pixels.height, label: 'Visible mark',
          mimeType: format, sizeBytes: blob.size, durationMs: Math.round(performance.now() - start),
        });
        setOutput({ options, blob });
      } catch (error) {
        if (valid()) {
          store().clearProcessedOutput();
          store().setError(error instanceof Error ? error.message : 'Cannot render this watermark.');
        }
      } finally {
        if (valid()) store().setLoading(false);
      }
    };
    const timer = window.setTimeout(() => {
      queue.current = queue.current.then(render);
    }, 130);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [options, format, store]);

  return output && output.options === options && output.blob.type === format ? output.blob : null;
}
