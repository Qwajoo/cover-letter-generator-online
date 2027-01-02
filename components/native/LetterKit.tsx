'use client';
import {useEffect, useState} from 'react';
import {downloadLetter, resumeText} from './letterFiles';

export function ImportResume({apply}:{apply:(s:string)=>void}) {
  const [message, setMessage] = useState('');
  return <div><label>Import resume (PDF, DOCX or TXT)
    <input type="file" accept=".pdf,.docx,.txt" onChange={async e=>{
      const file=e.target.files?.[0];
      if(!file) return;
      e.target.value='';
      setMessage('Reading locally…');
      try {
        const text=(await resumeText(file)).trim();
        if(!text) throw Error();
        apply(text.slice(0,15000));
        setMessage(text.length>15000?'Only the first 15,000 characters were imported. Review before generating.':'Imported locally. Check the text before generating.');
      } catch {setMessage('Use a text-based file up to 10 MB or paste the text.');}
    }}/></label><div role="status">{message}</div></div>;
}

type Result={credits_remaining:number, requirement_match:Record<string,string[]>, kit:{variants:Record<string,string>, scores:Record<string,number>,cold_email:string,follow_up_email:string}};
export function LetterKit({resume,job}:{resume:string,job:string}) {
  const [credits,setCredits]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [result,setResult]=useState<Result>();
  const [tone,setTone]=useState('direct');
  useEffect(()=>{
    fetch('/api/pay/plan',{cache:'no-store'}).then(r=>r.json()).then(data=>setCredits(data.credits_remaining||0)).catch(()=>{});
  },[]);
  if(!credits && !result) return null;
  async function generate(){
    setBusy(true);setMessage('Preparing your kit…');
    try {
      const r=await fetch('/api/generate/cloud',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resume,job,tone})});
      const data=await r.json();
      if(!r.ok){setMessage(data.detail||'Could not prepare your kit. Check your balance before retrying.');return;}
      setCredits(data.credits_remaining);setResult(data);setMessage('');
    } catch {setMessage('Connection interrupted. Check your balance before retrying.');}
    finally {setBusy(false);}
  }
  return <section className="ss-section"><h2>Application kit · {credits} credits left</h2>
    {credits>0 && <><p>Send the resume and job text above for cloud rewriting. Save your current kit before generating another.</p>
    <button type="button" disabled={busy||!resume.trim()||!job.trim()} onClick={generate}>Generate kit · 1 credit</button></>}
    <p role="status">{message}</p>
    {result && <>{['direct','warm','executive'].map(t=><button type="button" key={t} aria-pressed={t===tone} onClick={()=>setTone(t)}>{t[0].toUpperCase()+t.slice(1)}</button>)}
      <p>Human-Voice: {result.kit.scores[tone]} / 100</p>
      <p style={{whiteSpace:'pre-wrap'}}>{result.kit.variants[tone]}</p>
      {(['DOCX','PDF'] as const).map(format=><button type="button" key={format} onClick={()=>downloadLetter(result.kit.variants[tone],format).catch(()=>setMessage('Could not save. Copy the text instead.'))}>Download {format}</button>)}
      <h3>Job requirements</h3><ul>{Object.entries(result.requirement_match).map(([status,items])=>items.map((text,i)=><li key={status+i}>{status}: {text}</li>))}</ul>
      <h3>Hiring manager email</h3><p style={{whiteSpace:'pre-wrap'}}>{result.kit.cold_email}</p>
      <h3>Follow-up email</h3><p style={{whiteSpace:'pre-wrap'}}>{result.kit.follow_up_email}</p>
    </>}
  </section>;
}
