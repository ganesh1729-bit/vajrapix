const guidance:Record<string,[string,string]>={
  ela:['Sharp text and edges naturally glow after JPEG compression.','Compare equally textured areas for isolated changes in error.'],
  ghost:['Fine detail often changes across the quality sweep.','Check patches with a different minimum. Resizing can erase or create this pattern.'],
  clone:['Windows, fabric and tiles naturally repeat.','Check whether irregular details repeat with exactly the same offset.'],
  noise:['Shadows and textured surfaces often have stronger residuals.','Look for abrupt grain changes across similarly lit surfaces.'],
  gradient:['Bright contours mark ordinary changes in brightness.','Check for unexpected seams or halos along object boundaries.'],
  fft:['The central peak and symmetric patterns are common.','Paired spikes may indicate periodic overlays or repeating textures.'],
  bitplane:['Low bits often look random after capture or compression.','Look for recognizable text or sharply bounded patterns in low bits.'],
  depth:['Gradual shading often follows the scene geometry.','Check conflicting depth boundaries. Reflections can confuse the model.'],
  thumbnail:['Small differences from compression or color are common.','Check missing objects or borders. Rotation and letterboxing can also differ.'],
  levels:['Smooth tones become bands when stretched.','Look for outlines that persist across several ranges.'],
  clahe:['Local contrast enhancement also amplifies ordinary grain.','Compare texture across boundaries at several strengths.'],
  channel:['Channel brightness varies with lighting and color.','Check outlines visible in only one channel for color fringing.'],
};
export function FieldGuide({mode}:{mode:string}){
  const lines=guidance[mode==='minimum'?'ghost':mode];
  return lines?<div className="rounded-control bg-surface-2 p-3 text-xs leading-relaxed">
    <strong>How to read this</strong>
    <p>{lines[0]}</p><p>{lines[1]}</p>
  </div>:null;
}
