/**
 * The routes of device keeping (device-keep.ts, DEVICE-KEEP.md). Added only when DEVICE_KEEP_CLIENTS names an application.
 *
 *   GET  /.well-known/device-keep   what is on: the applications, the proof templates, the window
 *   GET  /keep                      the page (this origin only, hash-only CSP, no framing). It reads the request from its
 *                                   fragment, shows the application and the device's code, and runs the passkey ceremony
 *                                   through the existing /auth/webauthn routes, bound to the request (KeepProofs)
 *   POST /keep/options {req, tab}   a usernameless webauthn-authenticate challenge bound to this request and to the tab whose
 *                                   secret hashes to `tab` (own Origin only)
 *   POST /keep/approve {req, tab}   after a passkey ceremony bound to this request, from the tab that holds the secret: the code
 *                                   and the address to return to
 *   POST /keep/exchange {code, publicKeyJwk, proof}   the application's server: lists the device in <pod>/device-keys
 *   POST /keep/leave {userId, audience, publicKeyJwk, expiresAt, proof}   a device removes itself (its own key, no passkey)
 */
import * as crypto from 'node:crypto';
import type express from 'express';
import { applyKeep, applyLeave, devicePublicKey, devicesOf, keepExchangePayload, keepLeavePayload, keepRequestHash, KeepError, KEEP_WINDOW_SECONDS,
  parseKeepRequest, SpentLeaves, KeepSpent, keepCeremonyMark, keepTab, keepTabHash, type DeviceKeyDocument, type DeviceOwner, type KeepClient, type KeepCodes, type KeepProofs } from './device-keep.js';
import { playKeyThumbprint, verifyPlayProof } from './provisional-play.js';
import { scriptJson } from './provisional-general-guest-routes.js';

export interface DeviceKeepDeps {
  issuer: string;
  clients: ReadonlyMap<string, KeepClient>;
  codes: KeepCodes;
  proofs: KeepProofs;
  terms?: { version: string; url: string; privacyUrl: string };
  /** A usernameless webauthn-authenticate challenge on this server's relying party, marked with the request's hash. */
  challenge(req: express.Request, keepHash: string): Promise<Record<string, unknown>>;
  /** The owner, read from its record now; null when it does not exist, is deleted or holds no credential. Throws when unreadable. */
  owner(userId: string): Promise<DeviceOwner | null>;
  /**
   * Read `<pod>/device-keys` (null when absent) and write what `change` returns, conditionally on what was read, under the
   * owner's lock; null from `change` writes nothing. Resolves to the document as it now stands.
   */
  updateDevices(userId: string, change: (prev: unknown) => DeviceKeyDocument | null): Promise<DeviceKeyDocument | null>;
  /** The public pod address of an owner, as identity states it elsewhere (CSS_PUBLIC_URL). */
  podUrl(userId: string): string;
  /** Delete an owner's device list (its account was deleted). */
  forgetDevices(userId: string): Promise<void>;
  limiters: { page: express.RequestHandler; ceremony: express.RequestHandler; exchange: express.RequestHandler };
  log(message: string): void;
}

const STYLE = `:root{color-scheme:dark;--ink:#ecebe6;--dim:#a8b0ba;--line:#2b3440;--accent:#ffb24a}*{box-sizing:border-box}body{margin:0;background:#0d1117;color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:520px;margin:0 auto;padding:24px 18px 40px}h1{font-size:22px;margin:0 0 12px}p{margin:0 0 12px}.box{border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 14px}.code{font:600 20px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;color:var(--accent)}.dim{color:var(--dim);font-size:14px}button{font:inherit;font-weight:600;min-height:48px;padding:10px 16px;border-radius:10px;border:0;background:var(--accent);color:#1a1206;cursor:pointer;width:100%;margin:0 0 10px}button.quiet{background:none;color:var(--ink);border:1px solid var(--line)}button:disabled{opacity:.5}label{display:block;margin:0 0 6px}input[type=text]{font:inherit;width:100%;min-height:44px;padding:8px 10px;border-radius:9px;border:1px solid var(--line);background:#06090d;color:var(--ink);margin:0 0 10px}a{color:#7fd3c7}#status{min-height:1.5em;color:var(--accent)}`;

const SCRIPT = `(function(){"use strict";
var C=__CONFIG__,$=function(i){return document.getElementById(i)},req=null,raw="",hash="",tab=b64u(crypto.getRandomValues(new Uint8Array(32))),tabHash="";
function b64u(b){var s="",a=new Uint8Array(b);for(var i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return btoa(s).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
function unb64u(s){s=String(s).replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";var b=atob(s),a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.buffer}
function say(t){$("status").textContent=t||""}
function code(tp){var b=new Uint8Array(unb64u(tp)),n=0,o="",A="0123456789ABCDEFGHJKMNPQRSTVWXYZ";for(var i=0;i<5;i++)n=n*256+b[i];for(var j=0;j<8;j++){o=A[n%32]+o;n=Math.floor(n/32)}return o.slice(0,4)+"-"+o.slice(4)}
function busy(on){["use","create","name"].forEach(function(i){var e=$(i);if(e)e.disabled=!!on})}
async function post(path,body){var r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});var j={};try{j=await r.json()}catch(e){}j.status=r.status;return j}
function back(err){var a=C.apps[req.audience];location.replace(req.audience+a.returnPath+"#error="+encodeURIComponent(err)+"&state="+encodeURIComponent(req.state))}
function encodeCred(c){var r=c.response,o={id:c.id,rawId:b64u(c.rawId),type:c.type,clientExtensionResults:c.getClientExtensionResults?c.getClientExtensionResults():{},response:{clientDataJSON:b64u(r.clientDataJSON)}};
 if(c.authenticatorAttachment)o.authenticatorAttachment=c.authenticatorAttachment;
 if(r.attestationObject){o.response.attestationObject=b64u(r.attestationObject);o.response.transports=r.getTransports?r.getTransports():[]}
 else{o.response.authenticatorData=b64u(r.authenticatorData);o.response.signature=b64u(r.signature);if(r.userHandle)o.response.userHandle=b64u(r.userHandle)}return o}
async function approve(){var a=await post("/keep/approve",{req:req,tab:tab});if(a.status!==200||!a.redirect){busy(false);return say(a.error==="keep_passkey_required"?"The passkey step did not finish. Try again.":"Not kept: "+(a.error||a.status))}
 var u=new URL(a.redirect);if(u.origin!==req.audience){busy(false);return say("Refused: the answer pointed somewhere else.")}say("Kept. Returning to "+C.apps[req.audience].name+"...");location.replace(a.redirect)}
async function options(){if(!tabHash)tabHash=b64u(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(tab))));var o=await post("/keep/options",{req:req,tab:tabHash});if(o.status!==200)throw new Error(o.error==="keep_request_expired"?"This request ran out of time. Go back and press the button again.":(o.error||"could not start"));hash=o.hash;return o.options}
$("use").onclick=async function(){busy(true);say("Waiting for your passkey...");try{var opt=await options();
 var pk={challenge:unb64u(opt.challenge),rpId:opt.rpId,userVerification:"required",timeout:120000,allowCredentials:[]};
 var cred=await navigator.credentials.get({publicKey:pk});var r=await post("/auth/webauthn/authenticate",{response:encodeCred(cred)});
 if(r.status!==200||!r.keep){busy(false);return say(r.status===401||r.status===404?"That passkey is not on an Interego account here. Create one below.":"Not signed in: "+(r.error||r.status))}await approve()}
 catch(e){busy(false);say(e&&e.name==="NotAllowedError"?"No passkey was used.":(e&&e.message)||"That did not work.")}};
$("create").onclick=async function(){var name=$("name").value.trim();if(!name){$("name").focus();return say("Type a name for your Interego account first.")}
 if(C.terms&&!$("agree").checked)return say("Agree to the terms first.");busy(true);say("Making your passkey...");
 try{await options();var o=await post("/auth/webauthn/register-options",{name:name,keep:hash,termsVersion:C.terms?C.terms.version:undefined});if(o.status!==200)throw new Error(o.error||"could not start");
  var pk={challenge:unb64u(o.challenge),rp:o.rp,user:{id:unb64u(o.user.id),name:o.user.name,displayName:o.user.displayName},pubKeyCredParams:o.pubKeyCredParams,timeout:120000,attestation:"none",
   authenticatorSelection:{residentKey:"required",requireResidentKey:true,userVerification:"required"},excludeCredentials:(o.excludeCredentials||[]).map(function(x){return{type:"public-key",id:unb64u(x.id)}})};
  var cred=await navigator.credentials.create({publicKey:pk});var r=await post("/auth/webauthn/register",{response:encodeCred(cred)});
  if(r.status!==200||!r.keep){busy(false);return say("Not created: "+(r.error||r.status))}await approve()}
 catch(e){busy(false);say(e&&e.name==="NotAllowedError"?"No passkey was made.":(e&&e.message)||"That did not work.")}};
$("cancel").onclick=function(){if(req)back("cancelled");else history.back()};
(async function(){try{var m=/(?:^#|&)req=([A-Za-z0-9_-]+)/.exec(location.hash);history.replaceState(null,"",location.pathname);if(!m)throw 0;raw=m[1];req=JSON.parse(new TextDecoder().decode(unb64u(raw)));if(!req||!C.apps[req.audience])throw 0}
 catch(e){$("what").textContent="This page is opened by an application, with a request in its address. Nothing to do here.";return}
 var app=C.apps[req.audience],tp=b64u(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify({crv:"P-256",kty:"EC",x:req.publicKeyJwk.x,y:req.publicKeyJwk.y}))));
 $("app").textContent=app.name;$("origin").textContent=req.audience;$("code").textContent=code(tp);
 $("what").textContent=(req.remove&&req.remove.length?app.name+" asks to remove "+req.remove.length+" other device"+(req.remove.length>1?"s":"")+" from your account and keep this one.":app.name+" asks to keep the player on this device with your Interego account.")+" It gets this device's public key and your Interego name and pod address. It never gets your passkey.";
 if(!window.PublicKeyCredential){say("This browser cannot use passkeys.");return}$("ask").hidden=false;if(req.remove&&req.remove.length)$("new").hidden=true;if(C.terms)$("termsrow").hidden=false})()})();`;

function escapeHtml(s: string): string { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }

/** The page and its Content-Security-Policy (one script, one style sheet, both by hash). */
export function deviceKeepPage(config: { issuer: string; apps: Record<string, { name: string; returnPath: string }>; terms?: { version: string; url: string; privacyUrl: string } }): { html: string; csp: string } {
  const script = SCRIPT.replace('__CONFIG__', () => scriptJson(config));
  const hash = (text: string) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
  const terms = config.terms ? `<p id="termsrow" hidden><label><input type="checkbox" id="agree"> I agree to Interego's <a href="${escapeHtml(config.terms.url)}" target="_blank" rel="noopener noreferrer">Terms</a> and <a href="${escapeHtml(config.terms.privacyUrl)}" target="_blank" rel="noopener noreferrer">Privacy Notice</a>.</label></p>` : '';
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Keep this device - Interego</title><style>${STYLE}</style></head><body><main>
<h1>Keep with Interego</h1>
<div class="box"><p><b id="app">An application</b> <span class="dim" id="origin"></span></p><p id="what">Reading the request...</p>
<p class="dim">Check that your game shows this device code:</p><p class="code" id="code">----</p></div>
<div id="ask" hidden>
<p>Already have a passkey for Interego? Use it. It may be in Google Password Manager, iCloud Keychain, Windows Hello, a security key or another password manager; your browser may also offer a phone nearby (a QR code).</p>
<button id="use" type="button">Use my passkey</button>
<div id="new"><p class="dim">New to Interego? Make a passkey here. Your account is the passkey: no password, no email. Kept a player on another device already? Do not make a second account: use your passkey, and if this device does not have it, let your browser use your phone (it offers a QR code), or add a passkey to your account first.</p>
<label for="name">Name for your Interego account (shown in games as your house)</label><input type="text" id="name" maxlength="40" autocomplete="nickname">
${terms}<button id="create" class="quiet" type="button">Create a passkey</button></div>
</div>
<button id="cancel" class="quiet" type="button">Cancel</button>
<p id="status" role="status"></p>
<p class="dim">Interego never shows your passkey to the application, and the application's private key never leaves your device.</p>
</main><script>${script}</script></body></html>`;
  const csp = `default-src 'none'; script-src ${hash(script)}; style-src ${hash(STYLE)}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  return { html, csp };
}

export function mountDeviceKeep(app: express.Express, deps: DeviceKeepDeps): boolean {
  if (!deps.clients.size) return false;
  const now = () => Math.floor(Date.now() / 1000);
  const ownOrigin = new URL(deps.issuer).origin;
  const apps = Object.fromEntries([...deps.clients].map(([audience, c]) => [audience, { name: c.name, returnPath: c.returnPath }]));
  const page = deviceKeepPage({ issuer: deps.issuer, apps, ...(deps.terms ? { terms: deps.terms } : {}) });
  const leaves = new SpentLeaves();
  // An account's deletion (POST /users/me/delete, server.ts) takes its device list with it, so its devices stop acting for it.
  // Mounted ahead of that route, this only watches its answer: the deletion itself is untouched. Best-effort, like the agent
  // registry's DELETE; a deletion sent again (its token still opens the tombstone) sends it again.
  app.post('/users/me/delete', (_req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      const b = body as { deleted?: unknown; userId?: unknown } | null;
      if (res.statusCode === 200 && b?.deleted === true && typeof b.userId === 'string') {
        const userId = b.userId;
        void deps.forgetDevices(userId).catch(err => deps.log(`WARN: device list of deleted account ${userId} not deleted: ${(err as Error).message}`));
      }
      return json(body);
    };
    next();
  });
  app.get('/.well-known/device-keep', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ issuer: deps.issuer, enabled: true, page: `${deps.issuer}/keep`, exchangeEndpoint: `${deps.issuer}/keep/exchange`, leaveEndpoint: `${deps.issuer}/keep/leave`,
      applications: Object.entries(apps).map(([audience, a]) => ({ audience, name: a.name, returnPath: a.returnPath, maxDevices: deps.clients.get(audience)!.maxDevices })),
      windowSeconds: KEEP_WINDOW_SECONDS, proofAlgorithm: 'ECDSA-P256-SHA256', proofEncoding: 'base64url-ieee-p1363',
      requestProofTemplate: 'interego-keep-request-v1\\n{audience}\\n{thumbprint}\\n{state}\\n{expiresAt}\\n{remove, comma-joined}',
      exchangeProofTemplate: 'interego-keep-exchange-v1\\n{issuer}\\n{code}',
      leaveProofTemplate: 'interego-keep-leave-v1\\n{issuer}\\n{audience}\\n{userId}\\n{thumbprint}\\n{expiresAt}',
      deviceList: '<pod>device-keys (application/ld+json, public read, written only by identity)' });
  });
  app.get('/keep', deps.limiters.page, (_req, res) => {
    res.setHeader('Content-Security-Policy', page.csp);
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('html').send(page.html);
  });
  const route = (fn: (req: express.Request) => Promise<unknown>): express.RequestHandler => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try { res.json(await fn(req)); }
    catch (error) {
      if (error instanceof KeepError) { res.status(error.status).json({ error: error.code }); return; }
      deps.log(`Device keep dependency unavailable: ${(error as Error).name}: ${(error as Error).message}`);
      res.status(503).json({ error: 'device_keep_unavailable' });
    }
  };
  const spent = new KeepSpent<Record<string, unknown>>();
  const own = (req: express.Request) => { if (req.get('origin') !== ownOrigin) throw new KeepError(403, 'keep_page_only'); };
  app.post('/keep/options', deps.limiters.ceremony, route(async req => {
    own(req);
    const r = parseKeepRequest(req.body?.req, deps.clients, now());
    // The mark binds the ceremony to this request and to the tab that asked (keepCeremonyMark): the request alone is known to
    // whoever wrote the link.
    const hash = keepCeremonyMark(keepRequestHash(r), keepTab(req.body?.tab));
    return { hash, options: await deps.challenge(req, hash) };
  }));
  app.post('/keep/approve', deps.limiters.ceremony, route(async req => {
    own(req);
    const r = parseKeepRequest(req.body?.req, deps.clients, now());
    // `tab` is the secret whose hash went to /keep/options: only the browser that ran the ceremony has it.
    const userId = deps.proofs.take(keepCeremonyMark(keepRequestHash(r), keepTabHash(keepTab(req.body?.tab))));
    if (!userId) throw new KeepError(401, 'keep_passkey_required');
    if (!await deps.owner(userId)) throw new KeepError(401, 'account_unavailable');
    const code = deps.codes.seal({ userId, audience: r.audience, thumbprint: r.thumbprint, state: r.state, remove: r.remove });
    const client = deps.clients.get(r.audience)!;
    deps.log(`Device keep approved for ${userId} (${r.audience}, remove=${r.remove.length})`);
    return { redirect: `${r.audience}${client.returnPath}#code=${encodeURIComponent(code)}&state=${encodeURIComponent(r.state)}` };
  }));
  app.post('/keep/exchange', deps.limiters.exchange, route(async req => {
    const c = deps.codes.open(req.body?.code);
    const key = devicePublicKey(req.body?.publicKeyJwk);
    const thumbprint = playKeyThumbprint(key);
    if (thumbprint !== c.thumbprint) throw new KeepError(401, 'wrong_device');
    if (!verifyPlayProof(key, keepExchangePayload(deps.issuer, req.body.code), req.body?.proof)) throw new KeepError(401, 'invalid_device_proof');
    // A code changes the list once: a second exchange answers what the first did and changes nothing (so a device that was
    // removed or left is not put back by replaying its code).
    const before = spent.get(c.n); if (before) return before;
    const client = deps.clients.get(c.audience); if (!client) throw new KeepError(401, 'unknown_application');
    const owner = await deps.owner(c.userId); if (!owner) throw new KeepError(401, 'account_unavailable');
    let removed: string[] = [];
    const doc = await deps.updateDevices(c.userId, prev => {
      const next = applyKeep(prev, owner, { audience: c.audience, key, thumbprint, remove: c.remove, maxDevices: client.maxDevices });
      removed = next.removed; return next.changed ? next.document : null;
    });
    const devices = doc ? devicesOf(doc, c.audience) : [];
    if (!devices.some(d => d.thumbprint === thumbprint)) throw new KeepError(503, 'device_keep_unconfirmed');
    deps.log(`Device kept for ${c.userId} (${c.audience}): ${devices.length} device(s), removed ${removed.length}`);
    const answer = { kept: true, issuer: deps.issuer, audience: c.audience, thumbprint, userId: c.userId, ownerDid: owner.ownerDid, webId: owner.webId,
      name: owner.name, podUrl: deps.podUrl(c.userId), devicesUrl: owner.documentUrl, devices, removed };
    spent.put(c.n, c.exp, answer);
    return answer;
  }));
  app.post('/keep/leave', deps.limiters.exchange, route(async req => {
    const b = req.body ?? {};
    if (!deps.clients.has(b.audience)) throw new KeepError(400, 'unknown_application');
    if (typeof b.userId !== 'string' || !/^u-[a-z0-9-]{1,64}$/.test(b.userId)) throw new KeepError(400, 'invalid_keep_request');
    if (!Number.isInteger(b.expiresAt) || b.expiresAt <= now() || b.expiresAt > now() + KEEP_WINDOW_SECONDS) throw new KeepError(401, 'keep_request_expired');
    const key = devicePublicKey(b.publicKeyJwk);
    const thumbprint = playKeyThumbprint(key);
    if (!verifyPlayProof(key, keepLeavePayload(deps.issuer, b.audience, b.userId, thumbprint, b.expiresAt), b.proof)) throw new KeepError(401, 'invalid_device_proof');
    if (!leaves.use(b.proof, b.expiresAt)) throw new KeepError(409, 'leave_already_used');
    const owner = await deps.owner(b.userId); if (!owner) throw new KeepError(401, 'account_unavailable');
    let changed = false;
    const doc = await deps.updateDevices(b.userId, prev => { const next = applyLeave(prev, owner, b.audience, thumbprint); changed = next.changed; return next.changed ? next.document : null; });
    deps.log(`Device left ${b.userId} (${b.audience}): ${changed ? 'removed' : 'was not listed'}`);
    return { removed: changed, devices: doc ? devicesOf(doc, b.audience) : [] };
  }));
  return true;
}
