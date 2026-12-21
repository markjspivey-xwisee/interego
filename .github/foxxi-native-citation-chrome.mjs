import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {once} from 'node:events';
import {spawn,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const base=process.cwd();
const dash=path.resolve(base,'dashboard/applications/foxxi-content-intelligence/dashboard-app');
const fox=path.resolve(base,'applications/foxxi-content-intelligence');
const require=createRequire(dash+'/package.json');
const {build}=require('esbuild');
const appSource=fs.readFileSync(dash+'/src/App.tsx','utf8');
const component=appSource.slice(appSource.indexOf('const citationRoute'),appSource.indexOf('const linkedChatPath'));
assert.ok(component.includes('VITE_FOXXI_NATIVE_CITATION_ORIGIN'));
const routeSource=`
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link,useLocation} from 'react-router-dom';
const signsOnly=()=>false;
type FoxxiSession={bearerToken:string};
${component}
function Fixture(){
 const [session,setSession]=useState<FoxxiSession|null>(null);
 const [signedOut,setSignedOut]=useState(false);
 return <><div role="banner">{session?'Signed in as fictional Beacon learner':'Not signed in'}</div>
 {!session && <button onClick={async()=>{const r=await fetch('/__fixture/session',{method:'POST',cache:'no-store'});if(r.ok){setSession(await r.json());setSignedOut(false);}}}>Sign in as fictional learner</button>}
 {session && <button onClick={()=>{setSession(null);setSignedOut(true);}}>Sign out</button>}
 <Routes><Route path="/" element={<Link to="/citations/beacon/rv1/s1/p1">Open signed citation</Link>}/>
 <Route path={citationRoute} element={<><Link to="/">Back</Link>{session?<ProtectedCitation session={session} transport="bridge"/>:<p role="status">{signedOut?'Signed out; passage unavailable.':'Sign in to view citation.'}</p>}</>}/></Routes></>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Fixture/></BrowserRouter>);
`;

// Reuse the independently signed operator, owner, direct assignment, and ordinary signed fixture
// browser token from the exact checked-in bridge test, without adding hosted fixture routes.
const source=fs.readFileSync(fox+'/tests/linked-owner-startup.check.mts','utf8');
const setup=source.slice(0,source.indexOf('const server=app.listen('))+source.slice(source.indexOf('const credential='),source.indexOf('const ask='));
const patched=setup.replace(/from '\.\.\/src\//g,"from '../src/") + `
 const assignment={schema,tenant,subject:learner.id,key:learner.key,epoch:1,state:'assigned',locator:loc,peer:fixedPeer,pin,peerReceipt:peer.peerReceipt,grantReceipt:grant.grantReceipt,issuedAt:now,expires:now+30000};
 rows.set(slot(GRAPH_RECORD_KIND.sourceAssignment,learner.id,...Object.values(loc)),assignment);assigned=true;
 export {app,session,text};
 export async function revoke(){return api.privateOwnerCommand(await sign(owner,{action:'revoke-grant',expected:2,peerReceipt:peer.peerReceipt,grantReceipt:grant.grantReceipt,pin}));}
`;
const tmp=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'foxxi-browser-'));
try {
 const runtime=await build({stdin:{contents:patched,sourcefile:'fixture.mts',resolveDir:fox+'/tests',loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',packages:'external'});
 // CJS module resolution via the exact checkout, not ESM relative resolution from a data URL.
 globalThis.fixtureRequire=createRequire(fox+'/package.json');
 const body=runtime.outputFiles[0].text.replace(/^import[^;]+from "(ethers|express)";$/gm,(line,mod)=>mod==='ethers'?line.replace(/^import (.*) from "ethers";$/,"const $1=globalThis.fixtureRequire('ethers');").replace(/ as /g,':'):"const express=globalThis.fixtureRequire('express');");
 const {app,session,text,revoke}=await import('data:text/javascript;base64,'+Buffer.from('const require=globalThis.fixtureRequire;\n'+body).toString('base64'));
 let bundle, requests=0;
 app.use((req,res,next)=>{
   if(req.path.startsWith('/api/foxxi/citations/v1/'))requests++;
   next();
 });
 app.post('/__fixture/session',(_req,res)=>res.set('Cache-Control','no-store').json({bearerToken:session}));
 app.get('/fixture.js',(_req,res)=>res.type('js').send(bundle));
 app.get('/',(_req,res)=>res.type('html').send('<!doctype html><div id="root"></div><script type="module" src="/fixture.js"></script>'));
 app.get('/citations/:source/:revision/:section/:passage',(_req,res)=>res.type('html').send('<!doctype html><div id="root"></div><script type="module" src="/fixture.js"></script>'));
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',tmp+'/key.pem','-out',tmp+'/cert.pem'],{stdio:'ignore'});
 const server=https.createServer({key:fs.readFileSync(tmp+'/key.pem'),cert:fs.readFileSync(tmp+'/cert.pem')},app);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='https://127.0.0.1:'+server.address().port;
 bundle=(await build({stdin:{contents:routeSource,sourcefile:'fixture.tsx',resolveDir:dash,loader:'tsx'},bundle:true,write:false,format:'esm',platform:'browser',define:{'import.meta.env.VITE_FOXXI_NATIVE_CITATION_ORIGIN':JSON.stringify(origin),'import.meta.env.VITE_FOXXI_PROTECTED_CITATION_BRIDGE':'undefined'}})).outputFiles[0].text;
 const boot=await import('node:net'); const spare=boot.createServer();spare.listen(0,'127.0.0.1');await once(spare,'listening');const port=spare.address().port;await new Promise(r=>spare.close(r));
 const child=spawn(path.join(process.env.CHROMEWEBDRIVER,'chromedriver'),['--port='+port],{stdio:'ignore'});
 let sid;
 const wd='http://127.0.0.1:'+port;
 const until=async(fn)=>{for(let i=0;i<70;i++){try{const v=await fn();if(v)return v;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Timed out waiting for fixture browser state');};
 const call=async(method,route,payload)=>{const r=await fetch(wd+route,{method,...(payload!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});const b=await r.json();if(!r.ok)throw Error(String(b.value?.error??r.status));return b.value;};
 try {
   await until(()=>call('GET','/status').then(v=>v.ready));
   const login=await call('POST','/session',{capabilities:{alwaysMatch:{browserName:'chrome',acceptInsecureCerts:true,'goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--user-data-dir='+tmp+'/profile']}}}});sid=login.sessionId;
   const run=(script,args=[])=>call('POST','/session/'+sid+'/execute/sync',{script,args});
   await call('POST','/session/'+sid+'/url',{url:origin+'/'});
   const click=async(txt)=>{await until(()=>run('return [...document.querySelectorAll("a,button")].some(e=>e.textContent===arguments[0])',[txt]));await run('[...document.querySelectorAll("a,button")].find(e=>e.textContent===arguments[0]).click()',[txt]);};
   const body=(text)=>until(()=>run('return document.body.textContent.includes(arguments[0])',[text]));
   await click('Open signed citation');await body('Sign in to view citation.');
   await click('Sign in as fictional learner');await until(()=>run('return document.querySelector("mark")?.textContent===arguments[0]',[text]));
   const href=await run('return location.href');assert.equal(href,origin+'/citations/beacon/rv1/s1/p1');
   assert.equal((await revoke()).version,3);
   await click('Back');await click('Open signed citation');await body('This passage is unavailable.');
   assert.equal(await run('return Boolean(document.querySelector("mark"))'),false);
   await click('Sign out');await body('Signed out; passage unavailable.');
   console.log('PASS real Chrome: synthetic ordinary sign-in, app citation route exact passage, signed owner withdrawal denies on reopening, sign-out hides passage, no credentials in URL.');
 } finally {if(sid)await call('DELETE','/session/'+sid).catch(()=>{});child.kill();await new Promise(r=>server.close(r));}
} finally {fs.rmSync(tmp,{force:true,recursive:true});}
