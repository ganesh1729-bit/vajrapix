import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ActionButton } from './ActionButton';

export function SampleButton() {
  const loadImageBuffer = useWorkspaceStore((s) => s.loadImageBuffer);
  const setError = useWorkspaceStore((s) => s.setError);
  const [generating, setGenerating] = useState(false);

  const handleLoadSample = async () => {
    const previous = useWorkspaceStore.getState().previewUrl;
    setGenerating(true);
    try {
      const { generateSampleLeakyPng } = await import('../../utils/sampleImage');
      const sample = await generateSampleLeakyPng();
      if (useWorkspaceStore.getState().previewUrl !== previous) return;
      await loadImageBuffer(sample.buffer, sample.name, sample.mimeType);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate synthetic sample PNG.'
      );
    } finally {
      setGenerating(false);
    }
  };

  return <ActionButton onClick={handleLoadSample} isLoading={generating} icon={<FlaskConical size={16} />}>
    Try sample leaky image
  </ActionButton>;
}
