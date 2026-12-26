import type { ReactNode } from 'react';

type Illustration = 'warehouse' | 'flow' | 'documents' | 'network';

function Artwork({ type }: { type: Illustration }) {
  const nodes = [[38,88],[91,43],[120,119],[145,70],[176,24],[204,98],[229,51],[256,123],[278,77],[296,10]];
  return (
    <svg className="hero-art" aria-hidden="true" viewBox="0 0 300 160" preserveAspectRatio="xMidYMid slice"
      fill="none" stroke="currentColor" strokeWidth=".85" strokeLinejoin="round">
      {type === 'flow' && Array.from({length: 13}, (_, i) =>
        <path key={i} d={`M0 ${85+i*5} C100 ${-45+i*14} 163 ${196-i*3} 310 ${5+i*7}`} />)}
      {type === 'documents' && [0,1,2].map(i =>
        <g key={i} transform={`translate(${98+i*34} ${32-i*10}) rotate(12 49 63)`}>
          <path d="M0 0H72L98 26V128H0ZM72 0V26H98 M14 20H48 M14 38H83 M14 47H70 M14 62H84V94H14Z M14 73H84 M14 84H84 M62 62V94 M56 108H84" />
        </g>)}
      {type === 'network' && <>
        <path d="M38 88 91 43 120 119 145 70 176 24 204 98 229 51 256 123 278 77 296 10 M38 88 120 119 204 98 256 123 300 145 M91 43 145 70 204 98 278 77 229 51 176 24 91 43 M229 51 296 10 M145 70 229 51" />
        {nodes.map(([x,y],i)=><g key={x}><circle cx={x} cy={y} r={i%3===0?11:6} /><circle cx={x} cy={y} r="2.5" fill="currentColor" /></g>)}
      </>}
      {type === 'warehouse' && <g transform="translate(52 32) skewY(-6)">
        {[0,80,160].map(x=><g key={x} transform={`translate(${x} 0)`}>
          <path d="M0 140V0H80V140 M4 140V0 M0 44H80V48H0Z M0 91H80V95H0Z M0 138H80 M80 0L95 9V142" />
          {[0,47,94].map(y=><g key={y} transform={`translate(8 ${y})`}>
            <path d="M0 44V14H28V44Z M0 14L7 9H35L28 14V44L35 39V9 M11 14V23H17V14 M38 44V20H65V44Z M38 20L44 15H71L65 20 M48 20V28H54V20 M5 37H14 M43 37H49" />
          </g>)}
        </g>)}
      </g>}
    </svg>
  );
}

export function Hero({ companyName, title, subtitle, type, greeting = false }: {
  companyName: string; title: ReactNode; subtitle?: string; type: Illustration; greeting?: boolean;
}) {
  const name = companyName?.trim();
  return <section className="hero">
    <Artwork type={type} />
    <div className="hero-content">
      <div className="company-label">{name && name !== 'Apex Retail & Supply Co.' ? name : 'ABS Enterprises'}</div>
      <h1 className={greeting ? 'greeting' : undefined}>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
  </section>;
}
