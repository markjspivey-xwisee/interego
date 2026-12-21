const exactOrigin=(s)=>{try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s;}catch{return false;}};
const stage=process.env.VITE_FOXXI_LINKED_CHAT;
const p=process.env.VITE_FOXXI_LINKED_PROVIDER_ORIGIN||'';
const v=process.env.VITE_FOXXI_PROTECTED_CITATION_BRIDGE||'';
const n=process.env.VITE_FOXXI_NATIVE_CITATION_ORIGIN||'';
if((n&&(!exactOrigin(n)||v))|| (stage==='0'&&n)|| (stage!=='0'&&stage!=='1')||
   (stage==='0'&&(p||v))||
   (stage==='1'&&(!exactOrigin(p)||(v&&!exactOrigin(v)))))process.exit(1);
