import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ImageWorkerApi } from '../../src/workers/image.worker';
import { imageEngine, terminateImageWorker } from '../../src/workers/workerClient';

const EXPECTED_METHODS: readonly (keyof ImageWorkerApi)[] = [
  'inspectImage',
  'sanitizeImage',
  'decodeImageToPixels',
  'encodePixelsToImage',
  'runForensics',
  'applyVisibleWatermark',
  'getLsbCapacity',
  'encodeLsbWatermark',
  'decodeLsbWatermark',
];

describe('worker contract', () => {
  it('exposes every expected method on imageEngine and terminateImageWorker', () => {
    for (const method of EXPECTED_METHODS) {
      expect(typeof imageEngine[method]).toBe('function');
    }
    expect(typeof terminateImageWorker).toBe('function');
  });

  it('clones caller buffers before Comlink.transfer() in workerClient.ts', () => {
    const clientSource = readFileSync(
      resolve(process.cwd(), 'src/workers/workerClient.ts'),
      'utf8'
    );

    expect(clientSource).toContain('buffer.slice(0)');
    expect(clientSource).toContain('new Uint8ClampedArray(pixels.data)');
    expect(clientSource).toContain('Comlink.releaseProxy');
    expect(clientSource).toContain('rawWorker.terminate()');

    // Every Comlink.transfer() call must pass a cloned `copy`, never raw caller args
    const transferCalls = clientSource.match(/Comlink\.transfer\([^)]+\)/g) ?? [];
    expect(transferCalls.length).toBeGreaterThanOrEqual(8);
    for (const call of transferCalls) {
      expect(call).toContain('copy');
    }
  });

  it('defines matching handlers and exposes workerApi in image.worker.ts', () => {
    const workerSource = readFileSync(
      resolve(process.cwd(), 'src/workers/image.worker.ts'),
      'utf8'
    );

    for (const method of EXPECTED_METHODS) {
      expect(workerSource).toMatch(new RegExp(`\\b${method}\\s*\\(`));
    }
    expect(workerSource).toContain('Comlink.expose(workerApi)');
  });
});
