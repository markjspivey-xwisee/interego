import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtemp, readdir, readFile, writeFile, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createEncryptedStore} from '../security.mjs';
import {createHealthBridge} from '../bridge.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const sentinels=['FICTITIOUS_UPSTREAM_TOKEN','FICTIONAL_RECORD_TEXT','FICTIONAL_OAUTH_CODE'];

test('bridge errors do not echo unexpected upstream material or log request data',async t=>{
  const server=createServer();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const base='http://127.0.0.1:'+server.address().port;
  const consoleCalls=[];
  for(const k of ['log','error','warn','info'])t.mock.method(console,k,(...v)=>consoleCalls.push(v));
  const error=Object.assign(new Error(sentinels[1]),{code:sentinels[0]});
  const bridge=createHealthBridge({publicUrl:base,relayUrl:'https://relay.example.test',
    store:{},security:{},fetch:async()=>{throw error}});
  server.on('request',bridge.handler);
  const bad=await fetch(base+'/oauth/interego/start',{redirect:'manual'});
  assert.equal(bad.status,500);
  const json=await bad.text();
  const callback=await fetch(base+'/oauth/interego/callback?code='+sentinels[2],{redirect:'manual'});
  const callbackOutput=callback.headers.get('location')??'';
  for(const s of sentinels){
    assert.equal(JSON.stringify(consoleCalls).includes(s),false,'unexpected app console output');
    assert.equal(json.includes(s),false,'unexpected material in error response');
    assert.equal(callbackOutput.includes(s),false,'unexpected material in error redirect');
  }
  assert.match(json,/operation_unavailable/);
});

test('disconnect removes the locally held credential but keeps the synthetic record',async ()=>{
  const actor={principal:'urn:test:owner',userId:'fictional'};
  const id='duke:Observation:fixture',ownerKey='owner:'+sha(actor.principal);
  const resourceKey='record:'+sha(actor.principal+':'+id);
  const entries=new Map([[ownerKey,{principal:actor.principal,consent:{enabled:true},sources:{duke:{connected:true,token:{access_token:sentinels[0]}}},
    records:[{id,source:'duke',resourceType:'Observation'}]}],[resourceKey,{id,raw:{value:7}}]]);
  const b=createHealthBridge({publicUrl:'https://health.example.test',relayUrl:'https://relay.example.test',
    store:{get:async k=>entries.get(k)??null,put:async(k,v)=>entries.set(k,v)},security:{}});
  const receipt=await b.apiOperation(actor,'revoke',{source:'duke'});
  assert.equal(receipt.retainedRecords,1);
  assert.equal(JSON.stringify(entries.get(ownerKey)).includes(sentinels[0]),false);
  assert.equal(entries.get(resourceKey).raw.value,7);
});

test('encrypted recovery requires the original namespace and key, not only volume bytes',async ()=>{
  const dir=await mkdtemp(join(tmpdir(),'health-fictional-volume-'));
  const other=await mkdtemp(join(tmpdir(),'health-fictional-restore-'));
  const logical='fixture:public-fake-record',payload={value:7,marker:sentinels[1]},keyHex='4f'.repeat(32);
  const store=createEncryptedStore({directory:dir,keyHex});
  await store.put(logical,payload);
  const [filename]=await readdir(dir), original=join(dir,filename);
  const snapshot=await readFile(original);
  assert.equal(snapshot.includes(Buffer.from(sentinels[1])),false);
  await writeFile(join(other,filename),snapshot);
  await assert.rejects(createEncryptedStore({directory:other,keyHex}).get(logical),/storage_integrity_failure/);
  await unlink(original);
  assert.equal(await createEncryptedStore({directory:dir,keyHex}).get(logical),null);
  await writeFile(original,snapshot);
  await assert.rejects(createEncryptedStore({directory:dir,keyHex:'5e'.repeat(32)}).get(logical),/storage_integrity_failure/);
  assert.deepEqual(await createEncryptedStore({directory:dir,keyHex}).get(logical),payload);
  await unlink(original);
  await unlink(join(other,filename));
});
