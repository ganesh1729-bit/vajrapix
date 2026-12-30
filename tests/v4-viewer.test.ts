import { expect, it } from 'vitest';
import { comparisonEvidence, comparisonFor, saveEvidence, selectComparison } from '../src/components/layout/caseState';
import { lensDiameter, loupeSize, moveLens } from '../src/components/common/loupe';
import { viewportFit } from '../src/components/common/viewportFit';
import { caseHtml, caseReport } from '../src/core/export/caseReport';
import { imageDiff } from '../src/core/forensics/imageDiff';

const old = {
  name:'old.jpg', previewUrl:'blob:old', originalBuffer:new ArrayBuffer(1), dimensions:{width:1,height:1},
  mimeType:'image/jpeg', file:null, sizeBytes:1, redaction:null,
};

it('retains the chosen B and its dossier evidence when returning to Compare', async () => {
  const a = new ArrayBuffer(1), b = new File(['b'],'chosen.jpg');
  expect(comparisonFor(a,[old])).toBe(old);
  selectComparison(a,old);
  selectComparison(a,b);
  const pixel = {width:1,height:1,data:new Uint8ClampedArray(4)};
  const comparison = {...imageDiff(pixel,pixel).metrics, originalWidth:1,originalHeight:1,
    filename:b.name,sha256:'abc',sizeDelta:0,formats:['jpeg','jpeg'],tableCounts:[0,0],tablesChanged:false,metadata:[]};
  saveEvidence(a,{comparison});
  expect(comparisonFor(a,[old])).toBe(b);
  selectComparison(a,b);
  const report = await caseReport({timestamp:'test',file:{width:1,height:1,name:'A.jpg',sha256:'a',mimeType:'image/jpeg',sizeBytes:1},
    metadata:{},comparison:comparisonEvidence(a,[old])});
  expect(report.evidence.comparison).toBe(comparison);
  expect(caseHtml(report,'')).toContain('chosen.jpg');
  expect(comparisonFor(new ArrayBuffer(1),[old])).toBe(old);
  selectComparison(a,null);
  expect(comparisonFor(a,[old])).toBeNull();
  expect(comparisonEvidence(a,[old])).toBeUndefined();
});

it('never falls back to a different history entry when B is removed', () => {
  const a = new ArrayBuffer(1);
  selectComparison(a,old);
  expect(comparisonFor(a,[{...old,previewUrl:'blob:other'}])).toBeUndefined();
});

it('ignores Fit while hidden and restores a positive zoom on return', () => {
  let zoom = 1;
  for (const [available,width,height] of [[0,0,0],[320,0,180],[320,320,0],[0,320,180]] as const) {
    zoom = viewportFit(available,{width,height},1280,720) ?? zoom;
    expect(zoom).toBe(1);
  }
  expect(viewportFit(320,{width:320,height:180},1280,720)).toBe(.25);
});

it('previews a hotspot without locking and reserves locking for explicit canvas toggles', () => {
  const point = {u:0,v:0,locked:false};
  moveLens(point,'toggle');
  expect(point.locked).toBe(true);
  moveLens(point,'preview',{x:.25,y:.5,w:.5,h:.25});
  expect(point).toEqual({u:.5,v:.625,locked:false});
  moveLens(point,'toggle');
  moveLens(point,'unlock');
  expect(point.locked).toBe(false);
  moveLens(point,'toggle');
  moveLens(point,'toggle');
  expect(point.locked).toBe(false);
});

it('bounds saved sizes and fits the lens within narrow frames', () => {
  expect([null,'bad','10','80','136','240','999'].map(loupeSize)).toEqual([136,136,80,80,136,240,240]);
  expect(lensDiameter(136,500,400)).toBe(136);
  expect(lensDiameter(137,500,400)).toBe(137);
  expect(lensDiameter(240,100,400)).toBeLessThan(100);
  expect(lensDiameter(240,400,100)).toBeLessThan(100);
});
