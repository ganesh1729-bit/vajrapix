import { RawImage, Tensor } from '@huggingface/transformers';

// Copy rows directly so the local pass retains the source pixel grid.
export function nativeCenter(image: RawImage, size: number) {
  const { width, height, data } = image;
  const channels = image.channels;
  const x = Math.floor((width - size) / 2), y = Math.floor((height - size) / 2);
  const stride = size * channels;
  const pixels = new Uint8ClampedArray(stride * size);
  for (let row = 0; row < size; row++) {
    const start = ((row + y) * width + x) * channels;
    pixels.set(data.subarray(start, start + stride), row * stride);
  }
  return new RawImage(pixels, size, size, channels);
}

// The exported ViT expects NCHW RGB, CLIP normalization and a 384px input.
// Avoid the generic processor's 440px resize on the native pass.
export async function communityInput(frame: RawImage) {
  const size = 384;
  const image = frame.width === size && frame.height === size ? frame : await frame.resize(size, size);
  const mean = [0.48145466, 0.4578275, 0.40821073];
  const std = [0.26862954, 0.26130258, 0.27577711];
  const plane = size * size;
  const data = new Float32Array(3 * plane);
  for (let c = 0; c < 3; c++) {
    const channel = image.channels < 3 ? 0 : c;
    for (let i = 0; i < plane; i++) {
      data[c * plane + i] = (image.data[i * image.channels + channel]! / 255 - mean[c]!) / std[c]!;
    }
  }
  return new Tensor('float32', data, [1, 3, size, size]);
}
