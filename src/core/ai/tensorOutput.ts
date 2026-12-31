import type { Tensor } from '@huggingface/transformers';

function half(bits: number) {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 31;
  const fraction = bits & 1023;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (exponent ? (1024 + fraction) * 2 ** (exponent - 25) : fraction * 2 ** -24);
}

export async function readOutput(output: Tensor | undefined, kind: 'logits' | 'depth', count?: number) {
  if (!output) throw new Error('Missing ' + kind);
  const tensor = output.ort_tensor ?? output;
  const { dims, type } = tensor;
  const detail = kind + ' ' + type + ' [' + dims.join(',') + ']';
  const depth = kind === 'depth';
  if (dims.length > (depth ? 4 : 2) || (depth && dims.length < 2)
    || dims.some(n => !Number.isSafeInteger(n) || n <= 0)
    || dims.slice(0, depth ? -2 : -1).some(n => n !== 1)) throw new Error('Invalid shape ' + detail);
  const data = typeof tensor.getData === 'function' ? await tensor.getData() : tensor.data;
  const size = dims.reduce((a, b) => a * b, 1);
  if (!data.length || data.length !== size || (count !== undefined && size !== count)) {
    throw new Error('Unexpected size ' + detail);
  }
  let values: Float32Array | Float64Array;
  if (type === 'float16' && data instanceof Uint16Array) values = Float32Array.from(data, half);
  else if (type === 'float16' && Object.prototype.toString.call(data) === '[object Float16Array]') {
    values = Float32Array.from(data as ArrayLike<number>);
  } else if ((type === 'float32' && data instanceof Float32Array)
    || (type === 'float64' && data instanceof Float64Array)) values = data.slice();
  else throw new Error('Unsupported storage ' + detail);
  if (!values.every(Number.isFinite)) throw new Error('Non-finite ' + detail);
  return { values, dims: [...dims] };
}

// Include auxiliary model outputs and processor tensors, even on a failed readback.
export function disposeTensors(...groups: unknown[]) {
  const seen = new Set<unknown>();
  function release(value: unknown) {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if ('dispose' in value && typeof value.dispose === 'function') {
      try { value.dispose(); } catch { /* A lost device may already have freed this buffer. */ }
    } else if (!ArrayBuffer.isView(value)) Object.values(value).forEach(release);
  }
  groups.forEach(release);
}
