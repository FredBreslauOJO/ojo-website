(function(){
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var q=new URLSearchParams(location.search),deckName=q.get('deck')||'ojo',DECK=window.DECKS[deckName]||window.DECKS.ojo;
var SB_URL='https://znlglyeaceenywgkfhid.supabase.co',SB_KEY='sb_publishable_QO1RQqlZpVjriLlLzl55iA_jbFO5XSN',pid=q.get('pid')||((location.pathname.match(/^\/([a-z0-9-]+)\/?$/)||[])[1]||null);
var KEY='pres.'+DECK.name+'.'+(pid||'')+'.';
var store={get:function(k,d){try{var v=localStorage.getItem(KEY+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set:function(k,v){try{localStorage.setItem(KEY+k,JSON.stringify(v))}catch(e){}}};
var FIELDS=DECK.fields||{},NOTES=DECK.notes||{};
var stage=$('#stage'),host=$('#slides'),ring=$('#ring');
/* cases do deck: tabela deck_cases (admin › Deck cases). Cada case + Key aspects é uma unidade:
   ocultar ou arrastar o case leva os Key aspects junto. Sem Supabase, usa DECK.casesSeed. */
var CT=DECK.caseText||{pt:{},en:{}},CN=DECK.caseNotes||{pt:{},en:{}},BASEH=(DECK.hidden||[]).slice(),DEFH=BASEH.slice();
DECK.en=DECK.en||{};DECK.notes=DECK.notes||{};DECK.notesEn=DECK.notesEn||{};
var all=[],byId={};
/* slides de template (imagem, vídeo do YouTube, título e texto, tópicos): criados por apresentação no menu de slides (G).
   Ficam em _state.custom; cada um tem campos PT e EN (EN vazio usa o PT). */
var TPL={
  image:{name:'Image',hint:'Full-screen image with an optional headline and caption.'},
  video:{name:'YouTube video',hint:'A YouTube video with an optional headline.'},
  text:{name:'Headline and text',hint:'A headline with a paragraph. Good for a provocation or an idea.'},
  topics:{name:'Topics',hint:'Short headline, 3 to 5 topics and a closing line. Good for the points and the way forward.'}};
var TLIM={title:{image:60,video:60,text:80,topics:50},caption:120,eyebrow:30,body:420,foot:160,it:40,id:120,notes:400};
var custom=store.get('custom',[]);if(!Array.isArray(custom))custom=[];
function cLabel(c){var P=c.pt||{};return String(P.title||'').split(/\n/)[0].trim()||TPL[c.tpl].name}
function applyCustom(){
  all=all.filter(function(s){return !s.custom});
  custom.forEach(function(c){if(!c||!TPL[c.tpl])return;all.push({id:c.id,type:'tpl_'+c.tpl,theme:c.theme||'dark',custom:true,section:'',label:cLabel(c)});
    var P=c.pt||{},E=c.en||{};DECK.notes[c.id]={bloco:'',fala:P.notes||''};DECK.notesEn[c.id]={bloco:'',fala:E.notes||P.notes||''}});
  byId={};all.forEach(function(s){byId[s.id]=s});
}
function cData(id){var c=custom.find(function(x){return x.id===id})||{},P=c.pt||{},E=c.en||{},en=lang==='en',d={img:c.img||'',fit:c.fit||'cover',url:c.url||''};
  ['title','caption','eyebrow','body','foot'].forEach(function(k){d[k]=(en&&nz(E[k],''))?E[k]:(P[k]||'')});
  d.items=(P.items||[]).map(function(it,i){var e=(E.items||[])[i]||{};it=it||{};return {t:(en&&nz(e.t,''))?e.t:(it.t||''),d:(en&&nz(e.d,''))?e.d:(it.d||'')}});
  return d}
function nz(v,f){return (v!=null&&String(v).trim()!=='')?v:f}
function okMedia(m){return m&&(m.video||m.img)?m:undefined}
function rebuildAll(rows){
  rows=(rows||[]).filter(function(r){return r&&r.slug&&r.published!==false}).sort(function(a,b){return (a.order_index||0)-(b.order_index||0)});
  all=[];byId={};DEFH=BASEH.slice();
  DECK.slides.forEach(function(s){
    if(s.id!=='@cases'){all.push(s);return}
    rows.forEach(function(r){var P=r.pt||{},E=r.en||{},id=r.slug,PN=P.notes||{},EN_=E.notes||{};
      var cs={id:id,type:'case',theme:'dark',section:CT.pt.section,label:r.name,num:CT.pt.num,name:r.name,tags:P.tags||'',logo:r.logo||'',logoH:r.logo_h||null,badge:(r.badges||[])[0]||'',badges:r.round_badges||[],a:P.a||'',b:P.b||'',c:P.c||'',media:(r.media||[]).slice(0,3).map(okMedia)};
      if(P.stat&&P.stat.n)cs.stat=P.stat;
      all.push(cs);
      var en={section:CT.en.section,num:CT.en.num,tags:nz(E.tags,cs.tags),a:nz(E.a,cs.a),b:nz(E.b,cs.b),c:nz(E.c,cs.c)};
      if(cs.stat){var ES=E.stat||{};en.stat={n:nz(ES.n,cs.stat.n),l:nz(ES.l,cs.stat.l||'')}}
      DECK.en[id]=en;
      DECK.notes[id]={bloco:CN.pt.bloco,quando:PN.when||'',fala:PN.talk||'',conducao:CN.pt.conducao};
      DECK.notesEn[id]={bloco:CN.en.bloco,quando:nz(EN_.when,PN.when||''),fala:nz(EN_.talk,PN.talk||''),conducao:CN.en.conducao};
      if(!r.default_visible)DEFH.push(id);
      var A=P.aspects||{},items=(A.items||[]).filter(function(it){return it&&(nz(it.t,'')||nz(it.d,''))});
      if(items.length){var kid=id+'__ka',EA=E.aspects||{},EI=EA.items||[];
        all.push({id:kid,type:'triple',theme:'dark',bg:1,section:CT.pt.section,label:r.name+' · Key aspects',parent:id,eyebrow:r.name,title:CT.pt.kaTitle,items:items,foot:A.foot||''});
        DECK.en[kid]={section:CT.en.section,title:CT.en.kaTitle,items:items.map(function(it,i){var e=EI[i]||{};return {t:nz(e.t,it.t),d:nz(e.d,it.d)}}),foot:nz(EA.foot,A.foot||'')};
        DECK.notes[kid]={bloco:CN.pt.bloco,fala:'',conducao:CN.pt.ka};DECK.notesEn[kid]={bloco:CN.en.bloco,fala:'',conducao:CN.en.ka};
      }
    });
  });
  all.forEach(function(s){byId[s.id]=s});
  applyCustom();
}
rebuildAll(DECK.casesSeed);
if(store.get('ver',null)!==(DECK.ver||1)){store.set('order',null);store.set('hidden',null);store.set('ver',DECK.ver||1)}
function todayStr(){var n=new Date(),p2=function(x){return(x<10?'0':'')+x};return p2(n.getDate())+' · '+p2(n.getMonth()+1)+' · '+p2(n.getFullYear()%100)}
var hiddenDefault=store.get('hidden',null)===null,order=store.get('order',null),hidden=store.get('hidden',null)||DEFH.slice(),fills=store.get('fills',{}),client=store.get('client',null),dateS=store.get('date',null),lang=q.get('lang')||store.get('lang','pt'),edits={};
window.LANG=lang;function ek(){return lang==='pt'?'edits':'edits.en'}edits=store.get(ek(),{});
var presId=null,sbST=null,sbT=null;
/* edição só com login do admin (sessão 'ojo_session' do intro.ojo-studio.com/admin) */
var auth=null,canEdit=false;
function readSession(){try{return JSON.parse(localStorage.getItem('ojo_session')||'null')}catch(e){return null}}
function sessionValid(s){return !!(s&&s.access_token&&(!s.expires_at||s.expires_at*1000>Date.now()+60000))}
function authHeader(){return 'Bearer '+(canEdit&&auth?auth.access_token:SB_KEY)}
function refreshAuth(){var s=readSession();if(!s||!s.refresh_token)return Promise.resolve(null);if(sessionValid(s))return Promise.resolve(s);
  return fetch(SB_URL+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:SB_KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})}).then(function(r){return r.ok?r.json():null}).then(function(d){if(d&&d.access_token){try{localStorage.setItem('ojo_session',JSON.stringify(d))}catch(e){}return d}return null}).catch(function(){return null})}
function setEditor(s){auth=s;canEdit=!!s;document.documentElement.classList.toggle('can-edit',canEdit);
  if(!s&&readSession())toast('Signed out: sign in again at /admin to edit');
  $$('.cname,.date,.fill').forEach(function(n){n.contentEditable=canEdit?'true':'false'})}
function sbSave(){if(!presId||sbST===null||!canEdit)return;clearTimeout(sbT);sbT=setTimeout(function(){var nx=Object.assign({},sbST,{_state:{ver:DECK.ver||1,client:client,date:dateS,order:order,hidden:hidden,known:baseIds(),custom:custom,edits:store.get('edits',{}),editsEn:store.get('edits.en',{})}});nx.cover=Object.assign({},sbST.cover||{},{client:client||'',date:dateS||''});Object.keys(FIELDS).forEach(function(sid){var o=Object.assign({},nx[sid]||{});FIELDS[sid].forEach(function(k){o[k]=(fills[sid]&&fills[sid][k])||''});nx[sid]=o});sbST=nx;fetch(SB_URL+'/rest/v1/presentations?id=eq.'+presId,{method:'PATCH',headers:{apikey:SB_KEY,Authorization:authHeader(),'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify({slide_texts:nx,updated_at:new Date().toISOString()})}).then(function(r){if(!r.ok){console.warn('[pres] save failed',r.status);toast('Not saved: sign in again at /admin');return}return r.json().then(function(d){if(Array.isArray(d)&&!d.length){console.warn('[pres] save blocked');toast('Not saved: no permission')}})}).catch(function(e){console.warn('[pres] save failed',e)})},800)}
function fillD(s,d){var f=fills[s.id];if(f)Object.keys(f).forEach(function(k){if(f[k])d[k]=f[k]});return d}
function who(){return client||(lang==='en'?'you':'vocês')}
function tok(d){return JSON.parse(JSON.stringify(d).replace(/\{cliente\}/g,JSON.stringify(who()).slice(1,-1)))}
function merge(t,p){Object.keys(p).forEach(function(k){if(p[k]&&typeof p[k]==='object'&&t[k]&&typeof t[k]==='object')merge(t[k],p[k]);else t[k]=p[k]});return t}
function base(s){var d=JSON.parse(JSON.stringify(s));if(lang==='en'&&DECK.en&&DECK.en[s.id])merge(d,DECK.en[s.id]);return d}
var SKIP=['k','ph','big','badge','badges','logoH','parent','type','theme','id','section','bg','size','side','img','video','poster','logo','logos','media','top','rx','ry','rs','label','tag'];
function setPath(o,path,v){var k=path.split('.'),c=o;for(var i=0;i<k.length-1;i++)c=c[k[i]];c[k[k.length-1]]=v}
function eff(s){var d=base(s),e=edits[s.id];if(e)Object.keys(e).forEach(function(p){try{setPath(d,p,e[p])}catch(x){}});return d}
function leaves(o,pre,out){if(typeof o==='string'){out.push([pre,o]);return out}
  if(o&&typeof o==='object')Object.keys(o).forEach(function(k){if(!pre&&SKIP.indexOf(k)>=0)return;if(pre&&SKIP.indexOf(k)>=0&&isNaN(+k))return;leaves(o[k],pre?pre+'.'+k:k,out)});return out}
function baseIds(){return all.filter(function(s){return !s.parent}).map(function(s){return s.id})}
function getBaseOrder(){var def=baseIds();if(!order)return def;var o=order.filter(function(i){return byId[i]&&!byId[i].parent});
  def.forEach(function(id,k){if(o.indexOf(id)>=0)return;var pv=null;for(var j=k-1;j>=0;j--){if(o.indexOf(def[j])>=0){pv=def[j];break}}o.splice(pv?o.indexOf(pv)+1:0,0,id)});return o}
function getOrder(){var out=[];getBaseOrder().forEach(function(id){out.push(id);all.forEach(function(s){if(s.parent===id)out.push(s.id)})});return out}
function isHidden(id){var s=byId[id];return hidden.indexOf(id)>=0||!!(s&&s.parent&&hidden.indexOf(s.parent)>=0)}
/* case novo (criado no admin depois que a apresentação foi salva): segue o "visível por padrão" */
function applyUnknown(known){if(!known)return;baseIds().forEach(function(id){if(known.indexOf(id)<0&&DEFH.indexOf(id)>=0&&hidden.indexOf(id)<0)hidden.push(id)})}
var list=[],els=[],cur=-1,busy=false;

/* escala do palco */
function fit(){var s=Math.min(innerWidth/1920,innerHeight/1080);stage.style.transform='translate('+(-960*s)+'px,'+(-540*s)+'px) scale('+s+')';stage.dataset.s=s}
addEventListener('resize',fit);fit();

/* montagem */
function build(){
  host.innerHTML='';list=getOrder().filter(function(i){return !isHidden(i)}).map(function(i){return byId[i]});
  els=list.map(function(s,i){
    var el=document.createElement('section');el.className='slide '+(s.theme||'dark');el.dataset.id=s.id;
    var d=s.custom?cData(s.id):fillD(s,eff(s));if(s.type==='cover'){if(client)d.client=client;d.date=dateS||todayStr()}d=tok(d);
    var html=(s.bg&&s.type!=='statement'?'<div class="bg dim" data-par="24" style="background-image:url(img/nebula.webp)"></div>':'')+window.LAYOUTS[s.type](d);
    el.innerHTML=html;host.appendChild(el);return el});
  $('#hudTot').textContent=pad(list.length);
  $$('.cname,.date,.fill').forEach(function(n){n.contentEditable=canEdit?'true':'false'});
  $$('.date').forEach(function(n){n.addEventListener('input',function(){dateS=n.textContent.trim();store.set('date',dateS);sbSave()});n.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter'){e.preventDefault();n.blur()}});n.addEventListener('click',function(e){e.stopPropagation()})});
  $$('.fill').forEach(function(n){var sid=n.closest('.slide').dataset.id,k=n.dataset.k;n.addEventListener('input',function(){var v=n.textContent.trim();fills[sid]=fills[sid]||{};if(v)fills[sid][k]=v;else delete fills[sid][k];store.set('fills',fills);sbSave();renderNotes()});n.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter'){e.preventDefault();n.blur()}});n.addEventListener('click',function(e){e.stopPropagation()})});
  $$('.cname').forEach(function(n){n.addEventListener('input',function(){client=n.textContent.trim();store.set('client',client);sbSave()});n.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter'){e.preventDefault();n.blur()}});n.addEventListener('click',function(e){e.stopPropagation()})});
}
function pad(n){return (n<10?'0':'')+n}

/* vídeos: carrega vizinhos, toca só o ativo */
function media(i){
  els.forEach(function(el,k){var near=Math.abs(k-i)<=1;$$('video',el).forEach(function(v){
    if(near&&!v.src&&v.dataset.src){v.src=v.dataset.src;v.preload='auto'}
    if(k===i){var p=v.play();if(p&&p.catch)p.catch(function(){})}else{try{v.pause()}catch(e){}}});
    $$('iframe[data-yt]',el).forEach(function(f){if(k===i){if(!f.getAttribute('src'))f.src='https://www.youtube-nocookie.com/embed/'+f.dataset.yt+'?rel=0&modestbranding=1&playsinline=1'}else if(f.getAttribute('src'))f.removeAttribute('src')})});
}

/* transições: ring | wipe | push | split | diagonal | zoom | curtain. Por página: campo "transition". Tecla T alterna o modo */
var TRS=['ring','wipe','push','curtain','diagonal','split','zoom'],tmode=store.get('tmode','auto');
function pickT(s,n){return s.transition||(tmode==='auto'?TRS[(n-1+TRS.length)%TRS.length]:tmode)}
function toast(t){var e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(function(){e.classList.remove('on')},1600)}
/* transição */
function go(n,instant){
  n=Math.max(0,Math.min(list.length-1,n));if(n===cur||busy)return;
  var prev=cur,dir=n>prev?1:-1,nu=els[n],old=els[prev];
  location.hash=n+1;
  $('#hudNum').textContent=pad(n+1);$('#hudSec').textContent=eff(list[n]).section||'';
  $('#barFill').style.width=((n+1)/list.length*100)+'%';renderNotes(n);
  if(instant||prev<0||!nu.animate){els.forEach(function(e){e.classList.remove('show','in')});nu.classList.add('show');cur=n;media(n);requestAnimationFrame(function(){requestAnimationFrame(function(){nu.classList.add('in')})});return}
  busy=true;nu.style.zIndex=2;old.style.zIndex=1;nu.classList.add('show');media(n);
  var E='cubic-bezier(.77,0,.18,1)',tn=pickT(list[n],n),f=dir>0,D=1100,a,o,w=1920;
  var anim=function(el,kf,d,e){return el.animate(kf,{duration:d||D,easing:e||E,fill:'both'})};
  if(tn==='ring'){
    if(f){a=anim(nu,[{clipPath:'circle(0px at 50% 50%)'},{clipPath:'circle(1260px at 50% 50%)'}],1150);
      ring.animate([{opacity:1,transform:'scale(0)'},{opacity:1,transform:'scale(12.6)',offset:.85},{opacity:0,transform:'scale(13.5)'}],{duration:1150,easing:E});
      o=anim(old,[{transform:'scale(1)',filter:'brightness(1)'},{transform:'scale(.94)',filter:'brightness(.5)'}],1150)}
    else{a=anim(nu,[{clipPath:'circle(1260px at 50% 50%)'},{clipPath:'circle(1260px at 50% 50%)'}],1);
      o=anim(old,[{clipPath:'circle(1260px at 50% 50%)'},{clipPath:'circle(0px at 50% 50%)'}],1000);nu.style.zIndex=1;old.style.zIndex=2}
  }else if(tn==='wipe'){
    a=anim(nu,[{clipPath:f?'inset(100% 0 0 0)':'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0 0)'}]);
    o=anim(old,[{transform:'translateY(0)',filter:'brightness(1)'},{transform:'translateY('+(f?-9:9)+'%)',filter:'brightness(.45)'}]);
  }else if(tn==='push'){
    a=anim(nu,[{transform:'translateX('+(f?100:-100)+'%)'},{transform:'translateX(0)'}],1000);
    o=anim(old,[{transform:'translateX(0)',filter:'brightness(1)'},{transform:'translateX('+(f?-30:30)+'%)',filter:'brightness(.4)'}],1000);
  }else if(tn==='split'){
    a=anim(nu,[{clipPath:'inset(50% 0 50% 0)'},{clipPath:'inset(0 0 0 0)'}],1100);
    o=anim(old,[{transform:'scale(1)',filter:'brightness(1)'},{transform:'scale(1.06)',filter:'brightness(.4)'}],1100);
  }else if(tn==='diagonal'){
    var s0=f?'polygon(-30% 0,-30% 0,-60% 100%,-60% 100%)':'polygon(130% 0,130% 0,160% 100%,160% 100%)',s1=f?'polygon(-30% 0,130% 0,130% 100%,-60% 100%)':'polygon(130% 0,-30% 0,-30% 100%,160% 100%)';
    a=anim(nu,[{clipPath:s0},{clipPath:s1}],1100);
    o=anim(old,[{transform:'scale(1)',filter:'brightness(1)'},{transform:'scale(.95)',filter:'brightness(.45)'}],1100);
  }else if(tn==='zoom'){
    a=anim(nu,[{opacity:0,transform:'scale(1.35)',filter:'blur(14px)'},{opacity:1,transform:'scale(1)',filter:'blur(0)'}],1100);
    o=anim(old,[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.78)'}],1100);nu.style.zIndex=2;
  }else{ // curtain: abre do centro para as laterais
    a=anim(nu,[{clipPath:'inset(0 50% 0 50%)'},{clipPath:'inset(0 0 0 0)'}],1200);
    o=anim(old,[{transform:'scale(1)',filter:'brightness(1)'},{transform:'scale(.92)',filter:'brightness(.4)'}],1200);
  }
  setTimeout(function(){nu.classList.add('in')},tn==='zoom'?250:(tn==='push'?300:380));
  a.onfinish=function(){
    a.cancel();old.getAnimations().forEach(function(x){x.cancel()});nu.getAnimations().forEach(function(x){x.cancel()});
    old.classList.remove('show','in');nu.style.zIndex='';old.style.zIndex='';cur=n;busy=false;
  };
  cur=n;
}
/* notas do apresentador: janela separada (tecla N) */
function sName(e){var t=e.label||e.name||(e.title&&e.title.join?e.title.join(' '):(e.lines?e.lines.join(' '):(e.q||e.id)));return String(t).replace(/\*/g,'').trim()}
var nw=null,nT0=Date.now();
function nEsc(x){return String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;')}
function nFill(str){var F=function(sid,k,ph){var v=fills[sid]&&fills[sid][k];return v?'<b>'+nEsc(v)+'</b>':'['+ph+']'};
  var E=lang==='en',map={cliente:client?'<b>'+nEsc(client)+'</b>':(E?'[client]':'[cliente]'),publico:F('pmr','publico',E?'audience':'público'),momento:F('pmr','momento',E?'moment':'momento'),reacao:F('pmr','reacao',E?'expected reaction':'reação esperada'),acao:F('proximo','acao',E?'action':'ação'),resp:F('proximo','resp',E?'owner':'responsável'),data:F('proximo','data',E?'date':'data')};
  return nEsc(str).replace(/\{(\w+)\}/g,function(m,k){return map[k]||m}).replace(/\[([^\]]+)\]/g,'<span class="ph">[$1]</span>')}
function renderNotes(n){if(!nw||nw.closed)return;if(n==null)n=cur;var s=list[n];if(!s)return;var nt=NOTES[s.id]||{},nx=list[n+1],D=nw.document,g=function(i){return D.getElementById(i)};
  g('bloco').textContent=nt.bloco||'';g('pos').textContent=pad(n+1)+' / '+pad(list.length);g('tit').textContent=sName(tok(eff(s)));
  g('quando').innerHTML=nt.quando?'Use when the challenge is: <b>'+nEsc(nt.quando)+'</b>':'';g('quando').hidden=!nt.quando;
  g('fala').innerHTML=nt.fala?nFill(nt.fala):'<span class="vz">No talking points for this slide.</span>';
  g('cond').innerHTML=nt.conducao?nFill(nt.conducao):'';g('condw').hidden=!nt.conducao;
  g('prox').textContent=nx?sName(tok(eff(nx))):'End of presentation'}
function openNotes(){if(nw&&!nw.closed){nw.focus();renderNotes();return}
  nw=window.open('','ojo-notas','width=640,height=860');if(!nw){toast('Allow pop-ups to open the speaker notes');return}
  var D=nw.document;D.open();D.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Speaker notes · OJO</title><style>'
  +'body{margin:0;background:#0b0b0c;color:#f3efe8;font:16px/1.55 Inter,system-ui,sans-serif;padding:28px 34px}header{display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:1px solid #2a2a2d;padding-bottom:16px;margin-bottom:22px}'
  +'#bloco{font:600 12px Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#ff5a1f}#tm{font:600 22px Inter,sans-serif;font-variant-numeric:tabular-nums}button{background:none;border:1px solid #444;color:#f3efe8;border-radius:30px;padding:6px 12px;font:600 11px Inter,sans-serif;letter-spacing:.08em;cursor:pointer;margin-left:8px}button:hover{border-color:#ff5a1f;color:#ff5a1f}'
  +'#pos{color:#8d8a84;font:600 12px Inter,sans-serif;letter-spacing:.16em}#tit{font:400 30px/1.15 Gloock,Georgia,serif;margin:6px 0 16px}#quando{background:#1a1a1c;border-radius:8px;padding:10px 14px;margin-bottom:16px;color:#c9c5bd}'
  +'h4{font:600 11px Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#8d8a84;margin:20px 0 8px}#fala{font:400 21px/1.5 Inter,sans-serif}#cond{color:#c9c5bd}.ph{color:#ff5a1f}b{color:#fff}.vz{color:#5d5a55}'
  +'#prox{color:#c9c5bd}footer{margin-top:28px;border-top:1px solid #2a2a2d;padding-top:14px;color:#8d8a84;font-size:13px}footer p{margin:4px 0}[hidden]{display:none}</style></head><body>'
  +'<header><div><div id="bloco"></div><div id="pos"></div></div><div><span id="tm">00:00</span><button id="rz">Reset</button><button id="pv">Previous</button><button id="nx">Next</button></div></header>'
  +'<div id="tit"></div><div id="quando"></div><h4>Talking points</h4><div id="fala"></div><div id="condw"><h4>Guidance</h4><div id="cond"></div></div><h4>Next slide</h4><div id="prox"></div>'
  +'<footer><p><b>Handoff</b></p>'+((lang==='en'&&DECK.handoffEn)||DECK.handoff||[]).map(function(x){return '<p>'+nEsc(x)+'</p>'}).join('')+'</footer></body></html>');D.close();
  nT0=Date.now();D.getElementById('rz').onclick=function(){nT0=Date.now()};D.getElementById('nx').onclick=function(){next()};D.getElementById('pv').onclick=function(){prev()};
  D.addEventListener('keydown',function(e){var k=e.key;if(k==='ArrowRight'||k===' '||k==='PageDown'){e.preventDefault();next()}else if(k==='ArrowLeft'||k==='PageUp'){e.preventDefault();prev()}});
  renderNotes()}
setInterval(function(){if(!nw||nw.closed)return;var t=Math.floor((Date.now()-nT0)/1000),el=nw.document.getElementById('tm');if(el)el.textContent=pad(Math.floor(t/60))+':'+pad(t%60)},1000);
function next(){go(cur+1)}function prev(){go(cur-1)}
/* botão Admin do menu de slides: volta para a lista de apresentações do admin */
var ADMIN_PRES='https://intro.ojo-studio.com/admin#presentations';
function toAdmin(){location.href=ADMIN_PRES}
/* menu de slides: tecla G ou botão "Slides" (só aparece com login); na tela de abertura, dá play antes */
function openMenu(){if(!canEdit)return;if(!st.hidden&&!st.classList.contains('out'))begin(lang);openOv()}

/* teclado, roda, toque, clique */
addEventListener('keydown',function(e){
  if(e.target.closest&&e.target.closest('input,textarea,select')){if(e.key==='Escape')closeEd();return}
  if($('#editor').hidden===false)return;
  if($('#overview').hidden===false){if(e.key==='Escape'||e.key==='g'||e.key==='G')closeOv();return}
  if(!$('#help').hidden){$('#help').hidden=true;return}
  var k=e.key;
  if(k==='ArrowRight'||k==='PageDown'||k===' '||k==='ArrowDown'){e.preventDefault();next()}
  else if(k==='ArrowLeft'||k==='PageUp'||k==='ArrowUp'){e.preventDefault();prev()}
  else if(k==='Home')go(0);else if(k==='End')go(list.length-1);
  else if((k==='g'||k==='G')&&canEdit)openOv();
  else if(k==='Escape'){if(canEdit)openMenu();else toStart()}
  else if(k==='f'||k==='F'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen()}
  else if(k==='t'||k==='T'){var m=['auto'].concat(TRS);tmode=m[(m.indexOf(tmode)+1)%m.length];store.set('tmode',tmode);toast('Transition: '+(tmode==='auto'?'mixed (auto)':tmode))}
  else if(k==='h'||k==='H'||k==='?')$('#help').hidden=false;
  else if(k==='n'||k==='N')openNotes();
  else if(/^[1-9]$/.test(k))go(+k-1);
});
$('#help').addEventListener('click',function(){this.hidden=true});
var wl=0;addEventListener('wheel',function(e){if($('#overview').hidden===false)return;var t=Date.now();if(t-wl<1400||Math.abs(e.deltaY)<24)return;wl=t;e.deltaY>0?next():prev()},{passive:true});
var tx0=null;addEventListener('touchstart',function(e){tx0=e.touches[0].clientX},{passive:true});
addEventListener('touchend',function(e){if(tx0==null)return;var dx=e.changedTouches[0].clientX-tx0;if(Math.abs(dx)>50)dx<0?next():prev();tx0=null},{passive:true});
$('#viewport').addEventListener('click',function(e){if(canEdit&&e.target.closest('.cname,.date,.fill'))return;e.clientX<innerWidth*.28?prev():next()});

/* cursor + parallax */
var cx=0,cy=0,tx=0,ty=0,cu=$('#cur');
addEventListener('mousemove',function(e){tx=e.clientX;ty=e.clientY;
  var nx=e.clientX/innerWidth-.5,ny=e.clientY/innerHeight-.5;
  if(els[cur])$$('.bg',els[cur]).forEach(function(b){var m=+b.dataset.par||20;b.style.transform='translate('+(-nx*m)+'px,'+(-ny*m)+'px)'});
  var on=e.target.closest&&e.target.closest('.media,.cname,.date,.fill,.ov,button,#startPlay');cu.classList.toggle('big',!!on&&!e.target.closest('button'));
});
(function loop(){cx+=(tx-cx)*.2;cy+=(ty-cy)*.2;cu.style.transform='translate('+cx+'px,'+cy+'px)';requestAnimationFrame(loop)})();
var idle;addEventListener('mousemove',function(){$('#hud').classList.remove('off');clearTimeout(idle);idle=setTimeout(function(){$('#hud').classList.add('off')},3500)});

/* editor de texto da página */
var edId=null;
var EDL={moment:'Brand moment, cover line (PT and EN)',publico:'Audience (PT and EN)',momento:'Moment (PT and EN)',reacao:'Expected reaction (PT and EN)',focus:'Highlighted option: diagnostico, projeto, parceria or empty',invest:'Investment, optional (PT and EN)',when:'Makes sense when, optional (PT and EN)',acao:'Action (PT and EN)',resp:'Owner (PT and EN)',data:'Date (PT and EN)',contact:'Contact (PT and EN)',foot:'Footer (PT and EN)',kicker:'Top label',prep:'Text before the client name',client:'Client name (PT and EN)',date:'Date (PT and EN)','title.0':'Title, line 1','title.1':'Title, line 2','title.2':'Title, line 3',eyebrow:'Eyebrow',q:'Question',sub:'Subtitle',lead:'Lead',name:'Name',tags:'Tags',a:'Challenge',b:'Idea',c:'Evidence'};
function openEd(id){edId=id;tplId=null;tplNew=false;$('#edReset').hidden=false;$('#edSave').textContent='Save';var s=byId[id],d=fillD(s,eff(s)),f=$('#edFields');f.innerHTML='';if(s.type==='cover'){if(client)d.client=client;d.date=dateS||todayStr()}$('#edTitle').textContent='Edit ('+lang.toUpperCase()+'): '+sName(base(s));
  leaves(base(s),'',[]).forEach(function(l){var v=(function(){var c=d;l[0].split('.').forEach(function(k){c=c&&c[k]});return c})();
    var w=document.createElement('label');w.innerHTML='<span>'+(EDL[l[0]]||l[0].replace(/\./g,' › '))+'</span>';
    var i=document.createElement(v.length>60?'textarea':'input');i.value=v;i.dataset.path=l[0];i.dataset.orig=l[1];if(i.tagName==='TEXTAREA')i.rows=Math.min(6,Math.ceil(v.length/60));w.appendChild(i);f.appendChild(w)});
  $('#editor').hidden=false}
function closeEd(){var drop=tplNew&&tplId;$('#editor').hidden=true;edId=null;tplId=null;tplNew=false;$('#edReset').hidden=false;$('#edSave').textContent='Save';
  /* slide novo cancelado sem nada preenchido: some */
  if(drop){var c=custom.find(function(x){return x.id===drop});if(c&&!c.img&&!c.url&&!(c.pt&&(c.pt.title||c.pt.body)))delCustom(drop)}}
$('#edSave').onclick=function(){if(tplId){saveTpl();return}var e={},isCov=byId[edId]&&byId[edId].type==='cover';$$('#edFields [data-path]').forEach(function(i){var pth=i.dataset.path;if(isCov&&pth==='client'){client=(i.value.trim()&&i.value!==i.dataset.orig)?i.value.trim():null;store.set('client',client);return}if(isCov&&pth==='date'){dateS=(i.value.trim()&&i.value!==todayStr())?i.value.trim():null;store.set('date',dateS);return}if((FIELDS[edId]||[]).indexOf(pth)>=0){var fv=i.value.trim();fills[edId]=fills[edId]||{};if(fv&&fv!==i.dataset.orig)fills[edId][pth]=fv;else delete fills[edId][pth];return}if(i.value!==i.dataset.orig)e[pth]=i.value});store.set('fills',fills);
  if(Object.keys(e).length)edits[edId]=e;else delete edits[edId];store.set(ek(),edits);sbSave();closeEd();commit()};
$('#edReset').onclick=function(){if(byId[edId]&&byId[edId].type==='cover'){client=null;dateS=null;store.set('client',null);store.set('date',null)}delete fills[edId];store.set('fills',fills);delete edits[edId];store.set(ek(),edits);sbSave();closeEd();commit()};
$('#edCancel').onclick=closeEd;
/* visão geral: reordenar e ocultar */
function openOv(){renderOv();$('#overview').hidden=false}
function closeOv(){$('#overview').hidden=true}
function cardName(s){var t=s.custom?cLabel(custom.find(function(c){return c.id===s.id})||{tpl:s.type.slice(4)}):sName(eff(s));t=String(t).trim();return t.charAt(0).toUpperCase()+t.slice(1)}
function renderOv(){
  var g=$('#ovGrid');g.innerHTML='';var ids=getOrder(),dragId=null;
  ids.forEach(function(id,i){var s=byId[id],child=!!s.parent,unit=s.parent||id,off=isHidden(id),d=document.createElement('div');
    d.className='ov'+(child?' ka':'')+(s.custom?' cu':'')+(off?' off':'')+(list[cur]&&list[cur].id===id?' cur':'');d.draggable=!child;d.dataset.id=id;
    var m=null;if(s.custom){var c=custom.find(function(x){return x.id===id})||{};m=c.img||(c.url&&window.LX.ytId(c.url)?'https://i.ytimg.com/vi/'+window.LX.ytId(c.url)+'/hqdefault.jpg':null)}
    else(function f(o){if(m)return;if(o&&o.poster)m=o.poster;else if(o&&o.img)m=o.img;else if(o&&typeof o==='object')Object.keys(o).forEach(function(k){f(o[k])})})(s);
    var acts=(child?'':'<button class="eye" title="Show or hide'+(all.some(function(x){return x.parent===id})?' (with its Key aspects)':'')+'">'+(off?'Show':'Hide')+'</button>')
      +(s.custom?'<button class="dup" title="Duplicate this slide">Duplicate</button><button class="del" title="Delete this slide">Delete</button>':'')+'<button class="ed" title="Edit texts">Edit</button>';
    d.innerHTML=(m?'<img src="'+nEsc(m)+'" alt="">':'')+'<span class="n">'+pad(i+1)+'</span><div class="acts">'+acts+'</div><div class="ty">'+(child?'key aspects':s.custom?'template · '+TPL[s.type.slice(4)].name:s.type)+'</div><div class="t">'+nEsc(cardName(s))+'</div>'
      +(child?'':'<button class="ov-add" title="Add a slide here">+</button>');
    d.addEventListener('click',function(e){var t=e.target;
      if(t.classList.contains('ov-add')){e.stopPropagation();openPick(t,unit);return}
      if(t.classList.contains('ed')){s.custom?openTpl(id):openEd(id);return}
      if(t.classList.contains('dup')){dupCustom(id);return}
      if(t.classList.contains('del')){if(t.dataset.sure){delCustom(id)}else{t.dataset.sure=1;t.textContent='Confirm delete';t.classList.add('sure');setTimeout(function(){if(t.isConnected){delete t.dataset.sure;t.textContent='Delete';t.classList.remove('sure')}},3000)}return}
      if(t.classList.contains('eye')){var h=hidden.indexOf(id);h>=0?hidden.splice(h,1):hidden.push(id);store.set('hidden',hidden);store.set('known',baseIds());hiddenDefault=false;sbSave();commit();return}
      closeOv();if(isHidden(id))return;var at=list.findIndex(function(x){return x.id===id});go(at,true)});
    if(!child){d.addEventListener('dragstart',function(e){dragId=id;d.classList.add('dragging');e.dataTransfer.setData('text/plain',id)});
      d.addEventListener('dragend',function(){d.classList.remove('dragging')})}
    d.addEventListener('dragover',function(e){e.preventDefault();d.classList.add('over')});d.addEventListener('dragleave',function(){d.classList.remove('over')});
    d.addEventListener('drop',function(e){e.preventDefault();d.classList.remove('over');var from=getBaseOrder(),a=from.indexOf(dragId),b=from.indexOf(unit);if(a<0||b<0||a===b)return;from.splice(b,0,from.splice(a,1)[0]);order=from;store.set('order',order);sbSave();commit()});
    g.appendChild(d)});
  var end=document.createElement('button');end.className='ov ov-end';end.type='button';end.innerHTML='<span>+</span>Add a slide at the end';end.onclick=function(e){e.stopPropagation();openPick(end,null)};g.appendChild(end);
}
/* escolha de template: o "+" entre os slides ou o cartão do fim */
function openPick(anchor,before){closePick();var p=document.createElement('div');p.id='tplPick';
  p.innerHTML='<p>Add a slide from a template</p>'+Object.keys(TPL).map(function(k){return '<button type="button" data-t="'+k+'"><i class="tp-'+k+'"></i><b>'+TPL[k].name+'</b><small>'+TPL[k].hint+'</small></button>'}).join('');
  document.body.appendChild(p);var r=anchor.getBoundingClientRect(),w=p.offsetWidth,h=p.offsetHeight;
  p.style.left=Math.max(12,Math.min(innerWidth-w-12,r.left+r.width/2-w/2))+'px';p.style.top=(r.bottom+8+h<innerHeight?r.bottom+8:Math.max(12,r.top-h-8))+'px';
  $$('button',p).forEach(function(b){b.onclick=function(){closePick();addCustom(b.dataset.t,before)}});
  setTimeout(function(){addEventListener('mousedown',pickOut,true)},0)}
function pickOut(e){var p=$('#tplPick');if(p&&!p.contains(e.target))closePick()}
function closePick(){var p=$('#tplPick');if(p)p.remove();removeEventListener('mousedown',pickOut,true)}
function newId(){return 'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function placeBefore(id,before){var o=getBaseOrder().filter(function(x){return x!==id}),at=before?o.indexOf(before):-1;o.splice(at<0?o.length:at,0,id);order=o;store.set('order',order)}
function saveCustom(){store.set('custom',custom);applyCustom();store.set('known',baseIds());sbSave()}
function addCustom(t,before){var c={id:newId(),tpl:t,theme:'dark',pt:{},en:{}};if(t==='topics')c.pt.items=[{},{},{}];
  custom.push(c);applyCustom();placeBefore(c.id,before);saveCustom();commit();openTpl(c.id,true)}
function dupCustom(id){var i=custom.findIndex(function(x){return x.id===id});if(i<0)return;var c=JSON.parse(JSON.stringify(custom[i]));c.id=newId();custom.splice(i+1,0,c);applyCustom();
  var o=getBaseOrder().filter(function(x){return x!==c.id});o.splice(o.indexOf(id)+1,0,c.id);order=o;store.set('order',order);
  if(hidden.indexOf(id)>=0)hidden.push(c.id),store.set('hidden',hidden);saveCustom();commit();toast('Slide duplicated')}
function delCustom(id){custom=custom.filter(function(x){return x.id!==id});if(order)order=order.filter(function(x){return x!==id});hidden=hidden.filter(function(x){return x!==id});
  store.set('order',order);store.set('hidden',hidden);saveCustom();commit();toast('Slide deleted')}

/* editor de template: abre no mesmo painel do editor de textos */
var tplId=null,tplNew=false;
function tf(name,label,max,rows,val,ph){var v=nEsc(val||'');return '<label><span>'+label+(max?' <em class="cnt"></em>':'')+'</span>'+(rows?'<textarea name="'+name+'" rows="'+rows+'"'+(max?' maxlength="'+max+'"':'')+(ph?' placeholder="'+nEsc(ph)+'"':'')+'>'+v+'</textarea>':'<input name="'+name+'" value="'+v+'"'+(max?' maxlength="'+max+'"':'')+(ph?' placeholder="'+nEsc(ph)+'"':'')+'>')+'</label>'}
function tplLang(c,l){var D=c[l]||{},P=c.pt||{},en=l==='en',ph=function(k){return en?(P[k]||''):''},o='<div class="tl-pane" data-l="'+l+'"'+(l==='pt'?'':' hidden')+'>'+(en?'<p class="tl-note">Empty fields use the Portuguese text.</p>':''),t=c.tpl;
  if(t==='text'||t==='topics')o+=tf(l+'.eyebrow','Label (optional)',TLIM.eyebrow,0,D.eyebrow,ph('eyebrow'));
  o+=tf(l+'.title',t==='text'?'Headline':t==='topics'?'Short headline':'Headline (optional)',TLIM.title[t],2,D.title,ph('title'));
  if(t==='image')o+=tf(l+'.caption','Caption (optional)',TLIM.caption,2,D.caption,ph('caption'));
  if(t==='text')o+=tf(l+'.body','Text',TLIM.body,6,D.body,ph('body'));
  if(t==='topics'){var n=Math.max(3,Math.min(5,(P.items||[]).length||3));o+='<div class="tl-items" data-n="'+n+'">';
    for(var i=0;i<5;i++){var it=(D.items||[])[i]||{},pi=(P.items||[])[i]||{};o+='<div class="tl-item" data-i="'+i+'"'+(i<n?'':' hidden')+'><b>0'+(i+1)+'</b>'+tf(l+'.items.'+i+'.t','Topic',TLIM.it,0,it.t,en?pi.t:'')+tf(l+'.items.'+i+'.d','Topic text',TLIM.id,2,it.d,en?pi.d:'')+'</div>'}
    o+='</div>'+(en?'':'<div class="tl-row"><button type="button" class="tl-more">Add topic</button><button type="button" class="tl-less">Remove last topic</button></div>');
    o+=tf(l+'.foot','Short closing text (optional)',TLIM.foot,2,D.foot,ph('foot'))}
  return o+tf(l+'.notes','Speaker notes (optional)',TLIM.notes,3,D.notes,ph('notes'))+'</div>'}
function openTpl(id,isNew){var c=custom.find(function(x){return x.id===id});if(!c)return;tplId=id;tplNew=!!isNew;edId=null;
  var f=$('#edFields'),t=c.tpl;$('#edTitle').textContent=(isNew?'New slide: ':'Edit: ')+TPL[t].name;
  var o='<div class="tl-tabs"><button type="button" data-l="pt" class="on">Portuguese</button><button type="button" data-l="en">English</button></div>';
  if(t==='image')o+='<label><span>Image</span><div class="tl-up"><input name="img" value="'+nEsc(c.img||'')+'" placeholder="URL or upload"><button type="button" class="tl-upb">Upload</button><input type="file" accept="image/*" hidden></div><small>JPEG, PNG or WebP, 1920 x 1080 ideal, up to 10 MB.</small></label>'
    +'<label><span>Image fit</span><select name="fit"><option value="cover"'+(c.fit!=='contain'?' selected':'')+'>Fill the slide (may crop)</option><option value="contain"'+(c.fit==='contain'?' selected':'')+'>Show the whole image</option></select></label>';
  if(t==='video')o+='<label><span>YouTube link</span><input name="url" value="'+nEsc(c.url||'')+'" placeholder="https://www.youtube.com/watch?v=..."><small class="tl-yt"></small></label>';
  o+='<label><span>Background</span><select name="theme">'+[['dark','Dark'],['light','Light'],['orange','Orange']].map(function(x){return '<option value="'+x[0]+'"'+((c.theme||'dark')===x[0]?' selected':'')+'>'+x[1]+'</option>'}).join('')+'</select></label>';
  o+=tplLang(c,'pt')+tplLang(c,'en');f.innerHTML=o;
  $$('.tl-tabs button',f).forEach(function(b){b.onclick=function(){$$('.tl-tabs button',f).forEach(function(x){x.classList.toggle('on',x===b)});$$('.tl-pane',f).forEach(function(p){p.hidden=p.dataset.l!==b.dataset.l})}});
  $$('[maxlength]',f).forEach(function(i){var c=i.closest('label').querySelector('.cnt'),u=function(){if(c){c.textContent=i.value.length+' / '+i.maxLength;c.classList.toggle('near',i.value.length>=i.maxLength*.9)}};i.addEventListener('input',u);u()});
  var setN=function(n){$$('.tl-items',f).forEach(function(w){w.dataset.n=n;$$('.tl-item',w).forEach(function(x){x.hidden=+x.dataset.i>=n})})};
  if($('.tl-more',f)){$('.tl-more',f).onclick=function(){setN(Math.min(5,+$('.tl-items',f).dataset.n+1))};$('.tl-less',f).onclick=function(){setN(Math.max(3,+$('.tl-items',f).dataset.n-1))}}
  var yt=$('[name=url]',f);if(yt){var y=function(){var ok=window.LX.ytId(yt.value);$('.tl-yt',f).textContent=yt.value.trim()?(ok?'Video found.':'This is not a YouTube link.'):'Paste the link of a public or unlisted video.';$('.tl-yt',f).classList.toggle('bad',!!yt.value.trim()&&!ok)};yt.addEventListener('input',y);y()}
  var ub=$('.tl-upb',f);if(ub){var fi=ub.nextElementSibling;ub.onclick=function(){fi.click()};fi.onchange=function(){var file=fi.files[0];if(!file)return;if(file.size>10*1024*1024){toast('Image larger than 10 MB');return}
    ub.textContent='Uploading...';ub.disabled=true;var ext=(file.name.split('.').pop()||'jpg').toLowerCase(),path='slides/'+(pid||'local')+'/'+id+'-'+Date.now()+'.'+ext;
    fetch(SB_URL+'/storage/v1/object/deck/'+path,{method:'POST',headers:{apikey:SB_KEY,Authorization:authHeader(),'Content-Type':file.type,'x-upsert':'true'},body:file}).then(function(r){if(!r.ok)throw new Error(r.status);$('[name=img]',f).value=SB_URL+'/storage/v1/object/public/deck/'+path;toast('Image uploaded')}).catch(function(){toast('Upload failed: sign in again at /admin')}).then(function(){ub.textContent='Upload';ub.disabled=false})}}
  $('#edReset').hidden=true;$('#edSave').textContent='Save slide';$('#editor').hidden=false;var first=$('.tl-pane[data-l="pt"] input,.tl-pane[data-l="pt"] textarea',f);if(first&&t!=='image'&&t!=='video')first.focus()}
function saveTpl(){var c=custom.find(function(x){return x.id===tplId});if(!c){closeEd();return}var f=$('#edFields'),v=function(n){var i=f.querySelector('[name="'+n+'"]');return i?i.value.trim():''};
  var P={},E={},t=c.tpl,n=t==='topics'?+$('.tl-items',f).dataset.n:0;
  ['eyebrow','title','caption','body','foot','notes'].forEach(function(k){var a=v('pt.'+k),b=v('en.'+k);if(a)P[k]=a;if(b)E[k]=b});
  if(t==='topics'){P.items=[];E.items=[];for(var i=0;i<n;i++){P.items.push({t:v('pt.items.'+i+'.t'),d:v('pt.items.'+i+'.d')});E.items.push({t:v('en.items.'+i+'.t'),d:v('en.items.'+i+'.d')})}
    var filled=P.items.filter(function(x){return x.t||x.d}).length;if(filled<3){toast('Fill at least 3 topics in Portuguese');return}}
  if(t==='text'&&!P.title){toast('Fill in the headline in Portuguese');return}
  if(t==='topics'&&!P.title){toast('Fill in the short headline in Portuguese');return}
  if(t==='video'){if(!window.LX.ytId(v('url'))){toast('Paste a YouTube link');return}c.url=v('url')}
  if(t==='image'){if(!v('img')){toast('Add the image');return}c.img=v('img');c.fit=v('fit')||'cover'}
  var wasNew=tplNew;c.theme=v('theme')||'dark';c.pt=P;c.en=E;tplNew=false;saveCustom();closeEd();commit();
  /* slide novo: fecha o menu e mostra o resultado; edição de um existente: continua no menu */
  if(wasNew){closeOv();var at=list.findIndex(function(x){return x.id===c.id});if(at>=0)go(at,true)}}
function commit(){var id=list[cur]&&list[cur].id;build();cur=-1;var at=list.findIndex(function(x){return x.id===id});go(at<0?0:at,true);renderOv();renderNotes()}
$('#ovBack').onclick=closeOv;if($('#ovNotes'))$('#ovNotes').onclick=openNotes;$('#ovClose').onclick=toAdmin;$('#ovReset').onclick=function(){order=null;hidden=DEFH.slice();hiddenDefault=false;store.set('known',baseIds());edits={};store.set('order',null);store.set('hidden',hidden);store.set('edits',{});store.set('edits.en',{});sbSave();commit()};

/* motivo visual: waves | dots | rings (tecla M alterna) */
var MOTIFS=['waves','dots','rings'],motif=store.get('motif','waves'),mx=.5,my=.5;
addEventListener('mousemove',function(e){mx=e.clientX/innerWidth;my=e.clientY/innerHeight});
addEventListener('keydown',function(e){if(e.target.closest&&e.target.closest('input,textarea,select'))return;if(e.key==='m'||e.key==='M'){motif=MOTIFS[(MOTIFS.indexOf(motif)+1)%MOTIFS.length];store.set('motif',motif)}});
var T0=performance.now();
function draw(c,t){
  var S=+c.dataset.s,sc=Math.min(2,(+stage.dataset.s||1)*(devicePixelRatio||1)),W=Math.round(S*sc);
  if(c.width!==W){c.width=W;c.height=W}
  var g=c.getContext('2d');g.setTransform(sc,0,0,sc,0,0);g.clearRect(0,0,S,S);
  g.strokeStyle=g.fillStyle=getComputedStyle(c).color;var cx=S/2,cy=S/2;
  if(motif==='waves'){
    var N=54,gap=S/N*.9,y0=S*.05;g.lineWidth=2;
    for(var i=0;i<N;i++){g.beginPath();
      for(var x=0;x<=S;x+=10){
        var env=.55+.45*Math.sin(x*.0042+t*.35+(mx-.5)*1.5);
        var y=y0+i*gap+(Math.sin(x*.0065+t*.55+i*.11)*S*.085+Math.sin(x*.0135-t*.4+i*.07)*S*.025)*env+Math.sin(i*.2+t*.3)*S*.02;
        x?g.lineTo(x,y):g.moveTo(x,y)}
      g.globalAlpha=.55+.45*Math.abs(Math.sin(i*.31+t*.2));g.stroke()}
  }else if(motif==='dots'){
    var step=S/32;
    for(var a=0;a<32;a++)for(var b=0;b<32;b++){var px=a*step+step/2,py=b*step+step/2,d=Math.hypot(px-cx,py-cy);
      var r=(.5+.5*Math.sin(d*.022-t*1.1+Math.sin(px*.01+t*.4)*1.4))*step*.2+.4;
      g.globalAlpha=.8;g.beginPath();g.arc(px,py,r,0,6.2832);g.fill()}
  }else{
    g.lineWidth=2;for(var k=0;k<5;k++){g.beginPath();g.globalAlpha=.9-k*.1;g.arc(cx,cy,S*(.48-k*.075)*(1+.012*Math.sin(t*.8+k)),0,6.2832);g.stroke()}
  }
  g.globalAlpha=1;
}
(function fl(){var t=(performance.now()-T0)/1000;$$('.slide.show .flow').forEach(function(c){draw(c,t)});requestAnimationFrame(fl)})();

/* idioma e tela inicial */
function setLang(l){lang=l;window.LANG=l;store.set('lang',l);edits=store.get(ek(),{});document.documentElement.lang=l==='en'?'en':'pt-BR';NOTES=(l==='en'&&DECK.notesEn)?DECK.notesEn:(DECK.notes||{});var b=$('#ovLang');if(b)b.textContent=l==='en'?'Language: EN':'Language: PT-BR'}
function switchLang(l){setLang(l);commit();toast(l==='en'?'Language: English':'Language: Portuguese (BR)')}
var st=$('#start');
var stT=null;
function begin(l){if(l&&l!==lang)setLang(l);closeOv();closeEd();build();cur=-1;go(0,true);st.classList.add('out');clearTimeout(stT);stT=setTimeout(function(){st.hidden=true},1000)}
/* Esc do cliente (sem login): volta para a tela de abertura, onde escolhe o idioma e dá play */
function toStart(){clearTimeout(stT);closeOv();closeEd();
  $$('#slides video').forEach(function(v){try{v.pause()}catch(e){}});$$('#slides iframe[data-yt]').forEach(function(f){f.removeAttribute('src')});
  st.hidden=false;void st.offsetWidth;st.classList.remove('out')}
$$('#start [data-lang]').forEach(function(b){b.addEventListener('click',function(e){e.stopPropagation();begin(b.dataset.lang)})});
$('#startPlay').addEventListener('click',function(){begin(lang)});
$('#startPlay').addEventListener('mouseenter',function(){var v=$('#startPlay video');if(v&&!v.src){v.src=v.dataset.src}if(v){var p=v.play();if(p&&p.catch)p.catch(function(){})}});
$('#startPlay').addEventListener('mouseleave',function(){var v=$('#startPlay video');if(v)try{v.pause()}catch(e){}});
setLang(lang);
$('#ovLang').onclick=function(){switchLang(lang==='en'?'pt':'en')};
addEventListener('keydown',function(e){if(st.hidden||st.classList.contains('out'))return;e.stopImmediatePropagation();var k=e.key;if((k==='Escape'||k==='g'||k==='G')&&canEdit){openMenu();return}if(k==='Enter'||k===' ')begin(lang);else if(k==='p'||k==='P')begin('pt');else if(k==='e'||k==='E')begin('en')},true);
addEventListener('keydown',function(e){if(e.target.closest&&e.target.closest('input,textarea,select'))return;if(e.key==='l'||e.key==='L')switchLang(lang==='en'?'pt':'en')});
var casesP=fetch(SB_URL+'/rest/v1/deck_cases?published=eq.true&order=order_index.asc&select=*',{headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY},cache:'no-store'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null});
var presP=pid?fetch(SB_URL+'/rest/v1/presentations?slug=eq.'+encodeURIComponent(pid)+'&select=id,slide_texts&limit=1',{headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY},cache:'no-store'}).then(function(r){return r.ok?r.json():[]}).catch(function(e){console.warn('[pres] load failed',e);return null}):Promise.resolve(null);
function applyPres(rows){if(!rows||!rows[0]){console.warn('[pres] not found',pid);return false}presId=rows[0].id;sbST=rows[0].slide_texts||{};var sv=sbST._state||{},cv=sbST.cover||{},same=sv.ver===(DECK.ver||1),fl={};Object.keys(sbST).forEach(function(sid){if(sid.charAt(0)==='_')return;var f=sbST[sid];if(!f||typeof f!=='object')return;Object.keys(f).forEach(function(k){if(sid==='cover'&&(k==='client'||k==='date'))return;var v=typeof f[k]==='string'?f[k].trim():'';if(v){fl[sid]=fl[sid]||{};fl[sid][k]=v}})});fills=fl;client=('client' in cv)?(String(cv.client||'').trim()||null):(sv.client||null);dateS=('date' in cv)?(String(cv.date||'').trim()||null):(sv.date||null);order=same?(sv.order||null):null;if(same&&sv.hidden){hidden=sv.hidden;hiddenDefault=false;applyUnknown(sv.known||null)}else{hidden=DEFH.slice();hiddenDefault=true}custom=Array.isArray(sv.custom)?sv.custom:[];store.set('custom',custom);applyCustom();var ed=sv.edits||{};store.set('fills',fills);store.set('client',client);store.set('date',dateS);store.set('order',order);store.set('hidden',hidden);store.set('edits',ed);store.set('edits.en',sv.editsEn||{});edits=lang==='en'?(sv.editsEn||{}):ed;return true}
Promise.all([casesP,presP]).then(function(res){
  if(res[0]&&res[0].length)rebuildAll(res[0]);else if(res[0])console.warn('[deck] no published cases, using built-in copy');
  var applied=res[1]?applyPres(res[1]):false;
  if(!applied){if(hiddenDefault)hidden=DEFH.slice();else applyUnknown(store.get('known',null))}
  commit()});
build();
var h=parseInt(location.hash.slice(1),10);go(isNaN(h)?0:h-1,true);
(function(){var b=document.createElement('button');b.id='slidesBtn';b.type='button';b.title='Slides menu (G)';b.textContent='Slides';b.addEventListener('click',function(e){e.stopPropagation();openMenu()});document.body.appendChild(b)})();
refreshAuth().then(function(s){setEditor(s);if(s&&q.get('menu')!==null){openMenu();try{history.replaceState(null,'',location.pathname+location.search.replace(/[?&]menu(=[^&]*)?/,'').replace(/^&/,'?')+location.hash)}catch(e){}}});
if(q.get('play')!==null)begin(q.get('play')==='en'?'en':(q.get('play')==='pt'?'pt':lang));
window.__pres={canEdit:function(){return canEdit},notes:openNotes,state:function(){return {pid:pid,presId:presId,client:client,hidden:hidden,fills:fills}},go:go,list:function(){return list},count:function(){return list.length}};
})();

(function(){var b=document.getElementById('stFs');if(!b)return;b.addEventListener('click',function(ev){ev.stopPropagation();if(document.fullscreenElement)document.exitFullscreen();else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen()});document.addEventListener('fullscreenchange',function(){var sp=b.querySelector('span');if(sp)sp.textContent=document.fullscreenElement?'Exit full screen':'Full screen'})})();
