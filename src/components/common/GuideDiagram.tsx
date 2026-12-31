import { useLanguage } from '../../i18n';
const green = '#59efbf', amber = '#ffc26c';
const range = (n:number) => Array.from({length:n}, (_,i) => i);

export function Diagram({ topic, value }: {topic:string; value:number}) {
  const { t: tr } = useLanguage();
  const t = value / 100;
  const x = 20 + t * 280;
  const dots = range(260);
  const scenes: Record<string, () => React.ReactNode> = {
    ELA: () => <>
      {range(96).map(i => {
        const col = i%12, row = Math.floor(i/12);
        const patch = col >= 7 && col < 10 && row >= 2 && row < 6;
        return <rect key={i} x={22+col*12} y={10+row*12} width="11" height="11"
          fill={patch ? amber : green} opacity={.08+t*(patch ? 1.2 : col === row ? .9 : .18)}/>;
      })}
      <path d="M194 87L224 23L254 87M206 64H242" stroke={green} strokeWidth="4" opacity={t+.1}/>
      <text x="92" y="122">{tr('Pasted patch')}</text><text x="224" y="122">{tr('Sharp type')}</text>
    </>,
    JPEG: () => <>
      <path d="M20 14V98H300" stroke="#617971"/>
      <path d="M20 22 Q170 32 300 82" stroke={green} strokeWidth="3"/>
      <path d="M20 32 Q100 22 132 76 T199 50 T300 91" stroke={amber} strokeWidth="3"/>
      <path d={'M'+x+' 12v90'} stroke="white" strokeDasharray="4 3"/>
      <text x="50" y="120">Q50</text><text x="158" y="120" fill={amber}>local dip</text><text x="274" y="120">Q100</text>
    </>,
    Clone: () => <>
      {[0,1,2].map(i => <g key={i} transform={'translate(0 '+(9+i*33)+')'}>
        {[34,124+t*125].map(a => <g key={a}><rect x={a} width="32" height="29" stroke={green}/>
          <path d={'M'+a+' 21l12 -10 8 '+(i*4)+' 12 -9'} stroke={amber}/></g>)}
        <path d={'M70 15H'+(118+t*125)+'l-6 -5m6 5l-6 5'} stroke="white"/>
      </g>)}
      <text x="154" y="123">Same shift × 3</text>
    </>,
    Noise: () => <>
      {dots.map(i => <circle key={i} cx={18+i*73%131} cy={10+i*i*17%89} r="1.3" fill={green}/>)}
      <rect x="60" y="30" width="60" height="51" fill="#0a0f0d" opacity={t} stroke={amber}/>
      {range(16).map(i => <rect key={i} x={178+i*8} y="10" width="8" height="90" fill={green} opacity={(i+1)/17}/>)}
      <rect x="218" y="30" width="44" height="51" fill={amber} opacity={t}/>
      <text x="85" y="121">Grain</text><text x="243" y="121">Light change</text>
    </>,
    EXIF: () => <>
      {[20,180].map(a => <g key={a} transform={'translate('+a+' 15)'}>
        <circle cx="23" cy="20" r="11" fill={amber}/>
        <path d="M0 77L45 30L70 50L92 20L120 77Z" fill={green}/>
        <rect width="120" height="78" stroke="white"/>
      </g>)}
      <rect x="179" y="14" width={50*t} height="81" fill="#0a0f0d"/>
      <text x="80" y="118">Preview</text><text x="248" y="118">Crop</text>
    </>,
    C2PA: () => <>
      <path d="M55 50H265" stroke={t>.5 ? amber : green} strokeDasharray={t>.5?'4 5':'0'}/>
      {['File hash','Manifest','Signer'].map((label,i) => <g key={label}>
        <circle cx={55+i*105} cy="50" r="25" fill="#10251f" stroke={green}/>
        <text x={55+i*105} y="56" fontSize="20">{!i && t>.5?'×':'✓'}</text>
        <text x={55+i*105} y="103">{label}</text>
      </g>)}
    </>,
    FFT: () => <>
      {[1,2,3,4].map(i => <circle key={i} cx="80" cy="54" r={i*12} stroke={green} opacity={1/i}/>)}
      {[-1,1].map(i => <circle key={i} cx={80+i*(10+t*36)} cy="54" r="4" fill={amber}/>)}
      {range(8).map(i => <rect key={i} x={173+16*i} y="24" width="13" height="56" fill={i===7-Math.round(t*7)?amber:green} opacity={.4+i*.08}/>)}
      <text x="80" y="119">Frequency</text><text x="237" y="119">Bit {Math.round(t*7)}</text>
    </>,
    Depth: () => <>
      {range(30).map(i => <rect key={i} x={10+i*10} y="12" width="10" height="85" fill={green} opacity={1-i/32}/>)}
      <path d={'M'+x+' 8v94'} stroke="white" strokeWidth="3"/>
      <text x="40" y="119">Near</text><text x="277" y="119">Far</text>
    </>,
    AI: () => <>
      <text x="160" y="22">Model download → Cache → Local scan</text>
      <path d="M20 55h84" stroke={green} strokeWidth="16"/><path d="M104 55h98" stroke={amber} strokeWidth="16"/>
      <path d="M202 55h98" stroke="#ff8282" strokeWidth="16"/>
      <path d={'M'+x+' 38v34'} stroke="white" strokeWidth="4"/>
      <text x="60" y="89">0–30</text><text x="154" y="89">31–64</text><text x="253" y="89">65–100</text>
      <text x="160" y="118">{value <= 30 ? 'Likely camera' : value < 65 ? 'Inconclusive' : 'Likely AI-generated'}</text>
    </>,
  };
  return <svg aria-label={topic+' illustration'} role="img" viewBox="0 0 320 135" fill="none"
    className="mx-auto w-full max-w-xl rounded-control bg-matrix font-mono text-xs [&_text]:fill-white" textAnchor="middle">
    {scenes[topic]?.()}
  </svg>;
}
