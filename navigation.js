/* Histórico de navegação do Lilies: dados de UI, nunca credenciais. */
(function(){
 'use strict';
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const signature=r=>JSON.stringify({page:r.page,layers:r.layers});
 const persistable=r=>({...r,layers:r.layers.filter(x=>['title','chat','announcement'].includes(x.kind)||(x.kind==='search'&&r.page.view==='grid'&&r.page.search))});
 window.LiliesNavigation=function(api){
  let uid='',epoch='',entry=null,enabled=false,restoring=false,queued=false,waitingBack=false,desired=null,scrollTimer=0,observer=null,started=0;
  const key=()=>`lilies_nav_v73:${uid}`;
  const save=()=>{if(!enabled||!entry)return;try{localStorage.setItem(key(),JSON.stringify(persistable(entry.route)));}catch{}};
  const write=(mode,e)=>{try{history[mode+'State']({...history.state,liliesNav:e},'');return true;}catch(err){console.warn('Lilies histórico:',err);return false;}};
  const make=(route,depth,parent)=>({uid,epoch,depth,parent,route});
  const rememberScroll=()=>{if(!enabled||restoring||waitingBack||!entry)return;const now=api.capture();if(signature(now)!==signature(entry.route))return;entry={...entry,route:now};write('replace',entry);save();};
  function schedule(){if(!enabled||restoring||queued||waitingBack)return;queued=true;setTimeout(()=>{queued=false;commit();},0);}
  function commit(){if(!enabled||restoring||waitingBack||!entry)return;const route=api.capture(),old=entry.route;if(signature(route)===signature(old))return;
   const samePage=equal(route.page,old.page);
   const removed=route.layers.length<old.layers.length&&route.layers.every((l,i)=>equal(l,old.layers[i]));
   // Fechar um painel com X consome a entrada criada ao abri-lo, sem reabrir no próximo Voltar.
   if(samePage&&removed&&entry.depth>0&&entry.parent===signature(route)){waitingBack=true;history.back();return;}
   // Menu/central fechados ao navegar: substitui a entrada temporária, preservando a página anterior.
   const transient=old.layers.length>0&&!['title','chat','announcement'].includes(old.layers.at(-1).kind);
   const replacedLayer=(removed&&samePage)||(transient&&(!samePage||!old.layers.every((l,i)=>equal(l,route.layers[i]))));
   // Digitar na busca não cria uma entrada para cada letra.
   const typing=old.page.view==='grid'&&route.page.view==='grid'&&equal({...old.page,search:''},{...route.page,search:''})&&equal(old.layers,route.layers);
   if((replacedLayer||typing)&&entry.depth>0){entry=make(route,entry.depth,entry.parent);write('replace',entry);}
   else {const next=make(route,entry.depth+1,signature(old));if(write('push',next))entry=next;else{entry={...entry,route};write('replace',entry);}}
   save();
  }
  async function apply(target){const run=started;restoring=true;try{await api.restore(target.route,()=>enabled&&started===run);}catch(e){console.warn('Lilies restauração:',e);}finally{if(started===run){restoring=false;if(enabled){entry={...target,route:api.capture()};if(!desired){write('replace',entry);save();}}}}}
  async function drain(){if(restoring)return;while(desired&&enabled){const next=desired;desired=null;await apply(next);}}
  function onPop(e){waitingBack=false;if(!enabled)return;const next=e.state?.liliesNav;if(!next||next.uid!==uid||next.epoch!==epoch){desired=make(api.home(),0,null);}else desired=next;void drain();}
  addEventListener('popstate',onPop);
  addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(rememberScroll,150);},{passive:true,capture:true});
  addEventListener('pagehide',()=>{commit();rememberScroll();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberScroll();});
  document.addEventListener('click',rememberScroll,true);
  document.addEventListener('click',schedule);document.addEventListener('input',schedule);document.addEventListener('change',schedule);document.addEventListener('close',schedule,true);
  async function start(account,{ignoreSaved=false}={}){stop(false);uid=account;started++;enabled=true;const old=history.state?.liliesNav;let saved=null;
   try{if(!ignoreSaved)saved=JSON.parse(localStorage.getItem(key())||'null');}catch{}
   const home=api.home();
   if(old?.uid===uid&&old.epoch&&old.route&&!ignoreSaved){epoch=old.epoch;entry=old;await apply({...old,route:persistable(old.route)});}
   else {epoch=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();entry=make(home,0,null);write('replace',entry);if(saved?.page&&Array.isArray(saved.layers)&&signature(saved)!==signature(home)){const next=make(saved,1,signature(home));if(write('push',next)){entry=next;await apply(next);}}else if(saved?.page){await apply(make(saved,0,null));}}
   if(!enabled)return;
   // Observar somente mudanças que podem abrir telas; renderizações não geram entradas duplicadas.
   observer=new MutationObserver(schedule);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','open']});
   save();
   try{history.scrollRestoration='manual';}catch{}
  }
  function stop(clear=true){started++;observer?.disconnect();observer=null;clearTimeout(scrollTimer);if(clear&&uid){try{localStorage.removeItem(key());}catch{}}enabled=false;restoring=false;waitingBack=false;desired=null;entry=null;uid='';}
  return {start,stop,schedule,rememberScroll};
 };
})();
