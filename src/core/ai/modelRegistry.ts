import type {
  AiBackend, AiModelPreferences, AiTaskId, CustomModelOverride, ModelPreset,
} from '../../types/v3';

export const COMMUNITY_MODEL_ID = 'onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX';

export const MODEL_PRESETS: readonly Readonly<ModelPreset>[] = [
  {
    id: 'community-forensics', task: 'ai-detect', name: 'CommunityForensics ViT-384',
    modelId: COMMUNITY_MODEL_ID, focus: 'Recommended',
    pipelineTask: 'image-classification', dtype: 'fp16', wasmDtype: 'fp32',
    approxSizeMb: 72, wasmSizeMb: 144, license: 'MIT', isCommercialSafe: true, isDefault: true,
    speedTier: 'heavy',
    description: 'Checks 384×384 inputs for generation traces. Trained on 2.7 million images across 4,803 generators.',
    bestFor: 'General checks across a wide range of image generators.',
    tradeoffs: 'Larger download and more memory. Uses higher precision to reduce quantization errors.',
  },
  {
    id: 'distilled-vit', task: 'ai-detect', name: 'Distilled ViT', focus: 'Ultra-Light',
    modelId: 'onnx-community/ai-image-detect-distilled-ONNX',
    pipelineTask: 'image-classification', dtype: 'q8', approxSizeMb: 15,
    license: 'MIT', isCommercialSafe: true, isDefault: false, speedTier: 'fast',
    description: 'A lightweight classifier that looks for signs of AI generation.',
    bestFor: 'Fast checks on phones and slow connections.',
    tradeoffs: 'May miss newer 2025–2026 generators, particularly after editing.',
  },
  {
    id: 'smogy-swin', task: 'ai-detect', name: 'SMOGY Swin', focus: 'Art & newer generators · Non-commercial',
    modelId: 'onnx-community/SMOGY-Ai-images-detector-ONNX',
    pipelineTask: 'image-classification', dtype: 'q4f16', wasmDtype: 'q8',
    approxSizeMb: 53, wasmSizeMb: 93,
    license: 'CC-BY-NC-4.0', isCommercialSafe: false, isDefault: false, speedTier: 'heavy',
    description: 'A larger classifier tuned for newer image generators.',
    bestFor: 'A second opinion on possible SDXL, Midjourney or Flux images.',
    tradeoffs: 'Non-commercial use only. Requires more memory and can still misclassify photos.',
  },
  {
    id: 'deepfake-face-v2', task: 'ai-detect', name: 'Deepfake Face v2', focus: 'Portraits & faces',
    modelId: 'onnx-community/Deep-Fake-Detector-v2-Model-ONNX',
    pipelineTask: 'image-classification', dtype: 'q8', approxSizeMb: 87,
    license: 'Apache-2.0', isCommercialSafe: true, isDefault: false, speedTier: 'balanced',
    description: 'Looks for facial manipulation in a 224×224 image.',
    bestFor: 'Close portraits and images with a prominent human face.',
    tradeoffs: 'Less useful on landscapes, small faces and stylized art. The crop may miss an off-centre face.',
  },
  {
    id: 'depth-anything-v2-small', task: 'depth', name: 'Depth Anything V2 Small',
    modelId: 'onnx-community/depth-anything-v2-small',
    pipelineTask: 'depth-estimation', dtype: 'fp16', wasmDtype: 'q8',
    approxSizeMb: 50, wasmSizeMb: 27,
    license: 'Apache-2.0', isCommercialSafe: true, isDefault: true, speedTier: 'balanced',
    description: 'Estimates which parts of a picture are closer to the camera.',
    bestFor: 'Exploring foreground and background separation.',
    tradeoffs: 'Depth is relative. Distances in metres require a separate reference.',
  },
  {
    id: 'yolos-tiny', task: 'pii-vision', name: 'YOLOS Tiny',
    modelId: 'Xenova/yolos-tiny',
    pipelineTask: 'object-detection', dtype: 'q8', approxSizeMb: 16,
    license: 'Apache-2.0', isCommercialSafe: true, isDefault: true, speedTier: 'fast',
    description: 'Finds people and other objects in photos.',
    bestFor: 'Suggesting boxes around people for redaction.',
    tradeoffs: 'May miss small or partially hidden people. Review every box and check faces manually.',
  },
  {
    id: 'tesseract-eng-fast', task: 'pii-ocr', name: 'Tesseract English Fast',
    modelId: 'tesseract-eng-fast',
    pipelineTask: 'ocr', dtype: 'int8', approxSizeMb: 12,
    license: 'Apache-2.0', isCommercialSafe: true, isDefault: true, speedTier: 'fast',
    description: 'Reads English text locally with Tesseract in WebAssembly.',
    bestFor: 'Finding phone numbers, email addresses and URLs in screenshots.',
    tradeoffs: 'Small fonts and blurry text can cause missed or incorrect matches.',
  },
];

export function validateCustomModelId(modelId: string): boolean {
  return typeof modelId === 'string'
    && /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,95}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,95}$/.test(modelId)
    && !/--|\.\.|-\/|[.-]$|\.git$/i.test(modelId);
}

function parseOverride(task: AiTaskId, value: unknown): CustomModelOverride | undefined {
  if (!value || typeof value !== 'object' || !('task' in value) || value.task !== task
    || !('modelId' in value) || typeof value.modelId !== 'string'
    || !validateCustomModelId(value.modelId)) return;
  const result: CustomModelOverride = { task, modelId: value.modelId };
  if ('dtype' in value && typeof value.dtype === 'string' && /^[a-z0-9_]{1,24}$/i.test(value.dtype)) {
    result.dtype = value.dtype;
  }
  if ('label' in value && typeof value.label === 'string' && value.label.trim()) {
    result.label = value.label.trim().slice(0, 100);
  }
  return result;
}

export function resolveActiveModel(
  task: AiTaskId,
  selectedPresetId?: string,
  customOverride?: CustomModelOverride,
  backend: AiBackend = 'webgpu',
): ModelPreset {
  const preset = MODEL_PRESETS.find(item => item.task === task && item.id === selectedPresetId)
    ?? MODEL_PRESETS.find(item => item.task === task && item.isDefault);
  if (!preset) throw new Error('No model is available for this task.');
  const custom = parseOverride(task, customOverride);
  if (custom) {
    return {
      id: 'custom:' + custom.modelId, task, name: custom.label ?? custom.modelId,
      modelId: custom.modelId, pipelineTask: preset.pipelineTask, dtype: custom.dtype ?? 'q8',
      approxSizeMb: 0, license: 'Unknown', isCommercialSafe: false, isDefault: false,
      speedTier: 'balanced', description: 'User-selected Hugging Face repository.',
      bestFor: 'Testing a compatible model for this task.',
      tradeoffs: 'Check the license, download size and compatibility before use.',
    };
  }
  if (backend === 'wasm') {
    return {
      ...preset, dtype: preset.wasmDtype ?? preset.dtype,
      approxSizeMb: preset.wasmSizeMb ?? preset.approxSizeMb,
    };
  }
  return { ...preset };
}

const storageKey = 'vajrapix.v3.ai.models';

function normalizePreferences(value: unknown): AiModelPreferences {
  const prefs: AiModelPreferences = { selectedPresetIds: {}, customOverrides: {} };
  if (!value || typeof value !== 'object') return prefs;
  const selected = 'selectedPresetIds' in value ? value.selectedPresetIds : null;
  const overrides = 'customOverrides' in value ? value.customOverrides : null;
  for (const { task, id } of MODEL_PRESETS) {
    if (selected && typeof selected === 'object' && Reflect.get(selected, task) === id) {
      prefs.selectedPresetIds[task] = id;
    }
    if (overrides && typeof overrides === 'object') {
      const custom = parseOverride(task, Reflect.get(overrides, task));
      if (custom) prefs.customOverrides[task] = custom;
    }
  }
  return prefs;
}

export function loadAiModelPreferences(): AiModelPreferences {
  try {
    return normalizePreferences(JSON.parse(globalThis.localStorage.getItem(storageKey) ?? 'null'));
  } catch {
    return normalizePreferences(null);
  }
}

export function saveAiModelPreferences(prefs: AiModelPreferences): boolean {
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(normalizePreferences(prefs)));
    return true;
  } catch {
    return false;
  }
}

export function clearCustomModelOverride(task: AiTaskId): AiModelPreferences {
  const prefs = loadAiModelPreferences();
  delete prefs.customOverrides[task];
  saveAiModelPreferences(prefs);
  return prefs;
}
