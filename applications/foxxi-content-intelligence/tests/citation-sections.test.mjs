import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {deriveAdminKeyPair, publishTenantDirectory, publishAssignmentPolicies,
  publishEnrollmentEventStream} from '../src/tenant-publisher.ts';
import {fetchFreshCitationSection} from '../src/tenant-fetcher.ts';

test('only fresh, scoped, admin-encrypted enrollment sections from the product publisher are accepted',async()=>{
  const files=new Map();
  const podUrl='https://enroll.qa.test/fiction/';
  // No outbound traffic. Preserve the product publisher's exact descriptors and ciphertext.
  const fetch=async(input,init={})=>{
    const url=String(input);
    assert.ok(url.startsWith(podUrl));
    if(init.method==='DELETE') { files.delete(url);return new Response(null,{status:204}); }
    if(init.method==='PUT') {
      files.set(url,{body:init.body,type:new Headers(init.headers).get('content-type')});
      return new Response(null,{status:201});
    }
    const x=files.get(url);
    return x?new Response(x.body,{headers:{'Content-Type':x.type,'ETag':'"roundtrip"'}}):new Response('',{status:404});
  };
  const seed=randomBytes(32).toString('hex');
  const args={podUrl,fetch,authoritativeSource:'did:web:enroll.qa.test',adminKeySeed:seed,
    adminWebId:'did:web:enroll.qa.test:admin'};
  const opts={...args,forceClosed:true,adminKeyPair:deriveAdminKeyPair(seed)};
  const directory={users:[],groups:[]};
  const policies=[{policy_id:'one',enabled:true}];
  const events=[{event_id:'two',status:'pending'}];
  await publishTenantDirectory(directory,args);
  await publishAssignmentPolicies(policies,args);
  await publishEnrollmentEventStream(events,args);
  for (const [kind, rows] of [['TenantDirectory',directory],['AssignmentPolicySet',policies],
     ['EnrollmentEventStream',events]]) assert.deepEqual(await fetchFreshCitationSection(opts,kind),rows);
  const current=()=>fetchFreshCitationSection(opts,'EnrollmentEventStream');
  await assert.rejects(fetchFreshCitationSection({...opts,forceClosed:false},'TenantDirectory'));
  await assert.rejects(fetchFreshCitationSection({...opts,authoritativeSource:'did:web:other.qa.test'},'TenantDirectory'));
  await assert.rejects(fetchFreshCitationSection(opts,'TenantMembership'));
  const event=[...files.keys()].find(k=>k.endsWith('/enrollment-events-graph.envelope.jose.json'));
  const policy=[...files.keys()].find(k=>k.endsWith('/assignment-policies-graph.envelope.jose.json'));
  assert.ok(event && policy);
  files.set(event,files.get(policy));
  await assert.rejects(current());
  files.set(event,{type:'text/turtle',body:'<urn:scope#bundleJson> "W10=" .'});
  await assert.rejects(current());
  files.delete(event);
  await assert.rejects(current());
});
