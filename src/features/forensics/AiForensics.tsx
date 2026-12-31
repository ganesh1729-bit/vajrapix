import { useEffect } from 'react';
import { FieldGuide } from './FieldGuide';
import { useForensicStage } from './ForensicStage';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useAiStore } from '../../store/useAiStore';
import { AiRun, ModelLabel } from '../../components/common/AiRun';
import { ModelTrigger } from '../../components/common/AiModelsDrawer';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import type { AiDepthResult } from '../../types/v3';

function Runtime({ result }: { result: AiDepthResult }) {
  return <p className="font-mono text-xs [overflow-wrap:anywhere]">{result.modelId} · <span className="rounded-control bg-surface-2 px-1.5 py-0.5 font-semibold">{result.backend === 'webgpu' ?
    'WebGPU' : 'WASM'}</span> · {Math.round(result.durationMs)} ms</p>;
}

export function Depth({ send }: { send: () => void }) {
  const preview = useWorkspaceStore(s => s.previewUrl);
  useForensicStage(preview, 'depth');
  const { aiDepthResult: depth, depthBlob } = useAiStore();
  useEffect(() => {
    if (!depth || !depthBlob) return;
    const { width, height, durationMs } = depth;
    useWorkspaceStore.getState().setProcessedOutput(depthBlob, {
      label: 'AI depth', width, height, durationMs, comparable: true,
      mimeType: depthBlob.type, sizeBytes: depthBlob.size, filename: 'depth.png',
    });
    return () => {
      const state = useWorkspaceStore.getState();
      if (state.processedBlob === depthBlob) state.clearProcessedOutput();
    };
  }, [depth, depthBlob]);
  return <PanelCard className="space-y-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">AI Depth Map</h2>
      <ModelTrigger label="Switch Model" /></div>
    <ModelLabel task="depth" />
    <FieldGuide mode="depth" />
    <p>Estimate relative depth. Brighter regions usually appear closer. The colors do not measure metres.</p>
    <AiRun task="depth" />
    {depth && <>
      <Runtime result={depth} />
      <p>Drag Split or hold Space to compare with the original.</p>
      <ActionButton onClick={send}>Send Depth to Distance Estimator</ActionButton>
    </>}
  </PanelCard>;
}
