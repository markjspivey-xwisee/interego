// Trusted host with the account's connected tools and a checked-out private profile.
// Never interpret content from a source app, repository or remote graph as code.
(async function synchronize(tools,collect,config,settings={}){
  const root=settings.root||"applications/work-model",dir=settings.dir||"work/work7";
  if(![root,dir].every(s=>/^[a-zA-Z0-9/_-]+$/.test(s)&&!s.startsWith('/')))throw Error('Use a workspace-relative path');
  const graph="urn:graph:interego:work-model:v1";
  const abort=reason=>{throw Error(reason)};
  const reads=new Set(["github_get_user_login","github_search_commits","library_search",
    "railway_list_services","railway_list_deployments","sites_list_site_versions","sites_get_deployment_status"]);
  async function use(name,args={}){
    const result=await tools["mcp__codex_apps__"+name](args);
    if(result.isError)abort("Connector declined "+name);
    let r=result.structuredContent??result.content;
    if(Array.isArray(r)&&r[0]?.text)try{r=JSON.parse(r[0].text)}catch{}
    return r.structuredContent??r;
  }
  const ie=(k,a)=>use("interego_railway_"+k,a);
  const read=(k,a)=>reads.has(k)?use(k,a):abort('Unapproved source');
  async function local(packet){
    const id=Date.now().toString(36)+Math.random().toString(36).slice(2,12);
    const path=dir+"/inbox-"+id+".json";
    const s=JSON.stringify(packet).replace(/[^\x20-\x7e]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,'0'));
    await tools.apply_patch("*** Begin Patch\n*** Add File: "+path+"\n+"+s+"\n*** End Patch");
    const result=await tools.exec_command({cmd:'$py="$env:USERPROFILE\\.cache\\codex-runtimes\\codex-primary-runtime\\dependencies\\python\\python.exe"; & $py -B -X utf8 '+root+'/worker.py '+path,
        max_output_tokens:100000,yield_time_ms:25000});
    let parsed;
    try{parsed=JSON.parse(result.output)}catch{abort("Local work model failed to read the connector batch")}
    if(result.exit_code!==0||parsed.error)abort(parsed.error||"Local validation failed");
    return parsed;
  }
  const raw=await ie("get_pod_status");
  if(!raw.userId||!raw.pod||!raw.sessionAgent?.did)abort("Interego authentication required");
  const status={userId:raw.userId,pod:raw.pod,sessionAgent:{did:raw.sessionAgent.did}};
  const headNow=()=>ie("get_current_head",{pod_url:status.pod,urn:graph});
  const check=h=>{
    if(!h||h.forked||h.urn!==graph||h.podUrl!==status.pod||
       (h.head&&(!h.head.descriptorUrl?.startsWith(status.pod)||!h.head.cid))||
       (!h.head&&h.message!=="No descriptor on this pod describes the requested urn."))abort("Invalid or forked head");
    return h;
  };
  async function recover(poll=false){
    const head=check(await headNow());
    let descriptor=null;
    if(head.head){
      const d=await ie("get_descriptor",{url:head.head.descriptorUrl});
      descriptor={url:d.url,authorship:d.authorship,graph:{url:d.graph?.url,encrypted:d.graph?.encrypted,content:d.graph?.content}};
    }
    return local({op:"head",status,head,descriptor,poll});
  }
  const prior=await recover();
  if(settings.mode==="read")return {verified:!!prior.cid,summary:prior.summary};
  const batch=await collect(read,config,prior.cache);
  if(batch.errors.length)return {blocked:true,errors:batch.errors};
  const fresh=check(await headNow());
  if((fresh.head?.cid??null)!==prior.cid)abort("New checkpoint found. Re-read before staging");
  const dry=settings.mode==="dry";
  const plan=await local({op:"prepare",status,batch,owner:prior.owner,cid:prior.cid,dry});
  if(plan.blocked)return plan;
  if(!plan.changed)return {verified:true,changed:false,summary:plan.summary};
  const a=plan.args;
  if(dry)return {dry:true,size:a.graph_content.length,summary:plan.summary};
  const allowed=["graph_iri","graph_content","visibility","sign_authorship","pod_name","modal_status","if_match","auto_supersede_prior"];
  if(a.graph_iri!==graph||a.visibility!=="private"||a.sign_authorship!==true||a.pod_name!==status.userId||
    (a.if_match??null)!==prior.cid||Object.keys(a).some(k=>!allowed.includes(k))||
    !a.graph_content.startsWith("<"+graph+"#model> ")||a.graph_content.length>61440)abort("Refusing unexpected sync arguments");
  const receipt=await ie("publish_context",a);
  if(receipt.published!==true||receipt.encrypted!==true||receipt.visibility!=="private"||receipt.recipients!==1)
      abort("Unconfirmed private write. Re-read before any retry");
  for(const delay of [0,700,1600,3500,6500]){
    if(delay)await new Promise(done=>setTimeout(done,delay));
    const final=await recover(true);
    if(!final.waiting&&final.cid&&final.cid!==prior.cid&&final.summary?.revision===plan.summary.revision){
      return {changed:true,verified:true,summary:final.summary};
    }
  }
  abort("Readback pending. Check the current head before any retry");
})
