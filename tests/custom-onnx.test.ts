import { expect, it } from 'vitest';
import { binaryScores } from '../src/core/ai/binaryScores';
import { modelUrl, tensorSpec, validateFiles, type CustomOptions } from '../src/core/ai/customSpec';
import { resolveActiveModel } from '../src/core/ai/modelRegistry';
import { caseHtml, caseReport } from '../src/core/export/caseReport';

it('defaults to the face classifier and keeps explicit ViT selection on the corrected export', () => {
  expect(resolveActiveModel('ai-detect')).toMatchObject({ id: 'deepfake-face-v2', focus: 'Recommended' });
  expect(resolveActiveModel('ai-detect', 'community-forensics')).toMatchObject({
    modelId: 'buildborderless/CommunityForensics-DeepfakeDet-ViT', dtype: 'fp32',
  });
});

it('resolves binary class polarity from the labels and handles extreme logits', () => {
  expect(binaryScores([Math.log(3)])[0]?.score).toBeCloseTo(.75);
  expect(binaryScores([Math.log(3)], ['Real'])[0]?.score).toBeCloseTo(.25);
  expect(binaryScores([10000, 0], ['Fake', 'Real'])[0]?.score).toBe(1);
  expect(binaryScores([10000, 0], ['Realism', 'Deepfake'])[0]?.score).toBe(0);
  expect(binaryScores([10000, 0], ['Realism', 'Deepfake'], true)[0]?.score).toBe(1);
  expect(() => binaryScores([0, 1], ['LABEL_0','LABEL_1'])).toThrow();
  expect(() => binaryScores([1, 2, 3])).toThrow();
  expect(() => binaryScores([NaN])).toThrow();
});

it.each(['http://example.org/a.onnx', 'https://localhost/a.onnx', 'https://localhost./a.onnx',
  'https://x.localhost/a.onnx','https://0x7f000001/a.onnx','https://127.1/a.onnx',
  'https://[::ffff:192.168.0.1]/a.onnx','https://[::1]/a.onnx','https://169.254.169.254/a.onnx',
  'https://user:pass@example.org/a.onnx','https://example.org/a.html','https://host.local/a.onnx',
])('blocks unsafe model source %s', source => {
  expect(() => modelUrl(source)).toThrow();
});

it('accepts direct HTTPS and Hub paths, rejects traversal, bad types and excessive sizes', () => {
  const url = 'https://example.org/test.onnx';
  expect(modelUrl(url)).toBe(url);
  expect(modelUrl('user/repo')).toBe('https://huggingface.co/user/repo/resolve/main/onnx/model.onnx');
  expect(() => modelUrl('user/repo','../model.onnx')).toThrow();
  const model = new File(['a'], 'm.onnx');
  validateFiles({ model, weights: new File(['b'],'m.onnx_data'), config: new File(['{}'],'config.json') });
  expect(() => validateFiles({ model: new File([], 'a.onnx') })).toThrow();
  expect(() => validateFiles({ model: new File(['x'], 'a.jpg') })).toThrow();
  Object.defineProperty(model, 'size', { value: 257 * 1024 ** 2 });
  expect(() => validateFiles({ model })).toThrow();
});

it('detects layout, spatial dimensions, output mode and dynamic shapes', () => {
  const meta = (shape: (number | string)[]) => [{ isTensor: true, type: 'float32', shape }];
  const options: CustomOptions = { name: '', resolution: undefined, output: 'Auto', normalization: 'Auto', flip: false };
  const session = { inputMetadata: meta([1,3,128,256]), outputMetadata: meta([1,2]) };
  expect(tensorSpec(session, options)).toMatchObject({ nchw: true, width: 256, height: 128, classes: 2 });
  expect(() => tensorSpec(session, { ...options, output: 'Sigmoid' })).toThrow();
  session.inputMetadata = meta(['n','h','w',3]);
  session.outputMetadata = meta([1,1]);
  expect(tensorSpec(session, { ...options, resolution: 384 })).toMatchObject({ nchw: false, width: 384, classes: 1 });
  expect(() => tensorSpec(session, options)).toThrow();
  expect(tensorSpec(session, options, { size: 224 }).height).toBe(224);
  session.outputMetadata = meta([1,1000]);
  expect(() => tensorSpec(session, options)).toThrow();
});

it('escapes metadata, filenames, report attributes and digest text', async () => {
  const attack = '"><script>alert(1)</script>';
  const report = await caseReport({ timestamp: attack, metadata: { XMP: attack, IPTC: attack },
    file: { name: attack, sha256: attack, width: 1, height: 1, sizeBytes: 5, mimeType: 'image/png' },
    triage: { width: 1, height: 1, status: 'Inspect', pairs: [], thumbnail: undefined, ghost: undefined, findings: [
      { severity: attack as 'inspect', summary: attack, layer: 'ela', regions: [] },
    ] } });
  const html = caseHtml({ ...report, evidenceSha256: attack }, attack);
  expect(html).not.toContain('<script>');
  expect(html).toContain('class="&quot;&gt;&lt;script&gt;');
});
