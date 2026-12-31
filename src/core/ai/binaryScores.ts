export type Labels = Record<number, string>;

function polarity(label = '') {
  const text = label.toLowerCase().replaceAll('_', ' ');
  if (/\b(real|realism|human|camera|natural|authentic|non[- ]ai|not[- ]ai)\b/.test(text)) return -1;
  if (/\b(artificial|ai|deepfake|fake|synthetic|generated)\b/.test(text)) return 1;
  return 0;
}

export function binaryScores(values: ArrayLike<number>, labels?: Labels, flip = false, custom = false) {
  const logits = Array.from(values);
  if (![1, 2].includes(logits.length) || !logits.every(Number.isFinite)) throw Error('onnx.invalid');
  const first = polarity(labels?.[0]), second = polarity(labels?.[1]);
  let score: number;
  if (logits.length === 1) {
    score = 1 / (1 + Math.exp(-logits[0]!));
    if (first < 0) score = 1 - score;
  } else {
    if ((first && first === second) || (!first && !second && !custom)) throw Error('onnx.labels');
    // Binary softmax expressed as a difference to avoid exponentiating large positives.
    const ai = first > 0 || second < 0 ? 0 : 1;
    score = 1 / (1 + Math.exp(logits[1 - ai]! - logits[ai]!));
  }
  if (flip) score = 1 - score;
  return [{ label: 'AI', score }, { label: 'Camera', score: 1 - score }];
}
