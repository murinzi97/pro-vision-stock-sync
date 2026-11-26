(function(){
'use strict';
/* ================= helpers ================= */
var $=function(s,r){return(r||document).querySelector(s)};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var fmt=function(n){return Math.round(+n||0).toLocaleString('en-US')};
var money=function(n){return fmt(n)+' RWF'};
var pad=function(n,l){return String(n).padStart(l||2,'0')};
var dstr=function(t){var d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var tstr=function(t){var d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())};
var sod=function(t){var d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
var DAY=864e5;
var short=function(n){return n>=1e6?(n/1e6).toFixed(n%1e6?1:0)+'M':n>=1e3?(n/1e3).toFixed(n%1e3?1:0)+'k':String(Math.round(n))};
var num=function(v){var n=parseFloat(String(v).replace(/[, ]/g,''));return isFinite(n)?n:0};
function rand(n){var s='',c='abcdefghijklmnopqrstuvwxyz0123456789';try{var a=new Uint8Array(n);crypto.getRandomValues(a);for(var i=0;i<n;i++)s+=c[a[i]%36]}catch(e){for(var j=0;j<n;j++)s+=c[Math.floor(Math.random()*36)]}return s}
function cyrb(s){var h1=0xdeadbeef,h2=0x41c6ce57,i,c;for(i=0;i<s.length;i++){c=s.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}h1=Math.imul(h1^h1>>>16,2246822507)^Math.imul(h2^h2>>>13,3266489909);h2=Math.imul(h2^h2>>>16,2246822507)^Math.imul(h1^h1>>>13,3266489909);return(4294967296*(2097151&h2)+(h1>>>0)).toString(16)}
async function hashPin(pin,salt){try{if(window.crypto&&crypto.subtle){var b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salt+':'+pin));return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,'0')}).join('')}}catch(e){}return'x'+cyrb(salt+':'+pin)}
function csv(rows){return rows.map(function(r){return r.map(function(c){c=String(c==null?'':c);return/[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c}).join(',')}).join('\r\n')}
function parseCsv(t){var rows=[],r=[],c='',q=false,i;t=t.replace(/^﻿/,'');for(i=0;i<t.length;i++){var ch=t[i];if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}else if(ch==='"')q=true;else if(ch===','){r.push(c);c=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;r.push(c);c='';if(r.some(function(x){return x!==''}))rows.push(r);r=[]}else c+=ch}r.push(c);if(r.some(function(x){return x!==''}))rows.push(r);return rows}
function dl(name,text,mime){try{var b=new Blob([text],{type:mime||'text/plain'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500);return true}catch(e){toast('Download is not available here.','bad');return false}}
function toast(m,k){var t=$('#troot');t.innerHTML='<div class="toast '+(k||'')+'">'+esc(m)+'</div>';clearTimeout(toast.t);toast.t=setTimeout(function(){t.innerHTML=''},3200)}

/* ================= local storage (IndexedDB) ================= */
var IDB=null;
function idbOpen(){return new Promise(function(res){try{var r=indexedDB.open('pvstock2',1);r.onupgradeneeded=function(){var d=r.result;d.createObjectStore('ops',{keyPath:'id'});d.createObjectStore('meta',{keyPath:'k'})};r.onsuccess=function(){IDB=r.result;res(true)};r.onerror=function(){res(false)};r.onblocked=function(){res(false)}}catch(e){res(false)}})}
function idbAll(st){return new Promise(function(res){if(!IDB)return res([]);var o=[];try{var q=IDB.transaction(st).objectStore(st).openCursor();q.onsuccess=function(){var c=q.result;if(c){o.push(c.value);c.continue()}else res(o)};q.onerror=function(){res(o)}}catch(e){res(o)}})}
function idbPut(st,v){if(!IDB)return;try{IDB.transaction(st,'readwrite').objectStore(st).put(v)}catch(e){}}
function idbDel(st,k){if(!IDB)return;try{IDB.transaction(st,'readwrite').objectStore(st).delete(k)}catch(e){}}
var M={},OPS=[],OPSBY={},S=null,ME=null,SV={setup:false,reach:null},view='sell';
function setM(k,v){M[k]=v;idbPut('meta',{k:k,v:v})}
var dc=function(){return String(M.dev||'dev').slice(0,3).toUpperCase()};
function nextNo(p){M.rc=(M.rc||0)+1;setM('rc',M.rc);return dc()+'-'+(p||'')+pad(M.rc,4)}

/* ================= state = replay of the shared operation list ================= */
function blank(){var b=M.shopSrv||{};return{shop:{name:b.name||'Pro Vision',phone:b.phone||'',footer:b.footer||'Thank you for shopping with us.',low:b.low!=null?b.low:5,staffDisc:!!b.staffDisc},prod:{},sales:{},salesList:[],refunds:[],names:{}}}
function applyOp(o){
 var d=o.d,p,s;if(o.un)S.names[o.uid]=o.un;
 switch(o.t){
  case'product':p=S.prod[d.pid];if(!p)p=S.prod[d.pid]={id:d.pid,sku:'',barcode:'',name:'',cat:'',cost:0,price:0,min:null,qty:0,active:true,created:o.ts};
   ['sku','barcode','name','cat','cost','price','min','active'].forEach(function(k){if(d[k]!==undefined)p[k]=d[k]});break;
  case'stock':p=S.prod[d.pid];if(p)p.qty+=d.delta;break;
  case'sale':s={id:o.id,no:d.no,ts:o.ts,uid:o.uid,uname:o.un,items:d.items,sub:d.sub,disc:d.disc||0,total:d.total,pay:d.pay,recv:d.recv||0,change:d.change||0,note:d.note||'',void:false,refunded:{},wait:o.seq==null};
   S.sales[o.id]=s;S.salesList.push(s);d.items.forEach(function(i){var q=S.prod[i.pid];if(q)q.qty-=i.qty});break;
  case'refund':s=S.sales[d.sid];var r={id:o.id,no:d.no,ts:o.ts,uid:o.uid,uname:o.un,sid:d.sid,sno:s?s.no:'?',items:d.items,total:d.total,pay:d.pay,reason:d.reason||'',restock:d.restock!==false,note:d.note||'',wait:o.seq==null};
   S.refunds.push(r);d.items.forEach(function(i){if(s)s.refunded[i.pid]=(s.refunded[i.pid]||0)+i.qty;if(r.restock){var q=S.prod[i.pid];if(q)q.qty+=i.qty}});break;
  case'void':s=S.sales[d.sid];if(s&&!s.void){s.void=true;s.vby=o.un;s.items.forEach(function(i){var q=S.prod[i.pid];if(q)q.qty+=i.qty})}break;
  case'settings':Object.keys(d.shop||{}).forEach(function(k){S.shop[k]=d.shop[k]});break}
}
function rebuild(){
 S=blank();var conf=[],pend=[];OPS.forEach(function(o){(o.seq==null?pend:conf).push(o)});
 conf.sort(function(a,b){return a.seq-b.seq});pend.sort(function(a,b){return a.ts-b.ts||a.dn-b.dn});
 conf.forEach(applyOp);pend.forEach(applyOp);S.salesList.sort(function(a,b){return b.ts-a.ts});S.refunds.sort(function(a,b){return b.ts-a.ts})}
function emit(t,d){
 M.dn=(M.dn||0)+1;setM('dn',M.dn);
 var o={id:M.dev+'-'+M.dn,dev:M.dev,dn:M.dn,t:t,ts:Date.now(),uid:ME.id,un:ME.name,d:d};
 OPS.push(o);OPSBY[o.id]=o;idbPut('ops',o);applyOp(o);
 if(t==='sale')S.salesList.sort(function(a,b){return b.ts-a.ts});if(t==='refund')S.refunds.sort(function(a,b){return b.ts-a.ts});
 kick();return o}
var P=function(id){return S.prod[id]};
var prods=function(){return Object.keys(S.prod).map(function(k){return S.prod[k]}).filter(function(p){return p.active!==false})};
var isOwner=function(){return ME&&ME.role==='owner'};
var lowOf=function(p){return p.min!=null&&p.min!==''?+p.min:S.shop.low};
var isLow=function(p){return p.qty>0&&p.qty<=lowOf(p)};
var lowCount=function(){return prods().filter(function(p){return p.qty<=lowOf(p)}).length};

/* ================= network + sync ================= */
async function post(a,body){
 var ctl=window.AbortController?new AbortController():null,to=setTimeout(function(){if(ctl)ctl.abort()},20000),r,j;
 try{r=await fetch('api.php?a='+a,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),signal:ctl?ctl.signal:undefined,cache:'no-store'})}
 catch(e){clearTimeout(to);var er=new Error('offline');er.offline=true;throw er}
 clearTimeout(to);
 try{j=await r.json()}catch(e){var e2=new Error(r.status===404?'The server file api.php was not found. Upload api.php into the inventory folder.':'Server error ('+r.status+')');e2.status=r.status;e2.server=true;throw e2}
 if(!r.ok){var e3=new Error(j.error||'Error');e3.status=r.status;e3.j=j;throw e3}
 return j}
var syncing=false,syncMsg='',syncKind='',kt=0,FAILED=[];
function pendCount(){return OPS.filter(function(o){return o.seq==null}).length}
function kick(){clearTimeout(kt);kt=setTimeout(syncNow,500);setSyncUI()}
function setSyncUI(){
 var d=$('#syd'),t=$('#syt');if(!d)return;var n=pendCount(),k,txt;
 if(syncing){k='sy';txt='Syncing…'}
 else if(syncKind==='signin'){k='err';txt='Sign in again to sync'}
 else if(syncKind==='error'){k='err';txt='Sync problem'}
 else if(!navigator.onLine||syncKind==='offline'){k='';txt=n?'Offline · '+n+' waiting':'Offline'}
 else if(n){k='sy';txt=n+' waiting to send'}
 else{k='on';txt='Synced'}
 d.className='dot '+k;t.textContent=txt;var f=$('#sybox');if(f)f.title=syncMsg||txt}
function strip(o){return{id:o.id,dev:o.dev,dn:o.dn,t:o.t,ts:o.ts,uid:o.uid,d:o.d}}
function handle(res){
 var ch=false;
 (res.rejected||[]).forEach(function(r){var o=OPSBY[r.id];if(o){FAILED.push({t:o.t,no:o.d&&o.d.no,reason:r.reason,ts:o.ts,un:o.un});setM('failed',FAILED);OPS=OPS.filter(function(x){return x.id!==o.id});delete OPSBY[o.id];idbDel('ops',o.id);ch=true}});
 (res.ops||[]).forEach(function(r){var o=OPSBY[r.id];if(o){if(o.seq==null){o.seq=r.seq;o.sts=r.sts;o.un=r.un;idbPut('ops',o);ch=true}}else{OPS.push(r);OPSBY[r.id]=r;idbPut('ops',r);ch=true}});
 var top=res.ops&&res.ops.length?res.ops[res.ops.length-1].seq:0;
 setM('cursor',res.more?top:Math.max(M.cursor||0,res.seq||0,top));
 if(res.shop){setM('shopSrv',res.shop)}
 if(res.role&&ME&&ME.role!==res.role){ME.role=res.role;ch=true}
 return ch}
async function syncNow(){
 if(syncing||!M.dev)return;var any=Object.keys(M.tokens||{}).length;if(!any)return;
 syncing=true;setSyncUI();var changed=false;
 try{
  var pend=OPS.filter(function(o){return o.seq==null}).sort(function(a,b){return a.dn-b.dn}),byU={};
  pend.forEach(function(o){(byU[o.uid]=byU[o.uid]||[]).push(o)});
  for(var uid in byU){var tk=M.tokens[uid];if(!tk)continue;var list=byU[uid].slice();
   while(list.length){var batch=list.splice(0,150);var res=await post('sync',{tk:tk,since:M.cursor||0,dev:M.dev,ops:batch.map(strip)});changed=handle(res)||changed}}
  var tkc=(ME&&M.tokens[ME.id])||M.tokens[Object.keys(M.tokens)[0]],res2;
  if(tkc){do{res2=await post('sync',{tk:tkc,since:M.cursor||0,dev:M.dev,ops:[]});changed=handle(res2)||changed}while(res2.more)}
  syncKind='';syncMsg='Last sync '+tstr(Date.now());setM('lastSync',Date.now())
 }catch(e){
  if(e.offline){syncKind='offline';syncMsg='No connection. Changes are saved on this device and will be sent later.'}
  else if(e.status===401){syncKind='signin';syncMsg=e.message;if(ME){delete M.tokens[ME.id];setM('tokens',M.tokens)}}
  else{syncKind='error';syncMsg=e.message}}
 syncing=false;if(changed){rebuild();refreshView()}setSyncUI()}
setInterval(function(){if(ME)syncNow()},20000);
window.addEventListener('online',function(){syncKind='';syncNow()});window.addEventListener('offline',function(){syncKind='offline';setSyncUI()});
document.addEventListener('visibilitychange',function(){if(!document.hidden&&ME)syncNow()});

/* ================= icons / modal ================= */
var IC={sell:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 7H6"/></svg>',
stock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8l9 5 9-5Z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
returns:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
reports:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
more:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
cam:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/></svg>'};
var onClose=null;
function modal(html,cls){var r=$('#mroot');r.innerHTML='<div class="scrim" data-scrim="1"><div class="modal '+(cls||'')+'" role="dialog" aria-modal="true">'+html+'</div></div>';var f=r.querySelector('input:not([type=hidden]),select,textarea');if(f&&matchMedia('(pointer:fine)').matches)f.focus()}
function closeModal(){$('#mroot').innerHTML='';if(onClose){var f=onClose;onClose=null;f()}}
function ask(title,msg,ok,fn,danger){modal('<h3>'+esc(title)+'</h3><p style="margin:0">'+msg+'</p><div class="mact"><button class="btn" data-act="mclose">Cancel</button><button class="btn '+(danger?'danger':'primary')+'" id="askok">'+esc(ok)+'</button></div>');$('#askok').onclick=function(){closeModal();fn()}}

/* ================= screens: setup / login ================= */
var pin='',fails=0,lockUntil=0,selUser=null,picker=false;
function render(){
 if(SV.setup)return setup();
 if(!(M.users&&M.users.length))return noServer();
 if(!ME)return login();
 shell()}
function authBox(inner){return'<div class="auth"><div class="card"><div class="logo"><img src="icon-192.png" alt=""><div><h2>'+esc((M.shopSrv&&M.shopSrv.name)||'Pro Vision')+'</h2><div class="muted sm">Stock &amp; sales</div></div></div>'+inner+'</div></div>'}
function noServer(){$('#app').innerHTML=authBox('<h3>Connect this device</h3><p class="muted" style="margin:0">'+esc(SV.err||'Could not reach the shop server.')+'</p><p class="muted sm" style="margin:0">Connect to the internet once so this device can download the shop data and the list of users. After that it works offline.</p><button class="btn primary big" data-act="retry">Try again</button>')}
function setup(){
 $('#app').innerHTML=authBox('<div><h3>Set up your shop</h3><p class="muted" style="margin:6px 0 0">Create the owner account. The owner sets prices and stock, sees profit and adds staff. Staff can only sell and refund.</p></div><form id="f-setup" style="display:flex;flex-direction:column;gap:12px">'
 +'<label class="field"><span>Shop name</span><input id="s-shop" value="Pro Vision" required></label><label class="field"><span>Your name</span><input id="s-name" placeholder="Owner name" required autocomplete="off"></label>'
 +'<div class="grid2"><label class="field"><span>PIN (4 to 6 digits)</span><input id="s-pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off"></label><label class="field"><span>Repeat PIN</span><input id="s-pin2" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off"></label></div>'
 +'<button class="btn primary big" type="submit">Create owner account</button><div id="s-err" class="hint" style="color:var(--bad)"></div></form>')}
function login(){
 var us=M.users||[];
 if(picker&&us.length>1)selUser=null;
 else if(!selUser||!us.some(function(u){return u.id===selUser})){var last=+M.lastUid||0;selUser=us.some(function(u){return u.id===last})?last:(us.length===1?us[0].id:null)}
 var u=us.find(function(x){return x.id===selUser});
 if(!u){$('#app').innerHTML=authBox('<h3>Who is working?</h3><div class="users">'+us.map(function(x){return'<button data-act="pick" data-id="'+x.id+'">'+esc(x.name)+'<small>'+(x.role==='owner'?'Owner':'Staff')+'</small></button>'}).join('')+'</div>');return}
 var len=u.len||4;
 $('#app').innerHTML=authBox('<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><h3>Hello, '+esc(u.name)+'</h3><div class="muted sm">Enter your PIN</div></div>'+(us.length>1?'<button class="btn sm" data-act="switch">Switch user</button>':'')+'</div><div class="dots" id="dots">'+Array(len+1).join('<i></i>')+'</div><div id="perr" class="hint" style="text-align:center;min-height:20px;color:var(--bad)"></div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'C',0,'⌫'].map(function(k){return'<button data-act="key" data-k="'+k+'" aria-label="'+(k==='C'?'Clear':k==='⌫'?'Delete':k)+'">'+k+'</button>'}).join('')+'</div>');
 pin=''}
function dots(){var d=$('#dots');if(!d)return;Array.prototype.forEach.call(d.children,function(e,i){e.className=i<pin.length?'f':''})}
function pinFail(msg){fails++;pin='';dots();var d=$('#dots');if(d){d.classList.remove('shake');void d.offsetWidth;d.classList.add('shake')}var er=$('#perr');if(er)er.textContent=msg||'Wrong PIN.';if(fails>=5){lockUntil=Date.now()+30000;fails=0;if(er)er.textContent='Too many tries. Wait 30 seconds.'}}
async function enter(u,token){
 ME={id:u.id,name:u.name,role:u.role};setM('lastUid',u.id);pin='';picker=false;view='sell';
 try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}
 if(!(M.cursor>0)&&navigator.onLine&&token){$('#app').innerHTML=authBox('<p style="margin:0"><span class="spin"></span>&nbsp; Loading shop data…</p>');await syncNow()}
 else syncNow();
 render()}
async function tryPin(){
 var u=M.users.find(function(x){return x.id===selUser});if(!u)return;
 if(Date.now()<lockUntil){$('#perr').textContent='Too many tries. Wait '+Math.ceil((lockUntil-Date.now())/1000)+' seconds.';pin='';dots();return}
 var p=pin,online=navigator.onLine;
 if(online){
  try{var r=await post('login',{uid:u.id,pin:p,dev:M.dev});M.tokens[u.id]=r.token;setM('tokens',M.tokens);var salt=rand(8);M.ver[u.id]={salt:salt,hash:await hashPin(p,salt)};setM('ver',M.ver);
   if(r.user){u=r.user;var i=M.users.findIndex(function(x){return x.id===u.id});if(i>-1){M.users[i]=u;setM('users',M.users)}}
   fails=0;return enter(u,r.token)}
  catch(e){if(!e.offline){if(e.status===429){$('#perr').textContent=e.message;pin='';dots();return}return pinFail(e.status===403?'Wrong PIN.':e.message)}}}
 var v=M.ver&&M.ver[u.id];
 if(!v){pin='';dots();$('#perr').textContent='Connect to the internet to sign in the first time on this device.';return}
 if(await hashPin(p,v.salt)===v.hash){fails=0;return enter(u,M.tokens[u.id])}
 pinFail()}

/* ================= shell ================= */
function shell(){
 var tabs=[['sell','Sell','sell'],['stock','Stock','stock'],['returns','Returns','returns'],['reports',isOwner()?'Reports':'My sales','reports'],['more','More','more']],lc=lowCount();
 $('#app').innerHTML='<header class="top"><div class="in bar"><div class="brand"><img src="icon-192.png" alt=""><div><b>'+esc(S.shop.name)+'</b><small>Stock &amp; sales</small></div></div>'
 +'<nav class="nav" aria-label="Main">'+tabs.map(function(t){return'<button data-act="tab" data-v="'+t[0]+'"'+(view===t[0]?' aria-current="page"':'')+'>'+IC[t[2]]+'<span>'+t[1]+'</span>'+(t[0]==='stock'&&lc?'<span class="nb">'+lc+'</span>':'')+'</button>'}).join('')+'</nav>'
 +'<div class="who"><span class="sync" id="sybox"><i class="dot" id="syd"></i><span class="sl" id="syt"></span></span><button class="btn ghost" data-act="lock" aria-label="Lock"><span class="nm">'+esc(ME.name)+'&nbsp;·&nbsp;</span>Lock</button></div></div></header><main class="in main" id="main"></main>';
 var m=$('#main');setSyncUI();
 if(view==='sell')sellView(m);else if(view==='stock')stockView(m);else if(view==='returns')returnsView(m);else if(view==='reports')reportsView(m);else moreView(m)}
function setView(v){view=v;shell();window.scrollTo(0,0)}
function refreshView(){
 if(!ME||$('#mroot').firstChild)return;
 var a=document.activeElement,typing=a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA'||a.tagName==='SELECT');
 var lc=lowCount(),nb=$('.nav [data-v=stock] .nb');
 if(view==='sell'){renderRes();renderCart()}
 else if(!typing){var m=$('#main');if(m){if(view==='stock')stockView(m);else if(view==='returns')returnsView(m);else if(view==='reports')reportsView(m);else if(view==='more')moreView(m)}}
 if(nb)nb.textContent=lc}

/* ================= SELL ================= */
var cart=[],cs={disc:0,pay:'Cash',recv:'',note:''},q='',catSel='';
function sellView(m){
 m.innerHTML=pendNote()+'<div class="sell"><section><div class="search"><input id="q" type="search" placeholder="Scan barcode or search product / SKU" value="'+esc(q)+'" autocomplete="off" aria-label="Search products"><button class="btn" data-act="scan" aria-label="Scan with camera">'+IC.cam+'</button></div><div class="chips" id="cats"></div><div class="results" id="res"></div></section>'
 +'<aside class="cart card" id="cart" aria-label="Current sale"></aside></div><button class="cartbar" data-act="opencart" id="cbar"></button>';
 renderCats();renderRes();renderCart();
 if(matchMedia('(pointer:fine)').matches)$('#q').focus()}
function pendNote(){return M.cursor>0||!prods().length&&!navigator.onLine?'':'<div class="note">Shop data has not downloaded to this device yet. Connect to the internet.</div>'}
function cats(){var s={};prods().forEach(function(p){if(p.cat)s[p.cat]=1});return Object.keys(s).sort()}
function renderCats(){var el=$('#cats');if(!el)return;var c_=cats();el.innerHTML=c_.length?['All'].concat(c_).map(function(c){var on=(c==='All'&&!catSel)||c===catSel;return'<button class="chip" data-act="cat" data-c="'+esc(c==='All'?'':c)+'" aria-pressed="'+on+'">'+esc(c)+'</button>'}).join(''):''}
function soldCount(){var c={};S.salesList.forEach(function(s){if(!s.void)s.items.forEach(function(i){c[i.pid]=(c[i.pid]||0)+i.qty})});return c}
function match(p,t){var h=(p.name+' '+p.sku+' '+(p.barcode||'')+' '+(p.cat||'')).toLowerCase();return t.split(/\s+/).every(function(w){return h.indexOf(w)>-1})}
function renderRes(){
 var el=$('#res');if(!el)return;var t=q.trim().toLowerCase(),list,all=prods();
 if(t)list=all.filter(function(p){return(!catSel||p.cat===catSel)&&match(p,t)});
 else if(catSel)list=all.filter(function(p){return p.cat===catSel});
 else{var sc=soldCount();list=all.slice().sort(function(a,b){return(sc[b.id]||0)-(sc[a.id]||0)||a.name.localeCompare(b.name)}).slice(0,12)}
 if(!all.length){el.innerHTML='<div class="empty" style="grid-column:1/-1">No products yet.'+(isOwner()?' Add them in Stock, or import your website products from More.':' Ask the owner to add products.')+'</div>';return}
 if(!list.length){el.innerHTML='<div class="empty" style="grid-column:1/-1">Nothing matches “'+esc(q)+'”.</div>';return}
 el.innerHTML=list.map(function(p){var b=p.qty<=0?'<span class="badge bad">'+(p.qty<0?'Check count':'Out')+'</span>':isLow(p)?'<span class="badge warn">'+p.qty+' left</span>':'<span class="badge good">'+p.qty+' in stock</span>';
  return'<button class="item'+(p.qty<=0?' out':'')+'" data-act="add" data-id="'+esc(p.id)+'"><b>'+esc(p.name)+'</b><span class="sku">'+esc(p.sku)+(p.barcode?' · '+esc(p.barcode):'')+'</span><span class="pr"><span>'+(p.price?fmt(p.price):'Set price')+'</span>'+b+'</span></button>'}).join('')
 +(!t&&!catSel?'<div class="hint" style="grid-column:1/-1">Showing top sellers. Type or scan to find any of '+all.length+' products.</div>':'')}
function addToCart(p){
 if(p.qty<=0){toast(p.name+' is out of stock.','bad');return}
 var l=cart.find(function(x){return x.pid===p.id});
 if(l){if(l.qty>=p.qty){toast('Only '+p.qty+' in stock.','bad');return}l.qty++}else cart.push({pid:p.id,qty:1,price:p.price});
 renderCart()}
function totals(){var sub=0;cart.forEach(function(l){sub+=l.qty*l.price});var d=Math.min(Math.max(+cs.disc||0,0),sub);return{sub:sub,disc:d,total:sub-d}}
function canDisc(){return isOwner()||S.shop.staffDisc}
function chg(T){var r=cs.recv===''?T.total:+cs.recv||0;return Math.max(0,r-T.total)}
function renderCart(){
 var el=$('#cart');if(!el)return;var T=totals(),n=cart.reduce(function(a,l){return a+l.qty},0);
 var lines=cart.length?cart.map(function(l,i){var p=P(l.pid)||{name:'Removed item'},ed=isOwner()||l.price===0;
  return'<div class="line"><b>'+esc(p.name)+'</b><span class="right"><b>'+fmt(l.qty*l.price)+'</b></span><span class="muted sm">'+(ed?'<input class="pin" inputmode="numeric" data-act-in="price" data-i="'+i+'" value="'+l.price+'" aria-label="Unit price">':fmt(l.price)+' each')+'</span><span class="right"><span class="step"><button data-act="dec" data-i="'+i+'" aria-label="Less">−</button><span>'+l.qty+'</span><button data-act="inc" data-i="'+i+'" aria-label="More">+</button></span> <button class="btn ghost sm" data-act="rm" data-i="'+i+'" aria-label="Remove">✕</button></span></div>'}).join(''):'<div class="empty">Scan or tap a product to start a sale.</div>';
 el.innerHTML='<div style="display:flex;align-items:center;gap:8px"><h2 style="font-size:18px;flex:1">Current sale'+(n?' · '+n+' item'+(n>1?'s':''):'')+'</h2>'+(cart.length?'<button class="btn ghost sm" data-act="clear">Clear</button>':'')+'<button class="btn sm xcart" data-act="closecart">Close</button></div><div class="lines">'+lines+'</div>'
 +(cart.length?'<div class="tots"><div class="t"><span class="muted">Subtotal</span><span id="t-sub">'+money(T.sub)+'</span></div>'
 +(canDisc()?'<div class="t" style="align-items:center"><span class="muted">Discount</span><input id="disc" inputmode="numeric" style="width:130px;text-align:right" value="'+(cs.disc||'')+'" placeholder="0" aria-label="Discount in RWF"></div>':'')
 +'<div class="t grand"><span>Total</span><span id="t-tot">'+money(T.total)+'</span></div></div>'
 +'<div class="pays" role="group" aria-label="Payment method">'+['Cash','MoMo','Card','Bank'].map(function(x){return'<button data-act="pay" data-p="'+x+'" aria-pressed="'+(cs.pay===x)+'">'+x+'</button>'}).join('')+'</div>'
 +(cs.pay==='Cash'?'<div class="t" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><label for="recv" class="muted">Cash received</label><input id="recv" inputmode="numeric" style="width:150px;text-align:right" value="'+esc(cs.recv)+'" placeholder="'+fmt(T.total)+'"></div><div class="t" style="display:flex;justify-content:space-between"><span class="muted">Change due</span><b id="chg">'+money(chg(T))+'</b></div>':'')
 +'<input id="note" placeholder="Customer name or note (optional)" value="'+esc(cs.note)+'" aria-label="Note">'
 +'<button class="btn primary big" data-act="complete" id="done">Complete sale · '+money(T.total)+'</button>':'');
 var b=$('#cbar');if(b){b.hidden=!cart.length;b.innerHTML='<span>'+n+' item'+(n===1?'':'s')+' · View sale</span><span>'+money(T.total)+'</span>'}}
function liveTotals(){var T=totals();var a=$('#t-sub'),b=$('#t-tot'),c=$('#chg'),d=$('#done'),e=$('#cbar');if(a)a.textContent=money(T.sub);if(b)b.textContent=money(T.total);if(c)c.textContent=money(chg(T));if(d)d.textContent='Complete sale · '+money(T.total);if(e&&e.lastChild)e.lastChild.textContent=money(T.total);var r=$('#recv');if(r)r.placeholder=fmt(T.total)}
function completeSale(){
 if(!cart.length)return;var T=totals();
 for(var i=0;i<cart.length;i++){var p=P(cart[i].pid);if(!p||p.qty<cart[i].qty){toast('Not enough stock for '+(p?p.name:'an item')+'.','bad');return}if(cart[i].price<=0){toast('Set a price for '+p.name+' first.','bad');return}}
 if(cs.pay==='Cash'&&cs.recv!==''&&+cs.recv<T.total){toast('Cash received is less than the total.','bad');return}
 var items=cart.map(function(l){var p=P(l.pid);return{pid:p.id,name:p.name,sku:p.sku,qty:l.qty,price:l.price,cost:p.cost||0}});
 var o=emit('sale',{no:nextNo(''),items:items,sub:T.sub,disc:T.disc,total:T.total,pay:cs.pay,recv:cs.pay==='Cash'?(cs.recv===''?T.total:+cs.recv):0,change:cs.pay==='Cash'?chg(T):0,note:cs.note.trim()});
 cart=[];cs={disc:0,pay:cs.pay,recv:'',note:''};showReceipt(S.sales[o.id],true)}
function receiptHtml(s){
 var L=function(a,b,bold){return'<div class="l"'+(bold?' style="font-weight:700"':'')+'><span>'+a+'</span><span>'+b+'</span></div>'},sh=S.shop;
 return'<div class="rcpt"><h4>'+esc(sh.name)+'</h4><div class="c">'+esc(sh.phone||'')+'</div><hr>'+L('Receipt',esc(s.no))+L('Date',dstr(s.ts)+' '+tstr(s.ts))+L('Cashier',esc(s.uname))+(s.note?L('Note',esc(s.note)):'')+'<hr>'
 +s.items.map(function(i){return'<div>'+esc(i.name)+'</div>'+L(i.qty+' x '+fmt(i.price),fmt(i.qty*i.price))}).join('')+'<hr>'
 +L('Subtotal',fmt(s.sub))+(s.disc?L('Discount','-'+fmt(s.disc)):'')+L('TOTAL',money(s.total),1)+L('Paid by',esc(s.pay))+(s.pay==='Cash'&&s.recv?L('Received',fmt(s.recv))+L('Change',fmt(s.change)):'')
 +(s.void?'<hr><div class="c"><b>*** VOIDED ***</b></div>':'')+'<hr><div class="c">'+esc(sh.footer||'')+'</div></div>'}
function refundHtml(r){
 var L=function(a,b,bold){return'<div class="l"'+(bold?' style="font-weight:700"':'')+'><span>'+a+'</span><span>'+b+'</span></div>'},sh=S.shop;
 return'<div class="rcpt"><h4>'+esc(sh.name)+'</h4><div class="c">REFUND</div><hr>'+L('Refund no',esc(r.no))+L('Original sale',esc(r.sno))+L('Date',dstr(r.ts)+' '+tstr(r.ts))+L('Handled by',esc(r.uname))+(r.reason?L('Reason',esc(r.reason)):'')+'<hr>'
 +r.items.map(function(i){return'<div>'+esc(i.name||'Item')+'</div>'+L(i.qty+' x '+fmt(i.price),fmt(i.qty*i.price))}).join('')+'<hr>'+L('REFUND TOTAL',money(r.total),1)+L('Paid back by',esc(r.pay))+'<hr><div class="c">'+esc(sh.footer||'')+'</div></div>'}
function showReceipt(s,isNew){
 modal('<h3>'+(isNew?'Sale complete':'Receipt '+esc(s.no))+'</h3>'+receiptHtml(s)+'<div class="mact"><button class="btn" data-act="print" data-id="'+esc(s.id)+'" data-k="s">Print receipt</button><button class="btn primary" data-act="mclose">'+(isNew?'New sale':'Close')+'</button></div>');
 onClose=function(){if(view==='sell'){renderCart();renderRes();var q_=$('#q');if(q_&&matchMedia('(pointer:fine)').matches)q_.focus()}else shell()};
 var c=$('#cart');if(c)c.classList.remove('open')}
function showRefund(r){modal('<h3>Refund '+esc(r.no)+'</h3>'+refundHtml(r)+'<div class="mact"><button class="btn" data-act="print" data-id="'+esc(r.id)+'" data-k="r">Print</button><button class="btn primary" data-act="mclose">Close</button></div>');onClose=function(){shell()}}
function doPrint(id,k){var x=k==='r'?S.refunds.find(function(r){return r.id===id}):S.sales[id];if(!x)return;$('#print-root').innerHTML=k==='r'?refundHtml(x):receiptHtml(x);try{window.print()}catch(e){toast('Printing is not available here.','bad')}}
function scanKey(v){var t=v.trim().toLowerCase();if(!t)return null;return prods().find(function(p){return(p.barcode&&p.barcode.toLowerCase()===t)||p.sku.toLowerCase()===t})||null}
async function scanCamera(cb){
 if(!('BarcodeDetector' in window)||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){modal('<h3>Camera scanning not available</h3><p style="margin:0">This browser cannot read barcodes with the camera. Use a USB or Bluetooth barcode scanner (it types the code for you), or type the SKU. Chrome on Android supports camera scanning.</p><div class="mact"><button class="btn primary" data-act="mclose">OK</button></div>');return}
 modal('<h3>Scan a barcode</h3><video id="cam" playsinline muted></video><div class="hint" id="camst">Point the camera at the barcode.</div><div class="mact"><button class="btn" data-act="mclose">Cancel</button></div>');
 var stream=null,live=true,det=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','qr_code']});
 onClose=function(){live=false;if(stream)stream.getTracks().forEach(function(t){t.stop()})};
 try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});var v=$('#cam');if(!v){onClose();return}v.srcObject=stream;await v.play();
  (async function loop(){while(live){try{var r=await det.detect(v);if(r&&r.length){var val=r[0].rawValue;live=false;closeModal();cb(val);return}}catch(e){}await new Promise(function(z){setTimeout(z,250)})}})()}
 catch(e){var s=$('#camst');if(s)s.textContent='Could not open the camera. Allow camera access in the browser settings, or use a scanner.'}}

/* ================= RETURNS (refunds of earlier sales) ================= */
var rq='',rf=null;
function remaining(s){return s.items.reduce(function(a,i){return a+i.qty-(s.refunded[i.pid]||0)},0)}
function returnsView(m){
 m.innerHTML='<div class="h-row"><h2>Returns</h2></div><div class="note">Customer brought something back? Find the original sale below, choose what is returned and refund it. Items can only be returned if they were sold first.</div>'
 +'<div class="search"><input id="rq" type="search" placeholder="Receipt number, product, customer or cashier" value="'+esc(rq)+'" autocomplete="off" aria-label="Find a sale"></div><div id="rlist"></div>';
 renderReturns();if(matchMedia('(pointer:fine)').matches)$('#rq').focus()}
function renderReturns(){
 var el=$('#rlist');if(!el)return;var t=rq.trim().toLowerCase(),lim=Date.now()-60*DAY;
 var list=S.salesList.filter(function(s){if(s.void||remaining(s)<=0)return false;if(!t&&s.ts<lim)return false;
  if(!t)return true;var h=(s.no+' '+s.uname+' '+s.note+' '+s.items.map(function(i){return i.name}).join(' ')).toLowerCase();return t.split(/\s+/).every(function(w){return h.indexOf(w)>-1})}).slice(0,40);
 if(!list.length){el.innerHTML='<div class="empty card">'+(t?'No refundable sale matches that.':'No sales in the last 60 days that can still be refunded.')+'</div>';return}
 el.innerHTML='<div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Receipt</th><th>Date</th><th>Cashier</th><th>Items</th><th class="n">Total</th><th></th></tr></thead><tbody>'+list.map(function(s){
  return'<tr><td><b>'+esc(s.no)+'</b>'+(s.wait?' <span class="badge mut">not synced</span>':'')+'</td><td>'+dstr(s.ts)+' '+tstr(s.ts)+'</td><td>'+esc(s.uname)+'</td><td class="muted sm">'+esc(s.items.map(function(i){return i.qty+'× '+i.name}).join(', '))+'</td><td class="n"><b>'+fmt(s.total)+'</b></td><td class="act"><button class="btn sm primary" data-act="refund" data-id="'+esc(s.id)+'">Refund</button></td></tr>'}).join('')+'</tbody></table></div></div>'}
function refundTotal(s,qs){var g=0;s.items.forEach(function(i,ix){g+=(qs[ix]||0)*i.price});return s.sub?Math.round(g-s.disc*g/s.sub):g}
function refundForm(s){
 rf={s:s,qs:s.items.map(function(){return 0})};
 modal('<h3>Refund · '+esc(s.no)+'</h3><div class="muted sm">Sold '+dstr(s.ts)+' '+tstr(s.ts)+' by '+esc(s.uname)+(s.disc?' · discount '+fmt(s.disc)+' shared across items':'')+'</div><form id="f-refund" style="display:flex;flex-direction:column;gap:12px"><div>'+s.items.map(function(i,ix){var done=s.refunded[i.pid]||0,left=i.qty-done;
  return'<div class="rrow"><div><b>'+esc(i.name)+'</b><div class="muted sm">Sold '+i.qty+' at '+fmt(i.price)+(done?' · '+done+' already returned':'')+'</div></div>'+(left>0?'<input class="qin" type="number" min="0" max="'+left+'" value="0" inputmode="numeric" data-rq="'+ix+'" aria-label="Quantity to refund for '+esc(i.name)+'">':'<span class="badge mut">all returned</span>')+'</div>'}).join('')+'</div>'
 +'<div class="grid2"><label class="field"><span>Pay back by</span><select id="rf-pay">'+['Cash','MoMo','Card','Bank'].map(function(x){return'<option'+(x===s.pay?' selected':'')+'>'+x+'</option>'}).join('')+'</select></label><label class="field"><span>Reason</span><select id="rf-why"><option>Customer changed mind</option><option>Defective</option><option>Wrong item</option><option>Other</option></select></label></div>'
 +'<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="rf-re" checked><span>Item is in good condition: put it back in stock</span></label>'
 +'<div class="t" style="display:flex;justify-content:space-between;font-size:20px;font-weight:800"><span>Refund total</span><span id="rf-tot">0 RWF</span></div><div id="rf-err" class="hint" style="color:var(--bad)"></div>'
 +'<div class="mact"><button type="button" class="btn" data-act="mclose">Cancel</button><button class="btn primary" type="submit">Refund customer</button></div></form>')}
function saveRefund(){
 var s=rf.s,items=[];s.items.forEach(function(i,ix){var n=rf.qs[ix]||0;if(n>0)items.push({pid:i.pid,name:i.name,qty:n,price:i.price,cost:i.cost||0})});
 if(!items.length){$('#rf-err').textContent='Choose at least one item that was returned.';return}
 var o=emit('refund',{no:nextNo('R'),sid:s.id,items:items,total:refundTotal(s,rf.qs),pay:$('#rf-pay').value,reason:$('#rf-why').value,restock:$('#rf-re').checked,note:''});
 var r=S.refunds.find(function(x){return x.id===o.id});closeModal();showRefund(r);toast('Refund recorded','good')}

/* ================= STOCK ================= */
var stk={q:'',cat:'',f:'all'};
function stockView(m){
 var all=prods(),val=all.reduce(function(a,p){return a+p.qty*(p.cost||0)},0),rv=all.reduce(function(a,p){return a+p.qty*p.price},0),out=all.filter(function(p){return p.qty<=0}).length,lc=all.filter(isLow).length;
 m.innerHTML='<div class="h-row"><h2>Stock</h2><span class="sp"></span>'+(isOwner()?'<button class="btn primary" data-act="padd">+ Add product</button>':'')+'</div>'
 +(isOwner()?'':'<div class="note">Stock and prices can only be changed by the owner. You can see what is available here.</div>')
 +'<div class="kpis"><div class="kpi"><small>Products</small><b>'+all.length+'</b></div><div class="kpi"><small>Low stock</small><b style="color:'+(lc?'var(--warn)':'inherit')+'">'+lc+'</b></div><div class="kpi"><small>Out of stock</small><b style="color:'+(out?'var(--bad)':'inherit')+'">'+out+'</b></div>'+(isOwner()?'<div class="kpi"><small>Stock value (cost)</small><b>'+money(val)+'</b></div><div class="kpi"><small>Stock value (retail)</small><b>'+money(rv)+'</b></div>':'')+'</div>'
 +'<div class="row" style="margin-bottom:12px"><label class="field" style="flex:2 1 220px"><span>Search</span><input id="sq" type="search" placeholder="Name, SKU or barcode" value="'+esc(stk.q)+'"></label><label class="field"><span>Category</span><select id="sc"><option value="">All categories</option>'+cats().map(function(c){return'<option'+(stk.cat===c?' selected':'')+'>'+esc(c)+'</option>'}).join('')+'</select></label></div>'
 +'<div class="chips" style="margin-bottom:12px">'+[['all','All'],['low','Low stock'],['out','Out of stock']].map(function(f){return'<button class="chip" data-act="sf" data-f="'+f[0]+'" aria-pressed="'+(stk.f===f[0])+'">'+f[1]+'</button>'}).join('')+'</div><div id="slist"></div>';
 renderStock()}
function renderStock(){
 var el=$('#slist');if(!el)return;var t=stk.q.trim().toLowerCase(),o=isOwner();
 var list=prods().filter(function(p){return(!stk.cat||p.cat===stk.cat)&&(!t||match(p,t))&&(stk.f==='all'||(stk.f==='out'&&p.qty<=0)||(stk.f==='low'&&p.qty<=lowOf(p)))}).sort(function(a,b){return a.name.localeCompare(b.name)});
 if(!list.length){el.innerHTML='<div class="empty card">'+(prods().length?'No products match.':'No products yet. '+(o?'Tap “Add product”, or import your website list from More.':'Ask the owner to add products.'))+'</div>';return}
 el.innerHTML='<div class="scroll"><table class="tbl stock"><thead><tr><th>Product</th><th>Category</th><th class="n">In stock</th><th class="n">Price</th>'+(o?'<th class="n">Cost</th><th></th>':'')+'</tr></thead><tbody>'+list.map(function(p){
  var b=p.qty<0?'<span class="badge bad">'+p.qty+' · recount</span>':p.qty===0?'<span class="badge bad">Out</span>':isLow(p)?'<span class="badge warn">'+p.qty+' · low</span>':'<span class="badge good">'+p.qty+'</span>';
  return'<tr><td><b>'+esc(p.name)+'</b><div class="muted sm">'+esc(p.sku)+(p.barcode?' · '+esc(p.barcode):'')+'</div></td><td data-l="Category">'+esc(p.cat||'-')+'</td><td class="n" data-l="In stock">'+b+'</td><td class="n" data-l="Price">'+(p.price?fmt(p.price):'<span class="badge mut">not set</span>')+'</td>'
  +(o?'<td class="n" data-l="Cost">'+(p.cost?fmt(p.cost):'-')+'</td><td class="act"><button class="btn sm primary" data-act="rcv" data-id="'+esc(p.id)+'">+ Stock</button><button class="btn sm" data-act="padj" data-id="'+esc(p.id)+'">Count</button><button class="btn sm" data-act="pedit" data-id="'+esc(p.id)+'">Edit</button><button class="btn sm" data-act="phist" data-id="'+esc(p.id)+'">History</button></td>':'')+'</tr>'}).join('')+'</tbody></table></div>'}
function productForm(p){
 var n=!p;p=p||{name:'',sku:'',barcode:'',cat:'',cost:'',price:'',qty:0,min:''};
 modal('<h3>'+(n?'Add product':'Edit product')+'</h3><form id="f-prod" data-id="'+(n?'':esc(p.id))+'" style="display:flex;flex-direction:column;gap:12px">'
 +'<label class="field"><span>Name</span><input id="p-name" required value="'+esc(p.name)+'"></label>'
 +'<div class="grid2"><label class="field"><span>SKU (blank = auto)</span><input id="p-sku" value="'+esc(p.sku)+'"></label><label class="field"><span>Barcode</span><span style="display:flex;gap:6px"><input id="p-bc" value="'+esc(p.barcode||'')+'" inputmode="numeric"><button type="button" class="btn" data-act="scanbc" aria-label="Scan barcode">'+IC.cam+'</button></span></label></div>'
 +'<label class="field"><span>Category</span><input id="p-cat" list="catl" value="'+esc(p.cat||'')+'" placeholder="e.g. Cameras"><datalist id="catl">'+cats().map(function(c){return'<option value="'+esc(c)+'">'}).join('')+'</datalist></label>'
 +'<div class="grid2"><label class="field"><span>Cost price (RWF)</span><input id="p-cost" inputmode="numeric" value="'+esc(p.cost)+'"></label><label class="field"><span>Selling price (RWF)</span><input id="p-price" inputmode="numeric" value="'+esc(p.price)+'"></label></div>'
 +'<div class="grid2">'+(n?'<label class="field"><span>Quantity in stock now</span><input id="p-qty" inputmode="numeric" value="0"></label>':'<div class="field"><span>In stock</span><div style="min-height:44px;display:flex;align-items:center"><b>'+p.qty+'</b>&nbsp;<span class="muted sm">(use Count or + Stock)</span></div></div>')+'<label class="field"><span>Low-stock alert at (blank = '+S.shop.low+')</span><input id="p-min" inputmode="numeric" value="'+esc(p.min==null?'':p.min)+'"></label></div>'
 +'<div id="p-err" class="hint" style="color:var(--bad)"></div><div class="mact">'+(!n?'<button type="button" class="btn danger" data-act="pdel" data-id="'+esc(p.id)+'" style="margin-right:auto">Delete</button>':'')+'<button type="button" class="btn" data-act="mclose">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>')}
function saveProduct(f){
 var id=f.dataset.id||'',name=$('#p-name').value.trim(),sku=$('#p-sku').value.trim(),bc=$('#p-bc').value.trim(),err=$('#p-err');
 if(!name){err.textContent='Enter a product name.';return}
 var cost=num($('#p-cost').value),price=num($('#p-price').value);if(cost<0||price<0){err.textContent='Prices cannot be negative.';return}
 var p=id?P(id):null,pid=p?p.id:'p'+rand(9);if(!sku)sku='PV'+rand(5).toUpperCase();
 if(prods().some(function(x){return x.id!==pid&&x.sku.toLowerCase()===sku.toLowerCase()})){err.textContent='That SKU is already used.';return}
 if(bc&&prods().some(function(x){return x.id!==pid&&x.barcode&&x.barcode===bc})){err.textContent='That barcode belongs to another product.';return}
 var mn=$('#p-min').value.trim(),min=mn===''?null:Math.max(0,Math.round(num(mn))),cat=$('#p-cat').value.trim();
 var d={pid:pid,name:name,sku:sku,barcode:bc,cat:cat,cost:cost,price:price,min:min};
 if(p){var chg_={pid:pid},any=false;['name','sku','barcode','cat','cost','price','min'].forEach(function(k){if(d[k]!==p[k]&&!(d[k]===''&&!p[k])){chg_[k]=d[k];any=true}});if(any)emit('product',chg_)}
 else{emit('product',d);var q0=Math.max(0,Math.round(num($('#p-qty').value)));if(q0)emit('stock',{pid:pid,delta:q0,why:'initial',note:''})}
 closeModal();shell();toast('Saved '+name,'good')}
function receiveForm(p){
 modal('<h3>Receive stock</h3><div class="muted">'+esc(p.name)+' · now '+p.qty+' in stock</div><form id="f-rcv" data-id="'+esc(p.id)+'" style="display:flex;flex-direction:column;gap:12px"><label class="field"><span>Quantity received</span><input id="r-qty" inputmode="numeric" required placeholder="0"></label>'
 +'<label class="field"><span>New cost price per unit (optional)</span><input id="r-cost" inputmode="numeric" placeholder="'+(p.cost||'')+'"></label><label class="field"><span>Supplier or invoice note (optional)</span><input id="r-note"></label><div id="r-err" class="hint" style="color:var(--bad)"></div><div class="mact"><button type="button" class="btn" data-act="mclose">Cancel</button><button class="btn primary" type="submit">Add to stock</button></div></form>')}
function adjustForm(p){
 modal('<h3>Count / correct stock</h3><div class="muted">'+esc(p.name)+' · system says '+p.qty+'</div><form id="f-adj" data-id="'+esc(p.id)+'" style="display:flex;flex-direction:column;gap:12px"><label class="field"><span>Actual quantity on the shelf</span><input id="a-qty" inputmode="numeric" required value="'+p.qty+'"></label>'
 +'<label class="field"><span>Reason</span><select id="a-why"><option>Stock count</option><option>Damaged</option><option>Lost or stolen</option><option>Returned to supplier</option><option>Other</option></select></label><div class="mact"><button type="button" class="btn" data-act="mclose">Cancel</button><button class="btn primary" type="submit">Save count</button></div></form>')}
function historyModal(p){
 var rows=[];OPS.slice().sort(function(a,b){return(b.seq||1e12)-(a.seq||1e12)||b.ts-a.ts}).forEach(function(o){var d=o.d;
  if(o.t==='stock'&&d.pid===p.id)rows.push({ts:o.ts,w:{'in':'Received',adjust:'Count',initial:'Opening stock'}[d.why]||'Stock',d:d.delta,by:o.un,note:d.note});
  else if(o.t==='sale'){d.items.forEach(function(i){if(i.pid===p.id)rows.push({ts:o.ts,w:'Sale '+d.no,d:-i.qty,by:o.un})})}
  else if(o.t==='refund'&&d.restock!==false){d.items.forEach(function(i){if(i.pid===p.id)rows.push({ts:o.ts,w:'Refund '+d.no,d:i.qty,by:o.un,note:d.reason})})}
  else if(o.t==='void'){var s=S.sales[d.sid];if(s)s.items.forEach(function(i){if(i.pid===p.id)rows.push({ts:o.ts,w:'Sale '+s.no+' voided',d:i.qty,by:o.un})})}});
 rows=rows.slice(0,80);
 modal('<h3>'+esc(p.name)+'</h3><div class="muted">Stock now: <b>'+p.qty+'</b></div><div class="scroll"><table class="tbl"><thead><tr><th>When</th><th>What</th><th class="n">Change</th><th>By</th></tr></thead><tbody>'+(rows.length?rows.map(function(m){return'<tr><td>'+dstr(m.ts)+' '+tstr(m.ts)+'</td><td>'+esc(m.w)+(m.note?'<div class="muted sm">'+esc(m.note)+'</div>':'')+'</td><td class="n"><b class="'+(m.d<0?'neg':'')+'" style="'+(m.d>0?'color:var(--good)':'')+'">'+(m.d>0?'+':'')+m.d+'</b></td><td>'+esc(m.by||'')+'</td></tr>'}).join(''):'<tr><td colspan="4" class="muted">No movements yet.</td></tr>')+'</tbody></table></div><div class="mact"><button class="btn primary" data-act="mclose">Close</button></div>','wide')}

/* ================= REPORTS ================= */
var rep={r:'7d',from:'',to:''};
function repRange(){
 var now=Date.now(),t=sod(now),r=rep.r,a,b;
 if(r==='today'){a=t;b=t+DAY}else if(r==='yday'){a=t-DAY;b=t}else if(r==='7d'){a=t-6*DAY;b=t+DAY}else if(r==='30d'){a=t-29*DAY;b=t+DAY}
 else if(r==='month'){var d=new Date(now);a=new Date(d.getFullYear(),d.getMonth(),1).getTime();b=new Date(d.getFullYear(),d.getMonth()+1,1).getTime()}
 else{a=rep.from?sod(new Date(rep.from+'T00:00').getTime()):t-6*DAY;b=(rep.to?sod(new Date(rep.to+'T00:00').getTime()):t)+DAY}
 return[a,b]}
function niceMax(v){var p=Math.pow(10,Math.floor(Math.log10(v||1))),f=v/p;return(f<=1?1:f<=2?2:f<=5?5:10)*p}
function barChart(data){
 var W=640,H=190,pl=46,pr=8,pt=10,pb=26,mx=niceMax(Math.max.apply(null,data.map(function(d){return d.v}).concat([1]))),bw=(W-pl-pr)/data.length,ch=H-pt-pb,s='',k=Math.ceil(data.length/10);
 [0,.5,1].forEach(function(f){var y=pt+ch-ch*f;s+='<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y+'" y2="'+y+'" stroke="currentColor" opacity=".14"/><text x="'+(pl-6)+'" y="'+(y+4)+'" text-anchor="end">'+short(mx*f)+'</text>'});
 data.forEach(function(d,i){var v=Math.max(0,d.v),h=ch*v/mx,x=pl+i*bw+bw*.16;s+='<rect x="'+x.toFixed(1)+'" y="'+(pt+ch-h).toFixed(1)+'" width="'+(bw*.68).toFixed(1)+'" height="'+Math.max(h,v?1.5:0).toFixed(1)+'" rx="3" fill="var(--chart)"><title>'+esc(d.l)+': '+money(d.v)+'</title></rect>';if(i%k===0)s+='<text x="'+(x+bw*.34).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle">'+esc(d.l)+'</text>'});
 return'<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Revenue chart" style="color:var(--mut)">'+s+'</svg>'}
function saleProfit(s){var g=0,pr=0;s.items.forEach(function(i){g+=i.qty*i.price});s.items.forEach(function(i){var sh=g?(i.qty*i.price)/g:0;pr+=i.qty*i.price-s.disc*sh-i.qty*(i.cost||0)});return pr}
function refundProfit(r){var c=r.restock?r.items.reduce(function(a,i){return a+i.qty*(i.cost||0)},0):0;return-(r.total-c)}
function tally(sales,refs){
 var t={sales:sales.length,rev:0,refAmt:0,refN:refs.length,pr:0,items:0};
 sales.forEach(function(s){t.rev+=s.total;t.pr+=saleProfit(s);s.items.forEach(function(i){t.items+=i.qty})});
 refs.forEach(function(r){t.refAmt+=r.total;t.pr+=refundProfit(r);r.items.forEach(function(i){t.items-=i.qty})});
 t.net=t.rev-t.refAmt;return t}
function txRows(sales,refs,canVoid){
 var all=sales.map(function(s){return{k:'s',ts:s.ts,o:s}}).concat(refs.map(function(r){return{k:'r',ts:r.ts,o:r}})).sort(function(a,b){return b.ts-a.ts}).slice(0,150);
 if(!all.length)return'<div class="muted">No transactions in this period.</div>';
 return'<div class="scroll"><table class="tbl"><thead><tr><th>Number</th><th>Time</th><th>Type</th><th>Items</th><th>Paid</th><th class="n">Amount</th><th></th></tr></thead><tbody>'+all.map(function(x){var o=x.o;
  if(x.k==='s')return'<tr class="'+(o.void?'vd':'')+'"><td>'+esc(o.no)+(o.void?' <span class="badge bad">voided</span>':'')+(o.wait?' <span class="badge mut">not synced</span>':'')+'</td><td>'+dstr(o.ts)+' '+tstr(o.ts)+'</td><td><span class="badge sale">Sale</span></td><td>'+o.items.reduce(function(a,i){return a+i.qty},0)+'</td><td>'+o.pay+'</td><td class="n"><b>'+fmt(o.total)+'</b></td><td class="act"><button class="btn sm" data-act="vsale" data-id="'+esc(o.id)+'">View</button>'+(canVoid&&!o.void&&!Object.keys(o.refunded).length?'<button class="btn sm danger" data-act="void" data-id="'+esc(o.id)+'">Void</button>':'')+'</td></tr>';
  return'<tr><td>'+esc(o.no)+(o.wait?' <span class="badge mut">not synced</span>':'')+'</td><td>'+dstr(o.ts)+' '+tstr(o.ts)+'</td><td><span class="badge ref">Refund</span></td><td>'+o.items.reduce(function(a,i){return a+i.qty},0)+'</td><td>'+o.pay+'</td><td class="n"><b class="neg">-'+fmt(o.total)+'</b></td><td class="act"><button class="btn sm" data-act="vref" data-id="'+esc(o.id)+'">View</button></td></tr>'}).join('')+'</tbody></table></div>'}
function reportsView(m){
 if(!isOwner()){mySales(m);return}
 var rg=repRange(),a=rg[0],b=rg[1];
 var sales=S.salesList.filter(function(s){return s.ts>=a&&s.ts<b&&!s.void}),voided=S.salesList.filter(function(s){return s.ts>=a&&s.ts<b&&s.void}),refs=S.refunds.filter(function(r){return r.ts>=a&&r.ts<b});
 var T=tally(sales,refs),days=Math.round((b-a)/DAY),data=[],pays={},prod={};
 if(days<=1){for(var h=0;h<24;h++)data.push({l:pad(h),v:0});sales.forEach(function(s){data[new Date(s.ts).getHours()].v+=s.total});refs.forEach(function(r){data[new Date(r.ts).getHours()].v-=r.total})}
 else{for(var d=0;d<days;d++){var t=a+d*DAY;data.push({l:pad(new Date(t).getDate())+'/'+pad(new Date(t).getMonth()+1),v:0})}sales.forEach(function(s){var i=Math.floor((sod(s.ts)-a)/DAY);if(data[i])data[i].v+=s.total});refs.forEach(function(r){var i=Math.floor((sod(r.ts)-a)/DAY);if(data[i])data[i].v-=r.total})}
 sales.forEach(function(s){pays[s.pay]=(pays[s.pay]||0)+s.total;var g=0;s.items.forEach(function(i){g+=i.qty*i.price});s.items.forEach(function(i){var sh=g?(i.qty*i.price)/g:0,line=i.qty*i.price-s.disc*sh,o=prod[i.pid]||(prod[i.pid]={n:i.name,q:0,r:0,p:0});o.q+=i.qty;o.r+=line;o.p+=line-i.qty*(i.cost||0)})});
 refs.forEach(function(r){pays[r.pay]=(pays[r.pay]||0)-r.total;var g=0;r.items.forEach(function(i){g+=i.qty*i.price});r.items.forEach(function(i){var o=prod[i.pid]||(prod[i.pid]={n:i.name,q:0,r:0,p:0}),sh=g?(i.qty*i.price)/g:0;o.q-=i.qty;o.r-=r.total*sh})});
 var top=Object.keys(prod).map(function(k){return prod[k]}).sort(function(x,y){return y.r-x.r}).slice(0,8);
 var ids={};sales.concat(voided).forEach(function(s){ids[s.uid]=1});refs.forEach(function(r){ids[r.uid]=1});(M.users||[]).forEach(function(u){ids[u.id]=1});
 var people=Object.keys(ids).map(function(id){id=+id;var ss=sales.filter(function(s){return s.uid===id}),rr=refs.filter(function(r){return r.uid===id}),vv=voided.filter(function(s){return s.uid===id}),u=(M.users||[]).find(function(x){return x.id===id});
  return{id:id,name:(u&&u.name)||S.names[id]||('User '+id),role:u?u.role:'',gone:!u,ss:ss.concat(vv),live:ss,rr:rr,T:tally(ss,rr)}}).sort(function(x,y){return y.T.net-x.T.net});
 var R=[['today','Today'],['yday','Yesterday'],['7d','7 days'],['30d','30 days'],['month','This month'],['custom','Custom']];
 m.innerHTML=pendNote()+'<div class="h-row"><h2>Reports</h2><span class="sp"></span><button class="btn" data-act="csvsales">Export sales CSV</button></div><div class="chips" style="margin-bottom:12px">'+R.map(function(r){return'<button class="chip" data-act="rr" data-r="'+r[0]+'" aria-pressed="'+(rep.r===r[0])+'">'+r[1]+'</button>'}).join('')+'</div>'
 +(rep.r==='custom'?'<div class="row" style="margin-bottom:12px"><label class="field"><span>From</span><input type="date" id="rf" value="'+esc(rep.from)+'"></label><label class="field"><span>To</span><input type="date" id="rt" value="'+esc(rep.to)+'"></label></div>':'')
 +'<div class="kpis"><div class="kpi"><small>Net revenue</small><b>'+money(T.net)+'</b></div><div class="kpi"><small>Profit</small><b style="color:var(--good)">'+money(T.pr)+'</b></div><div class="kpi"><small>Sales</small><b>'+T.sales+'</b></div><div class="kpi"><small>Refunds</small><b class="'+(T.refAmt?'neg':'')+'">'+money(T.refAmt)+'</b></div><div class="kpi"><small>Items sold (net)</small><b>'+T.items+'</b></div></div>'
 +'<div class="card sec"><h3>Net revenue '+(days<=1?'by hour':'by day')+'</h3>'+barChart(data)+'</div>'
 +'<div class="sec"><h3>Each person</h3>'
 +people.map(function(p,ix){return'<details class="person"'+(people.length<=3||ix===0?' open':'')+'><summary><span>'+esc(p.name)+(p.role?' <span class="badge '+(p.role==='owner'?'good':'mut')+'">'+(p.role==='owner'?'Owner':'Staff')+'</span>':'')+(p.gone?' <span class="badge mut">removed</span>':'')+'</span><span class="pm"><span>Sales <b>'+p.T.sales+'</b></span><span>Revenue <b>'+fmt(p.T.rev)+'</b></span><span>Refunds <b class="'+(p.T.refAmt?'neg':'')+'">'+fmt(p.T.refAmt)+'</b></span><span>Net <b>'+fmt(p.T.net)+'</b></span><span>Profit <b>'+fmt(p.T.pr)+'</b></span></span></summary><div class="pb">'+txRows(p.ss,p.rr,true)+'</div></details>'}).join('')+'</div>'
 +'<div class="cols"><div class="card sec"><h3>Top products (net of returns)</h3>'+(top.length?'<div class="scroll"><table class="tbl"><thead><tr><th>Product</th><th class="n">Qty</th><th class="n">Revenue</th><th class="n">Profit</th></tr></thead><tbody>'+top.map(function(x){return'<tr><td>'+esc(x.n)+'</td><td class="n">'+x.q+'</td><td class="n">'+fmt(x.r)+'</td><td class="n">'+fmt(x.p)+'</td></tr>'}).join('')+'</tbody></table></div>':'<div class="muted">No sales in this period.</div>')+'</div>'
 +'<div class="card sec"><h3>Payment methods</h3>'+(Object.keys(pays).length?'<table class="tbl"><tbody>'+Object.keys(pays).map(function(k){return'<tr><td>'+k+'</td><td class="n">'+money(pays[k])+'</td></tr>'}).join('')+'</tbody></table>':'<div class="muted">No sales in this period.</div>')+'</div></div>'}
function mySales(m){
 var t=sod(Date.now()),ss=S.salesList.filter(function(s){return s.uid===ME.id&&s.ts>=t}),rr=S.refunds.filter(function(r){return r.uid===ME.id&&r.ts>=t}),T=tally(ss.filter(function(s){return!s.void}),rr);
 m.innerHTML='<div class="h-row"><h2>My sales today</h2></div><div class="kpis"><div class="kpi"><small>Sales</small><b>'+T.sales+'</b></div><div class="kpi"><small>Refunds</small><b class="'+(T.refAmt?'neg':'')+'">'+money(T.refAmt)+'</b></div><div class="kpi"><small>Net total</small><b>'+money(T.net)+'</b></div></div><div class="card">'+txRows(ss,rr,false)+'</div>'}
function voidSale(s){
 if(Object.keys(s.refunded).length){toast('This sale has refunds. Void is not possible.','bad');return}
 ask('Void receipt '+s.no+'?','This returns all items to stock and removes the sale from reports. It cannot be undone.','Void sale',function(){emit('void',{sid:s.id});shell();toast('Sale voided','good')},true)}

/* ================= MORE ================= */
var UL=null;
function moreView(m){
 var o=isOwner(),n=pendCount();
 m.innerHTML='<div class="h-row"><h2>More</h2></div>'+(o?'<div id="exposed"></div>':'')
 +(FAILED.length?'<div class="alert">'+FAILED.length+' transaction'+(FAILED.length>1?'s were':' was')+' rejected by the server and not saved: '+FAILED.slice(-3).map(function(f){return esc((f.no||f.t)+' ('+f.reason+')')}).join('; ')+'. <button class="btn sm" data-act="clearfail">Dismiss</button></div>':'')
 +'<div class="cols"><div class="card sec"><h3>Account</h3><p style="margin:0 0 12px">Signed in as <b>'+esc(ME.name)+'</b> ('+(o?'Owner':'Staff')+').</p><div class="row"><button class="btn" data-act="lock">Lock screen</button></div></div>'
 +'<div class="card sec"><h3>Sync</h3><p style="margin:0" id="syline">'+esc(syncMsg||(navigator.onLine?'Online.':'Offline.'))+'</p><p class="hint" style="margin:8px 0 12px">'+n+' waiting to send · device '+esc(dc())+(M.lastSync?' · last sync '+dstr(M.lastSync)+' '+tstr(M.lastSync):'')+'</p><button class="btn" data-act="syncnow">Sync now</button></div>'
 +(o?'<div class="card sec"><h3>Users</h3><div id="ulist"><span class="muted">Loading…</span></div><div style="margin-top:12px"><button class="btn primary" data-act="uadd">+ Add user</button></div><p class="hint" style="margin:10px 0 0">Staff can only sell and refund items that were sold. Only owners change prices, stock and settings. Each person signs in once online on each device.</p></div>'
 +'<div class="card sec"><h3>Shop settings</h3><form id="f-shop" style="display:flex;flex-direction:column;gap:12px"><label class="field"><span>Shop name</span><input id="h-name" value="'+esc(S.shop.name)+'" required></label><label class="field"><span>Phone on receipts</span><input id="h-phone" value="'+esc(S.shop.phone||'')+'"></label><label class="field"><span>Receipt footer</span><textarea id="h-foot">'+esc(S.shop.footer||'')+'</textarea></label><label class="field"><span>Default low-stock alert (units)</span><input id="h-low" inputmode="numeric" value="'+S.shop.low+'"></label><label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="h-disc"'+(S.shop.staffDisc?' checked':'')+'><span>Allow staff to give discounts</span></label><button class="btn primary" type="submit">Save settings</button></form></div>'
 +'<div class="card sec"><h3>Import and export</h3><p class="hint" style="margin:0 0 12px">Everything is stored on your website server and copied to each device. Download a full copy now and then.</p><div class="row"><button class="btn primary" data-act="fullexport">Download full backup</button><button class="btn" data-act="csvstock">Export stock CSV</button><button class="btn" data-act="impfile">Import products</button></div><input type="file" id="ifile" accept=".json,.csv,text/csv,application/json" hidden>'
 +'<p class="hint" style="margin:10px 0 0">Import accepts your website\'s <code>data/store.json</code> or a CSV with columns: name, sku, barcode, category, cost, price, qty.</p></div>':'')+'</div>';
 if(o)loadUsers()}
function loadUsers(){
 post('users',{tk:M.tokens[ME.id],act:'list'}).then(function(r){UL=r.users;drawUsers()}).catch(function(e){var el=$('#ulist');if(el)el.innerHTML='<span class="muted">'+(e.offline?'Connect to the internet to manage users.':esc(e.message))+'</span>'});
 fetch('data/users.json',{cache:'no-store'}).then(function(r){return r.ok?r.text():''}).then(function(t){var el=$('#exposed');if(el&&t.indexOf('"hash"')>-1)el.innerHTML='<div class="alert">Security warning: your data folder can be opened from the internet. Ask your hosting support to block access to the inventory/data folder, or move it outside public_html.</div>'}).catch(function(){})}
function drawUsers(){var el=$('#ulist');if(!el||!UL)return;el.innerHTML=UL.map(function(u){return'<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line);flex-wrap:wrap'+(u.active?'':';opacity:.5')+'"><b style="flex:1 1 120px">'+esc(u.name)+(u.active?'':' (removed)')+'</b><span class="badge '+(u.role==='owner'?'good':'mut')+'">'+(u.role==='owner'?'Owner':'Staff')+'</span>'+(u.active?'<button class="btn sm" data-act="upin" data-id="'+u.id+'">Reset PIN</button>'+(u.id!==ME.id?'<button class="btn sm" data-act="urole" data-id="'+u.id+'">Make '+(u.role==='owner'?'staff':'owner')+'</button><button class="btn sm danger" data-act="udel" data-id="'+u.id+'">Remove</button>':''):'')+'</div>'}).join('')}
async function userCall(body,done){
 try{var r=await post('users',Object.assign({tk:M.tokens[ME.id]},body));UL=r.users;M.users=UL.filter(function(u){return u.active}).map(function(u){return{id:u.id,name:u.name,role:u.role,len:u.len}});setM('users',M.users);if(done)done();drawUsers()}
 catch(e){toast(e.offline?'You need internet to manage users.':e.message,'bad')}}
function userForm(u){
 var n=!u;modal('<h3>'+(n?'Add user':'Reset PIN for '+esc(u.name))+'</h3><form id="f-user" data-id="'+(n?'':u.id)+'" style="display:flex;flex-direction:column;gap:12px">'+(n?'<label class="field"><span>Name</span><input id="u-name" required></label><label class="field"><span>Role</span><select id="u-role"><option value="staff">Staff (sell and refund only)</option><option value="owner">Owner (full access)</option></select></label>':'')
 +'<label class="field"><span>PIN (4 to 6 digits)</span><input id="u-pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off"></label><div id="u-err" class="hint" style="color:var(--bad)"></div><div class="mact"><button type="button" class="btn" data-act="mclose">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>')}
function importProducts(text,name){
 var list=[];
 try{
  if(/\.json$/i.test(name)||text.trim()[0]==='{'||text.trim()[0]==='['){var j=JSON.parse(text),arr=Array.isArray(j)?j:(j.products||[]);arr.forEach(function(x){if(x.name||x.n)list.push({name:x.name||x.n,sku:x.sku||(x.id!=null?'W'+x.id:''),barcode:x.barcode||'',cat:x.cat||x.c||x.g||'',cost:+x.cost||0,price:+(x.price!=null?x.price:x.p)||0,qty:Math.round(+x.qty)||0})})}
  else{var rows=parseCsv(text),h=rows.shift().map(function(x){return x.trim().toLowerCase()}),ix=function(k){return h.indexOf(k)};rows.forEach(function(r){var nm=r[ix('name')];if(nm)list.push({name:nm,sku:(r[ix('sku')]||'').trim(),barcode:(r[ix('barcode')]||'').trim(),cat:(r[ix('category')]||'').trim(),cost:num(r[ix('cost')]),price:num(r[ix('price')]),qty:Math.round(num(r[ix('qty')]))})})}
 }catch(e){toast('Could not read that file.','bad');return}
 var added=0,skipped=0,have=prods();
 list.forEach(function(x){var sku=x.sku||'PV'+rand(5).toUpperCase(),nm=String(x.name).trim();
  if(have.some(function(p){return p.sku.toLowerCase()===sku.toLowerCase()||p.name.toLowerCase()===nm.toLowerCase()})){skipped++;return}
  var pid='p'+rand(9);emit('product',{pid:pid,name:nm,sku:sku,barcode:x.barcode,cat:x.cat,cost:Math.max(0,x.cost),price:Math.max(0,x.price),min:null});if(x.qty>0)emit('stock',{pid:pid,delta:x.qty,why:'initial',note:'import'});have=prods();added++});
 shell();toast('Imported '+added+' product'+(added===1?'':'s')+(skipped?' ('+skipped+' already existed)':'')+'. Next: set cost prices and quantities.','good')}

/* ================= events ================= */
var A={
 retry:async function(){await refreshState();render()},
 pick:function(e){picker=false;selUser=+e.dataset.id;login()},
 'switch':function(){picker=true;selUser=null;login()},
 key:function(e){if(Date.now()<lockUntil)return;var k=e.dataset.k,u=M.users.find(function(x){return x.id===selUser}),len=u.len||4;if(k==='C')pin='';else if(k==='⌫')pin=pin.slice(0,-1);else if(pin.length<len)pin+=k;dots();$('#perr').textContent='';if(pin.length===len)tryPin()},
 lock:function(){ME=null;cart=[];cs={disc:0,pay:'Cash',recv:'',note:''};selUser=null;picker=false;render()},
 tab:function(e){setView(e.dataset.v)},
 mclose:function(){closeModal()},
 cat:function(e){catSel=e.dataset.c;renderCats();renderRes()},
 add:function(e){var p=P(e.dataset.id);if(p)addToCart(p)},
 inc:function(e){var l=cart[+e.dataset.i],p=P(l.pid);if(l.qty>=p.qty){toast('Only '+p.qty+' in stock.','bad');return}l.qty++;renderCart()},
 dec:function(e){var i=+e.dataset.i;if(--cart[i].qty<=0)cart.splice(i,1);renderCart()},
 rm:function(e){cart.splice(+e.dataset.i,1);renderCart()},
 clear:function(){ask('Clear this sale?','All items will be removed from the current sale.','Clear',function(){cart=[];cs={disc:0,pay:cs.pay,recv:'',note:''};renderCart()},true)},
 pay:function(e){cs.pay=e.dataset.p;renderCart()},
 complete:completeSale,
 opencart:function(){$('#cart').classList.add('open')},closecart:function(){$('#cart').classList.remove('open')},
 scan:function(){scanCamera(function(v){var p=scanKey(v);if(p)addToCart(p);else{q=v;var i=$('#q');if(i)i.value=v;renderRes();toast('No product with code '+v,'bad')}})},
 scanbc:function(){scanCamera(function(v){var i=$('#p-bc');if(i)i.value=v})},
 print:function(e){doPrint(e.dataset.id,e.dataset.k)},
 vsale:function(e){var s=S.sales[e.dataset.id];if(s)showReceipt(s,false)},
 vref:function(e){var r=S.refunds.find(function(x){return x.id===e.dataset.id});if(r)showRefund(r)},
 'void':function(e){var s=S.sales[e.dataset.id];if(s)voidSale(s)},
 refund:function(e){var s=S.sales[e.dataset.id];if(s)refundForm(s)},
 sf:function(e){stk.f=e.dataset.f;stockView($('#main'))},
 padd:function(){productForm()},pedit:function(e){productForm(P(e.dataset.id))},
 rcv:function(e){receiveForm(P(e.dataset.id))},padj:function(e){adjustForm(P(e.dataset.id))},phist:function(e){historyModal(P(e.dataset.id))},
 pdel:function(e){var p=P(e.dataset.id);ask('Delete '+p.name+'?','The product is hidden from sales and stock. Past sales keep its name.','Delete',function(){emit('product',{pid:p.id,active:false});shell();toast('Deleted','good')},true)},
 rr:function(e){rep.r=e.dataset.r;reportsView($('#main'))},
 uadd:function(){userForm()},upin:function(e){userForm(UL.find(function(u){return u.id===+e.dataset.id}))},
 urole:function(e){var u=UL.find(function(x){return x.id===+e.dataset.id});userCall({act:'role',id:u.id,role:u.role==='owner'?'staff':'owner'})},
 udel:function(e){var u=UL.find(function(x){return x.id===+e.dataset.id});ask('Remove '+u.name+'?','They can no longer sign in. Their past sales stay in the reports.','Remove',function(){userCall({act:'remove',id:u.id})},true)},
 syncnow:function(){syncKind='';syncNow().then(function(){var l=$('#syline');if(l)l.textContent=syncMsg||'Synced.'})},
 clearfail:function(){FAILED=[];setM('failed',FAILED);moreView($('#main'))},
 fullexport:async function(){try{var r=await post('export',{tk:M.tokens[ME.id]});if(dl('provision-stock-full-backup-'+dstr(Date.now())+'.json',JSON.stringify(r),'application/json'))toast('Backup downloaded. Keep the file safe.','good')}catch(e){toast(e.offline?'You need internet for a full backup.':e.message,'bad')}},
 impfile:function(){$('#ifile').click()},
 csvstock:function(){dl('stock-'+dstr(Date.now())+'.csv',csv([['name','sku','barcode','category','cost','price','qty']].concat(prods().map(function(p){return[p.name,p.sku,p.barcode||'',p.cat||'',p.cost||0,p.price,p.qty]}))),'text/csv')},
 csvsales:function(){var rg=repRange(),rows=[['date','time','type','number','person','item','sku','qty','unit price','line total','payment','note']];
  S.salesList.filter(function(s){return s.ts>=rg[0]&&s.ts<rg[1]}).forEach(function(s){s.items.forEach(function(i){rows.push([dstr(s.ts),tstr(s.ts),s.void?'sale (voided)':'sale',s.no,s.uname,i.name,i.sku||'',i.qty,i.price,i.qty*i.price,s.pay,''])})});
  S.refunds.filter(function(r){return r.ts>=rg[0]&&r.ts<rg[1]}).forEach(function(r){r.items.forEach(function(i){rows.push([dstr(r.ts),tstr(r.ts),'refund',r.no,r.uname,i.name||'',i.sku||'',-i.qty,i.price,-i.qty*i.price,r.pay,r.reason])})});
  dl('transactions-'+dstr(rg[0])+'-to-'+dstr(rg[1]-DAY)+'.csv',csv(rows),'text/csv')}
};
document.addEventListener('click',function(e){
 var sc=e.target.closest('[data-scrim]');if(sc&&e.target===sc){closeModal();return}
 var el=e.target.closest('[data-act]');if(!el)return;var f=A[el.dataset.act];if(f){e.preventDefault();f(el)}});
document.addEventListener('input',function(e){
 var t=e.target;
 if(t.id==='q'){q=t.value;renderRes()}
 else if(t.id==='sq'){stk.q=t.value;renderStock()}
 else if(t.id==='rq'){rq=t.value;renderReturns()}
 else if(t.id==='disc'){cs.disc=num(t.value);liveTotals()}
 else if(t.id==='recv'){cs.recv=t.value.trim()===''?'':num(t.value);liveTotals()}
 else if(t.id==='note'){cs.note=t.value}
 else if(t.dataset.actIn==='price'){var l=cart[+t.dataset.i];l.price=Math.max(0,num(t.value));var b=t.closest('.line').querySelector('.right b');if(b)b.textContent=fmt(l.qty*l.price);liveTotals()}
 else if(t.dataset.rq!==undefined&&rf){var ix=+t.dataset.rq,max=+t.max,v=Math.max(0,Math.min(max,Math.round(num(t.value))));rf.qs[ix]=v;$('#rf-tot').textContent=money(refundTotal(rf.s,rf.qs));if(v!==num(t.value)&&t.value!=='')t.value=v}
});
document.addEventListener('change',function(e){var t=e.target;
 if(t.id==='sc'){stk.cat=t.value;renderStock()}
 else if(t.id==='rf'||t.id==='rt'){rep.from=$('#rf').value;rep.to=$('#rt').value;reportsView($('#main'))}
 else if(t.id==='ifile'&&t.files[0]){var f2=t.files[0],r2=new FileReader();r2.onload=function(){importProducts(r2.result,f2.name)};r2.readAsText(f2);t.value=''}
});
document.addEventListener('submit',async function(e){
 e.preventDefault();var f=e.target,id=f.id;
 if(id==='f-setup'){var p1=$('#s-pin').value,p2=$('#s-pin2').value,er=$('#s-err');if(!/^\d{4,6}$/.test(p1)){er.textContent='PIN must be 4 to 6 digits.';return}if(p1!==p2){er.textContent='The two PINs do not match.';return}
  try{var r=await post('setup',{shop:$('#s-shop').value.trim(),name:$('#s-name').value.trim(),pin:p1,dev:M.dev});M.tokens[r.user.id]=r.token;setM('tokens',M.tokens);var salt=rand(8);M.ver[r.user.id]={salt:salt,hash:await hashPin(p1,salt)};setM('ver',M.ver);SV.setup=false;await refreshState();enter(r.user,r.token)}
  catch(x){er.textContent=x.offline?'You need an internet connection to set up the shop.':x.message}}
 else if(id==='f-prod')saveProduct(f);
 else if(id==='f-rcv'){var p=P(f.dataset.id),n=Math.round(num($('#r-qty').value));if(n<=0){$('#r-err').textContent='Enter how many units arrived.';return}emit('stock',{pid:p.id,delta:n,why:'in',note:$('#r-note').value.trim()});var c=num($('#r-cost').value);if(c>0&&c!==p.cost)emit('product',{pid:p.id,cost:c});closeModal();shell();toast('Added '+n+' to '+p.name,'good')}
 else if(id==='f-adj'){var p3=P(f.dataset.id),n2=Math.round(num($('#a-qty').value));if(n2<0)return;var d=n2-p3.qty;if(d)emit('stock',{pid:p3.id,delta:d,why:'adjust',note:$('#a-why').value});closeModal();shell();toast(d?'Stock updated':'No change','good')}
 else if(id==='f-refund')saveRefund();
 else if(id==='f-shop'){emit('settings',{shop:{name:$('#h-name').value.trim()||S.shop.name,phone:$('#h-phone').value.trim(),footer:$('#h-foot').value.trim(),low:Math.max(0,Math.round(num($('#h-low').value))),staffDisc:$('#h-disc').checked}});shell();toast('Settings saved','good')}
 else if(id==='f-user'){var pn=$('#u-pin').value,er2=$('#u-err');if(!/^\d{4,6}$/.test(pn)){er2.textContent='PIN must be 4 to 6 digits.';return}
  var uid=f.dataset.id?+f.dataset.id:0;
  try{var rr=await post('users',uid?{tk:M.tokens[ME.id],act:'pin',id:uid,pin:pn}:{tk:M.tokens[ME.id],act:'add',name:$('#u-name').value.trim(),role:$('#u-role').value,pin:pn});UL=rr.users;M.users=UL.filter(function(u){return u.active}).map(function(u){return{id:u.id,name:u.name,role:u.role,len:u.len}});setM('users',M.users);closeModal();drawUsers();toast('Saved','good')}
  catch(x){er2.textContent=x.offline?'You need internet to manage users.':x.message}}
});
document.addEventListener('keydown',function(e){
 if(e.key==='Escape'&&$('#mroot').firstChild){closeModal();return}
 if(!ME&&selUser&&!$('#mroot').firstChild&&$('#dots')){if(/^[0-9]$/.test(e.key)){A.key({dataset:{k:e.key}});return}if(e.key==='Backspace'){A.key({dataset:{k:'⌫'}});return}}
 if(e.target.id==='q'&&e.key==='Enter'){var p=scanKey(q),t=q.trim().toLowerCase();if(!p&&t){var l=prods().filter(function(x){return match(x,t)});if(l.length===1)p=l[0]}if(p){addToCart(p);q='';e.target.value='';renderRes()}else if(t)toast('No exact match. Pick from the list.','bad');e.preventDefault();return}
 if(ME&&view==='sell'&&!$('#mroot').firstChild&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.length===1&&(document.activeElement===document.body||document.activeElement===null)){var qi=$('#q');if(qi)qi.focus()}
});
/* ================= start ================= */
async function refreshState(){
 try{var s=await post('state',{});SV.setup=!!s.setup;SV.reach=true;SV.err='';M.shopSrv=Object.assign({},M.shopSrv||{},s.shop||{});setM('shopSrv',M.shopSrv);setM('users',s.users||[]);
  if(M.tokens)Object.keys(M.tokens).forEach(function(id){if(!(s.users||[]).some(function(u){return u.id===+id})){delete M.tokens[id]}});setM('tokens',M.tokens||{})}
 catch(e){SV.reach=false;SV.err=e.offline?'No internet connection.':e.message}}
async function boot(){
 await idbOpen();
 (await idbAll('meta')).forEach(function(m){M[m.k]=m.v});
 if(!M.dev){setM('dev',rand(10));setM('dn',0);setM('rc',0);setM('cursor',0);setM('tokens',{});setM('ver',{});setM('users',[]);setM('failed',[])}
 M.tokens=M.tokens||{};M.ver=M.ver||{};M.users=M.users||[];FAILED=M.failed||[];
 OPS=await idbAll('ops');OPS.forEach(function(o){OPSBY[o.id]=o});
 rebuild();await refreshState();
 try{if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(function(){})}catch(e){}
 render()}
window.__pv={get S(){return S},get M(){return M},get ops(){return OPS},sync:syncNow,get me(){return ME}};
boot();
})();
