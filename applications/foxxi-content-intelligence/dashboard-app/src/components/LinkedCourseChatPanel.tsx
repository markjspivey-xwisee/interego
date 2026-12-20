import {useLayoutEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {flushSync} from 'react-dom';
import {useParams} from 'react-router-dom';
import type {FoxxiSession} from '../auth/session.js';
import {createLinkedSingleTurnController,type LinkedResult} from '../../../src/linked-course-boundary.mjs';

const id=(x:string|undefined):x is string=>!!x&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
export const linkedChatEnabled=import.meta.env.VITE_FOXXI_LINKED_CHAT==='1';
const providerOrigin=String(import.meta.env.VITE_FOXXI_LINKED_PROVIDER_ORIGIN??'');
// No history, local storage, telemetry or legacy chat component is mounted here.
export function LinkedCourseChatPanel({session}:{session:FoxxiSession}){
  const {placement,selection}=useParams();
  const [question,setQuestion]=useState(''),[result,setResult]=useState<LinkedResult|null>(null);
  const [waiting,setWaiting]=useState(false),[denied,setDenied]=useState(false);
  const current=useRef(session);
  current.current=session;
  const revision=useRef(0);
  const controller=useMemo(()=>createLinkedSingleTurnController({
    origin:window.location.origin,providerOrigin,post:window.fetch.bind(window),
    session:()=>{
      const s=current.current;
      return s.bearerToken&&Date.parse(s.bearerExpiresAt)>Date.now()
        ? {bearer:s.bearerToken,epoch:s.webId+':'+s.bearerExpiresAt}:null;
    },
    view:setResult,
  }),[]);
  const valid=id(placement)&&id(selection);
  useLayoutEffect(()=>{
    const clear=()=>{
      revision.current++;controller.clear();setQuestion('');setWaiting(false);setDenied(false);
    };
    clear();
    const pagehide=()=>flushSync(clear);
    const pageshow=(e:PageTransitionEvent)=>{if(e.persisted)flushSync(clear);};
    window.addEventListener('pagehide',pagehide);
    window.addEventListener('pageshow',pageshow);
    const now=Date.now(), at=Date.parse(session.bearerExpiresAt);
    const timeout=setTimeout(clear,Number.isFinite(at)?Math.min(2_147_483_647,Math.max(0,at-now)):0);
    return ()=>{
      revision.current++;controller.clear();clearTimeout(timeout);
      window.removeEventListener('pagehide',pagehide);window.removeEventListener('pageshow',pageshow);
    };
  },[controller,placement,selection,session.bearerToken,session.bearerExpiresAt,session.webId]);

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!id(placement)||!id(selection)||!question.trim()||waiting)return;
    const attempt=++revision.current;
    setWaiting(true);setDenied(false);
    const ownQuestion=question;
    setQuestion('');
    const delivered=await controller.ask({placement,selection,question:ownQuestion});
    if(revision.current!==attempt)return;
    setWaiting(false);setDenied(!delivered);
  }

  return <main style={{maxWidth:740,margin:'24px auto',padding:20}}>
    <h1>Linked course chat</h1>
    {!valid ? <p>This linked course isn’t available.</p> : <>
      <p>Answers come from the linked source. Questions don’t carry over from one turn to the next.</p>
      <form onSubmit={submit}>
        <label htmlFor="linked-course-question">Question about this lesson</label>
        <textarea id="linked-course-question" value={question} maxLength={1500}
          onChange={e=>setQuestion(e.currentTarget.value)} rows={3} style={{display:'block',width:'100%',margin:'8px 0'}} />
        <button type="submit" disabled={waiting||!question.trim()}>{waiting?'Checking source…':'Ask'}</button>
      </form>
      {denied && <p role="status">This linked answer isn’t available.</p>}
      {result?.status==='no-evidence'&&<p role="status">No matching passage was available.</p>}
      {result?.status==='grounded'&&<section aria-live="polite">
        <p>{result.answer}</p>
        <ul>{result.citations.map(c=><li key={c.href}><a href={c.href} rel="noreferrer"
          referrerPolicy="no-referrer">{c.title}</a></li>)}</ul>
      </section>}
    </>}
  </main>;
}
