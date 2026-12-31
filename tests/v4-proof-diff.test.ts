import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { imageDiff, metadataDiff } from '../src/core/forensics/imageDiff';
import { caseHtml, caseReport } from '../src/core/export/caseReport';
import { normalizeManifest, verifyC2pa } from '../src/core/provenance/c2paVerifier';

const sdk=vi.hoisted(()=>({init:vi.fn(async()=>({})),read:vi.fn()}));
vi.mock('@contentauth/c2pa-web',()=>({createC2pa:sdk.init,Reader:{fromBlob:sdk.read},Context:class {}}));

describe('A/B evidence',()=>{
  const a={width:10,height:10,data:new Uint8ClampedArray(400).fill(255)};
  it('is identical before edits',()=>{
    expect(imageDiff(a,a).metrics).toMatchObject({changedPercent:0,dHashDistance:0,similarity:100,bounds:null,psnr:null});
  });
  it('locates a six pixel patch independently of gain',()=>{
    const b={...a,data:a.data.slice()};
    for(let y=3;y<5;y++) for(let x=1;x<4;x++) b.data[4*(y*10+x)]=0;
    expect(imageDiff(a,b).metrics).toMatchObject({changedPercent:6,bounds:{x:1,y:3,width:3,height:2}});
  });
  it('matches keys in stable order',()=>{
    expect(metadataDiff({GPS:2,ISO:100,Same:0},{App:'X',ISO:200,Same:0}).map(t=>[t.key,t.change]))
      .toEqual([['App','added'],['GPS','removed'],['ISO','changed']]);
  });
});

describe('offline reader',()=>{
  const activeManifest={success:[{code:'claimSignature.validated'},{code:'assertion.dataHash.match'}],failure:[]};
  const store={active_manifest:'a',validation_state:'Valid',validation_results:{activeManifest},
    manifests:{a:{title:'Sample',signature_info:{issuer:'Lab'},ingredients:[{title:'Original'}],
      assertions:[{label:'c2pa.actions',data:{actions:[{action:'c2pa.created',digitalSourceType:'trainedAlgorithmicMedia'}]}}]}}};
  it('handles absent and unreadable manifests and releases readers after failure',async()=>{
    for(const type of ['image/jpeg','image/png']){
      sdk.read.mockResolvedValueOnce(null);
      expect((await verifyC2pa(new Blob([],{type}))).status).toBe('none');
    }
    const free=vi.fn();
    sdk.read.mockResolvedValueOnce({manifestStore:async()=>{throw Error('corrupt');},free});
    expect((await verifyC2pa(new Blob(['corrupt']))).status).toBe('unsupported_or_error');
    expect(free).toHaveBeenCalledOnce();
    expect(sdk.init).toHaveBeenCalledOnce();
  });
  it('requires positive binding and signature checks',()=>{
    expect(normalizeManifest(store)).toMatchObject({status:'verified_cryptographic',
      active:{issuer:'Lab',aiGenerated:true,ingredientCount:1,actions:['c2pa.created']}});
    expect(normalizeManifest({...store,validation_results:{}}).status).toBe('unsupported_or_error');
    expect(normalizeManifest({...store,validation_status:[{code:'assertion.dataHash.mismatch'}]}).status).toBe('tampered_or_invalid');
  });
});

it('exports reproducible, escaped offline evidence',async()=>{
  const sha256='a'.repeat(64);
  const report=await caseReport({timestamp:'2026-01-01T00:00:00Z',metadata:{},file:{
    name:'<script>https://example.invalid</script>',sha256,width:10,height:10,mimeType:'image/png',sizeBytes:77},
    triage:{status:'Inspect',width:10,height:10,thumbnail:undefined,ghost:undefined,pairs:[],
      findings:[{layer:'ela',summary:'Residual signal',severity:'inspect',regions:[]}]}});
  expect(JSON.parse(JSON.stringify(report)).evidence.file.sha256).toBe(sha256);
  expect(report.evidenceSha256).toHaveLength(64);
  const html=caseHtml(report,'data:image/jpeg;base64,AAAA');
  expect(html).toContain(sha256);
  expect(html).toContain('Residual signal');
  expect(html).toContain('window.print()');
  expect(html).not.toMatch(/<script|https?:\/\//i);
});

it.skipIf(!existsSync('dist/sw.js'))('keeps all deployed files below 25 MiB and large engines out of precache',()=>{
  const sw=readFileSync('dist/sw.js','utf8');
  const urls = [...sw.matchAll(/\burl\s*:\s*["']([^"']+)["']/g)].map(match => match[1]!);
  expect(urls).toEqual(expect.arrayContaining(['index.html', 'manifest.webmanifest', 'favicon.svg',
    'pwa-192x192.png', 'pwa-512x512.png', expect.stringMatching(/^assets\/index-.*\.js$/),
    expect.stringMatching(/^assets\/Home-.*\.js$/), expect.stringMatching(/\.css$/)]));
  const excluded = /worker\.min|\.worker-|pdfkit|three-|View-|CanvasViewport-|AiDetection-|ort-wasm|onnx|tesseract|c2pa|\.(wasm|webm|mp4)$/i;
  expect(urls.filter(url => excluded.test(url))).toEqual([]);
  const ocrWorker = readFileSync('node_modules/tesseract.js/dist/worker.min.js');
  for (const url of urls.filter(url => url.endsWith('.js'))) {
    expect(readFileSync(join('dist',url)).equals(ocrWorker), url).toBe(false);
  }
  for(const entry of readdirSync('dist',{recursive:true,withFileTypes:true})){
    if(entry.isFile()) expect(statSync(join(entry.parentPath,entry.name)).size,entry.name).toBeLessThan(25*1024**2);
  }
});

it.skipIf(!existsSync('dist/sw.js'))('routes every emitted tool script and WASM asset through same-origin CacheFirst', () => {
  const sw = readFileSync('dist/sw.js','utf8');
  const route = sw.split('registerRoute(').find(part => part.includes('vajrapix-tools'));
  expect(route).toContain('sameOrigin');
  expect(route).toContain('CacheFirst');
  // Exercise the actual path expression serialized by Workbox against the build output.
  const pattern = route?.match(/\/(\^.+?\$)\/\.test\(/)?.[1];
  expect(pattern).toBeDefined();
  const matches = new RegExp(pattern!);
  for (const name of readdirSync('dist/assets').filter(name => /\.(js|wasm)$/.test(name))) {
    expect('/assets/' + name).toMatch(matches);
  }
  for (const path of ['/assets/unhashed.js', '/demos/inspector.webm', '/outside/tool-12345678.js']) {
    expect(path).not.toMatch(matches);
  }
});
