// Expression loaded by a trusted connector host. No network, credentials or file access.
// Return only selected labels, timestamps, provider object keys and outcome categories.
(async function collect(call,config,cache=[],asOf=Date.now()){
  const rows=[], coverage={}, errors=[], done=new Set(cache), examined=new Set();
  const since=asOf-28*86400000;
  const validId=s=>typeof s==="string"&&/^[a-zA-Z0-9._-]{4,220}$/.test(s);
  const stamp=x=>{const n=Date.parse(x);return n>=since&&n<=asOf?new Date(n).toISOString():null};
  function event(app,project,action,id,at,outcome=null){
    const ts=stamp(at);
    if(!ts||!validId(id))return;
    rows.push({app,project,action,id,ts,outcome});
  }
  async function batch(name,f){
    const start=rows.length;
    try{await f();coverage[name]=rows.length-start}
    catch{errors.push(name);coverage[name]=null}
  }
  function list(a){if(!Array.isArray(a))throw Error("Unavailable source");return a}
  const {owner,repos,railway,link_id,artifacts,sites}=config;
  const me=await call("github_get_user_login",{});
  if(me.login!==owner)throw Error("Wrong GitHub account");
  for(const [repo,project] of Object.entries(repos)){
    await batch("GitHub / "+repo,async()=>{
      const repoId=owner+"/"+repo;
      const r=await call("github_search_commits",{query:"",repository_full_name:repoId,sort:"committer-date",order:"desc",topn:100});
      for(const x of list(r.commits)){
        if(x.repository_full_name!==repoId)continue;
        event("GitHub",project,"Commit",x.sha,x.created_at);
      }
    });
  }
  await batch("ChatGPT",async()=>{
    const q=Object.keys(artifacts).map(term=>({q:'"'+term+'"',search_title_only:true}));
    const res=await call("library_search",{search_query:q,filters:{source:"generated",modified_after:new Date(since).toISOString()},
                 result_format:"metadata_only",top_k:100,sort:"modified_at",sort_order:"desc"});
    for(const r of list(res.results)){
      const name=r.name||r.metadata?.name||"";
      if(r.metadata?.model_generated===false||/^Interego-Work-Model/i.test(name))continue;
      const pref=Object.keys(artifacts).find(x=>name.toLowerCase().startsWith(x.toLowerCase()));
      if(!pref)continue;
      const action=/\.(zip|exe|msi|pyz|whl)$/i.test(name)?"Package saved":
           /\.(mp4|webm|png|gif|jpe?g)$/i.test(name)?"Media saved":"Artifact saved";
      event("ChatGPT",artifacts[pref],action,(r.library_file_id||r.file_id)+"_"+String(r.version_id||"0"),r.modified_at||r.created_at);
    }
  });
  for(const [projectId,[project,prefix]] of Object.entries(railway)){
    await batch("Railway / "+project,async()=>{
      let services=null;
      if(prefix){
        const s=await call("railway_list_services",{link_id,projectId});
        services=new Set(list(s.services).filter(x=>x.name.startsWith(prefix)).map(x=>x.id));
        if(!services.size)throw Error("Missing scoped services");
      }
      const answer=await call("railway_list_deployments",{link_id,projectId,limit:50});
      for(const d of list(answer.deployments)){
        if(services&&!services.has(d.serviceId))continue;
        if(!validId(d.id))continue;
        event("Railway",project,"Deployment started",d.id,d.createdAt);
        const result=({SUCCESS:"Succeeded",CRASHED:"Crashed",FAILED:"Failed"})[d.status];
        if(result&&Date.parse(d.updatedAt)>=Date.parse(d.createdAt))
          event("Railway",project,"Deployment result",d.id,d.updatedAt,result);
      }
    });
  }
  for(const [project_id,project] of Object.entries(sites)){
    await batch("Sites / "+project,async()=>{
      const answer=await call("sites_list_site_versions",{project_id,limit:50});
      const ids=[...new Set(list(answer.items).filter(x=>x.project_id===project_id&&validId(x.deployment_id)).map(x=>x.deployment_id))];
      ids.forEach(id=>examined.add(id));
      const fresh=ids.filter(id=>!done.has(id)).slice(0,18);
      // Older saved versions may have been published later than recent versions.
      for(let i=0;i<fresh.length;i+=3){
        await Promise.all(fresh.slice(i,i+3).map(async deployment_id=>{
          try{
            const d=await call("sites_get_deployment_status",{project_id,deployment_id});
            if(d.id!==deployment_id||d.project_id!==project_id)throw Error();
            if(!["publish","preview"].includes(d.type)||!["failed","succeeded"].includes(d.status))return;
            if(!Number.isFinite(Date.parse(d.updated_at))||Date.parse(d.updated_at)>asOf)return;
            event("Sites",project,d.type==="publish"?"Publish":"Preview",d.id,d.updated_at,d.status==="succeeded"?"Succeeded":"Failed");
            done.add(d.id);
          }catch{errors.push("Sites status / "+project)}
        }));
      }
    });
  }
  return {rows,coverage,errors:[...new Set(errors)],cache:[...done].filter(x=>examined.has(x)).sort(),asOf:new Date(asOf).toISOString()};
})
