import { validateCustomModelId } from './modelRegistry';
import type { Labels } from './binaryScores';

export interface CustomOptions {
  name: string;
  resolution?: number;
  normalization: 'Auto' | 'ImageNet' | 'CLIP' | '[0, 1]' | '[-1, 1]';
  output: 'Auto' | 'Sigmoid' | 'Softmax';
  flip: boolean;
}
export interface ImportSource {
  model?: File;
  weights?: File;
  config?: File;
  url?: string;
  filename?: string;
}
export interface SavedModel { id: string; name: string; bytes: number; spec: string }
export const limit = 256 * 1024 ** 2;
export function validateFiles({ model, weights, config, url }: ImportSource) {
  if (!!model === !!url || (model && (!/\.onnx$/i.test(model.name) || !model.size)) ||
    (weights && (!/^[^/\\]+\.onnx_data$/i.test(weights.name) || !weights.size)) ||
    (config && (!/\.json$/i.test(config.name) || !config.size || config.size > 1024 ** 2)) ||
    (model?.size ?? 0) + (weights?.size ?? 0) > limit) throw Error('onnx.invalid');
}

export function modelUrl(source: string, filename = 'onnx/model.onnx') {
  if (validateCustomModelId(source) && /^(?:[\w-]+\/)*[\w.-]+\.onnx$/i.test(filename) && !filename.includes('..')) {
    return 'https://huggingface.co/' + source + '/resolve/main/' + filename;
  }
  let url: URL;
  try { url = new URL(source); } catch { throw Error('onnx.url'); }
  // Reject IP literals altogether, including normalized integer/octal IPv4 and mapped IPv6.
  const host = url.hostname.replace(/\.$/, '');
  if (!/^https:\/\//i.test(source) || url.username || url.password || url.hash || source.includes('\\') ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) || /\.(localhost|local|internal|lan|home|arpa)$/i.test(host) ||
    !/\.onnx$/i.test(url.pathname)) throw Error('onnx.url');
  return url.href;
}

type Meta = { isTensor: boolean; type?: string; shape?: readonly (number | string)[] };
function shape(items: readonly Meta[]) {
  const m = items[0];
  if (items.length !== 1 || !m?.isTensor || m.type !== 'float32' || !m.shape ||
    (typeof m.shape[0] === 'number' && m.shape[0] !== 1)) throw Error('onnx.invalid');
  return m.shape;
}

export function tensorSpec(session: { inputMetadata: readonly Meta[]; outputMetadata: readonly Meta[] },
  options: CustomOptions, config: { size?: number | { height?: number; width?: number; shortest_edge?: number };
    image_size?: number; image_mean?: number[]; image_std?: number[]; id2label?: Labels } = {}) {
  const input = shape(session.inputMetadata), output = shape(session.outputMetadata);
  const nchw = input[1] === 3;
  if (input.length !== 4 || nchw === (input[3] === 3) || output.length !== 2 ||
    (output[1] !== 1 && output[1] !== 2) ||
    (options.output !== 'Auto' && options.output !== (output[1] === 1 ? 'Sigmoid' : 'Softmax'))) throw Error('onnx.invalid');
  const size = config.size;
  function dimension(dim: string | number | undefined, axis: 'height' | 'width') {
    const fallback = typeof size === 'number' ? size : size?.[axis] ?? size?.shortest_edge ?? config.image_size;
    const value = options.resolution ?? (typeof dim === 'number' ? dim : fallback);
    if (!value || !Number.isSafeInteger(value) || value > 2048 || value < 1 ||
      (typeof dim === 'number' && value !== dim)) throw Error('onnx.invalid');
    return value;
  }
  const width = dimension(input[nchw ? 3 : 2], 'width'), height = dimension(input[nchw ? 2 : 1], 'height');
  const presets = {
    ImageNet: [[.485,.456,.406],[.229,.224,.225]],
    CLIP: [[.48145466,.4578275,.40821073],[.26862954,.26130258,.27577711]],
    '[0, 1]': [[0,0,0],[1,1,1]], '[-1, 1]': [[.5,.5,.5],[.5,.5,.5]],
  } as const;
  const [mean, std] = options.normalization === 'Auto'
    ? [config.image_mean ?? presets.ImageNet[0], config.image_std ?? presets.ImageNet[1]] : presets[options.normalization];
  if (![mean,std].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) ||
    std.some(n => n <= 0)) throw Error('onnx.invalid');
  return { width, height, nchw, mean, std, classes: output[1], labels: config.id2label };
}
