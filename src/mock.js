/* DEMO ONLY: in-browser fake server so the preview works without PHP */
(function(){
var U=[{id:1,name:'Owner',role:'owner',pin:'1234',active:true},{id:2,name:'Aline',role:'staff',pin:'1111',active:true},{id:3,name:'Jean',role:'staff',pin:'2222',active:true}];
var SH={name:'Pro Vision',phone:'+250 788 000 000',footer:'Thank you for shopping with us.',low:5,staffDisc:false};
var ops=[],seq=0,T={},now=Date.now(),H=36e5;
function add(t,uid,ts,d){seq++;ops.push({id:'seed-'+seq,dev:'seed',dn:seq,t:t,ts:ts,uid:uid,un:U[uid-1].name,d:d,seq:seq,sts:ts})}
var P=[['dome','Dome Camera 2MP','DC2MP','Cameras',18000,32000,14],['bul','Bullet Camera 5MP','BC5MP','Cameras',26000,45000,9],['ptz','PTZ Camera 4MP','PTZ4','Cameras',90000,150000,3],['nvr','NVR 8 Channel','NVR8','Recorders',70000,115000,6],['hdd','Hard Disk 2TB','HDD2','Storage',55000,78000,4],['cab','Cable Roll 100m','CAB100','Accessories',22000,35000,20],['psu','Power Supply 12V','PSU12','Accessories',3500,7000,30],['alm','Alarm Siren','SIR1','Alarms',8000,15000,2]];
P.forEach(function(p,i){add('product',1,now-9*24*H,{pid:p[0],name:p[1],sku:p[2],barcode:'60000'+(100+i),cat:p[3],cost:p[4],price:p[5],min:null});add('stock',1,now-9*24*H+1,{pid:p[0],delta:p[6]+12,why:'initial',note:''})});
var no=0,byId={};
function sale(uid,ago,items,pay){var its=items.map(function(x){var p=P.find(function(q){return q[0]===x[0]});return{pid:p[0],name:p[1],sku:p[2],qty:x[1],price:p[5],cost:p[4]}});var tot=its.reduce(function(a,i){return a+i.qty*i.price},0);no++;var ts=now-ago*H;add('sale',uid,ts,{no:'D'+(uid)+'-'+('000'+no).slice(-4),items:its,sub:tot,disc:0,total:tot,pay:pay,recv:pay==='Cash'?tot:0,change:0,note:''});return ops[ops.length-1]}
var plan=[[2,70,[['dome',2],['psu',2]],'MoMo'],[3,60,[['nvr',1],['hdd',1]],'Cash'],[1,50,[['ptz',1]],'Bank'],[2,40,[['bul',3]],'Cash'],[3,30,[['cab',2]],'MoMo'],[2,26,[['dome',1],['cab',1]],'Cash'],[1,24,[['alm',2]],'Cash'],[2,12,[['bul',1],['psu',3]],'MoMo'],[3,8,[['hdd',1]],'Cash'],[2,5,[['dome',2]],'Cash'],[3,3,[['nvr',1]],'Card'],[2,2,[['psu',4],['cab',1]],'Cash'],[2,1,[['bul',1]],'Cash']];
var made=plan.map(function(p){return sale(p[0],p[1],p[2],p[3])});
function refund(uid,ago,s,pid,qty){var it=s.d.items.find(function(i){return i.pid===pid});add('refund',uid,now-ago*H,{no:'R'+uid+'-'+(100+seq),sid:s.id,items:[{pid:pid,name:it.name,qty:qty,price:it.price,cost:it.cost}],total:qty*it.price,pay:s.d.pay,reason:'Customer changed mind',restock:true,note:''})}
refund(2,20,made[3],'bul',1);refund(3,6,made[8],'hdd',1);
/* low stock */
add('stock',1,now-2*H,{pid:'ptz',delta:-8,why:'adjust',note:'Stock count'});add('stock',1,now-2*H,{pid:'alm',delta:-8,why:'adjust',note:'Stock count'});
function view(){return U.filter(function(u){return u.active}).map(function(u){return{id:u.id,name:u.name,role:u.role,len:String(u.pin).length}})}
function pub(u){return{id:u.id,name:u.name,role:u.role,len:String(u.pin).length}}
function err(s,m){return new Response(JSON.stringify({error:m}),{status:s,headers:{'Content-Type':'application/json'}})}
function ok(o){return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json'}})}
var dedupe={},ofetch=window.fetch.bind(window);
window.fetch=function(url,opt){
 if(String(url).indexOf('api.php')!==0)return ofetch(url,opt);
 var a=String(url).split('a=')[1],b={};try{b=JSON.parse(opt.body)}catch(e){}
 return new Promise(function(res){setTimeout(function(){res(handle(a,b))},120)})};
function me(b){var id=T[b.tk];return id?U.find(function(u){return u.id===id&&u.active}):null}
function handle(a,b){
 if(a==='state')return ok({setup:false,shop:SH,users:view()});
 if(a==='login'){var u=U.find(function(x){return x.id===b.uid&&x.active});if(!u||String(u.pin)!==String(b.pin))return err(403,'Wrong PIN.');var tk='t'+Math.random().toString(36).slice(2);T[tk]=u.id;return ok({token:tk,user:pub(u)})}
 var u=me(b);if(!u)return err(401,'Please sign in again.');
 if(a==='sync'){var rej=[],c=0;(b.ops||[]).forEach(function(o){var k=o.dev+':'+u.id;if((dedupe[k]||0)>=o.dn)return;var t=o.t;
   if(u.role!=='owner'&&t!=='sale'&&t!=='refund'){rej.push({id:o.id,reason:'Not allowed for staff'});return}
   dedupe[k]=o.dn;seq++;var r=Object.assign({},o,{uid:u.id,un:u.name,seq:seq,sts:Date.now()});ops.push(r);if(t==='settings')Object.assign(SH,o.d.shop)});
  var out=ops.filter(function(o){return o.seq>(b.since||0)});return ok({ops:out,seq:seq,more:false,rejected:rej,role:u.role,shop:SH})}
 if(a==='users'){if(u.role!=='owner')return err(403,'Owner only');var act=b.act;
  if(act==='add')U.push({id:U.length+1,name:b.name,role:b.role,pin:b.pin,active:true});
  if(act==='pin'){U.find(function(x){return x.id===b.id}).pin=b.pin}
  if(act==='role'){U.find(function(x){return x.id===b.id}).role=b.role}
  if(act==='remove'){U.find(function(x){return x.id===b.id}).active=false}
  return ok({users:U.map(function(x){return{id:x.id,name:x.name,role:x.role,active:x.active,len:String(x.pin).length}})})}
 if(a==='export')return ok({shop:SH,users:view(),ops:ops});
 return err(404,'Unknown')}
})();
