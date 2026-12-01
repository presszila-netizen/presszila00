'use client';
import {useCompanyBooks} from './company-books';
import {useEffect,useRef,useState} from 'react';
import {companyLogo,logoMime,logoSource,suppliedLogo} from '../domain/brand';
import type {Event} from '../domain/books';
import type {InlineSave} from './record-picker';
import {today} from './forms';

export function LogoImage({src,className='company-mark',alt='PRESSZILA logo'}:{src:string;className?:string;alt?:string}){
  // eslint-disable-next-line @next/next/no-img-element -- Brand images include authenticated private files and temporary upload previews.
  return <img className={className} src={src} alt={alt}/>;
}
export function BrandSettings({events,busy,save}:{events:Event[];busy:boolean;save:InlineSave}){
  const company=useCompanyBooks();
  const current=companyLogo(events),picker=useRef<HTMLInputElement>(null);
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[removing,setRemoving]=useState(false),[error,setError]=useState('');
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  const clear=()=>{setFile(null);setPreview('');setRemoving(false);setError('');if(picker.current)picker.current.value='';};
  const commit=async(logo:string,upload?:File)=>{
    const id=await save('company-logo',{date:today(),logo,expectedLogo:current},upload,true);
    if(id)clear();
  };
  const choose=(selected?:File)=>{clear();if(!selected)return;
    if(!logoMime(selected.type)||!selected.size||selected.size>2*1024*1024){setError('Choose a PNG or JPG up to 2 MB.');return;}
    setPreview(URL.createObjectURL(selected));setFile(selected);
  };
  return <section className="panel brand-settings"><h2>Company logo</h2><p>Shown on sign-in, in your shared books and on new invoices.</p>
    <div className="brand-controls"><div className="brand-sample">{file&&preview?<LogoImage src={preview} alt="New logo preview"/>:current?<LogoImage src={logoSource(current,company)}/>:<strong>PRESSZILA</strong>}</div>
      <div><p>{file?file.name:current?'Current logo':'Using the company name'}</p>
        <input ref={picker} hidden type="file" aria-label="Company logo file" accept="image/png,image/jpeg" disabled={busy} onChange={e=>choose(e.target.files?.[0])}/>
        <div className="quick">
        {file?<><button className="primary" disabled={busy} onClick={()=>void commit('',file)}>{busy?'Saving…':'Save logo'}</button><button className="secondary" disabled={busy} onClick={clear}>Cancel</button></>:
        removing?<><button className="danger-button" disabled={busy} onClick={()=>void commit('')}>Confirm removal</button><button className="secondary" disabled={busy} onClick={clear}>Cancel</button></>:
        <><button className="primary" disabled={busy} onClick={()=>picker.current?.click()}>{current?'Change logo':'Add logo'}</button>
        {current&&<button className="secondary" disabled={busy} onClick={()=>setRemoving(true)}>Remove logo</button>}
        {current!==suppliedLogo&&<button className="subbutton" disabled={busy} onClick={()=>void commit(suppliedLogo)}>Restore PRESSZILA logo</button>}</>}
        </div><small>{removing?'Remove the logo from the app and future invoices?':'PNG or JPG, up to 2 MB'}</small>
      </div></div>{error&&<p className="alert" role="alert">{error}</p>}
    </section>;
}
