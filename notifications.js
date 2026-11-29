/* Notification center, independent of the catalog UI. */
(function(){
 const $=id=>document.getElementById(id); const P=window.LiliesPush;
 window.LiliesNoticeCenter=function({uid,preview=false,test,openNotice,openAnnouncements}){
  const bell=$('notification-bell'),panel=$('notification-panel'),list=$('notification-list'),badge=$('notification-count');let generation=0;
  const demo=[{kind:'club',time:Date.now()-3600000,read:false},{kind:'reply',time:Date.now()-86400000,read:true}];
  async function draw(){const n=++generation,u=uid();if(!u&&!preview){badge.hidden=true;list.textContent='Entre para consultar os avisos.';return;}try{const rows=preview?demo:await P.list(u);if(n!==generation)return;const count=rows.filter(x=>!x.read).length;badge.hidden=!count;badge.textContent=count>9?'9+':String(count);list.replaceChildren();if(!rows.length){const el=document.createElement('p');el.className='notice-empty';el.textContent='Nenhuma notificação recebida neste aparelho.';list.append(el);}for(const item of rows){const el=document.createElement('article');el.className='notice-item'+(!item.read?' unread':'');const dot=document.createElement('span');dot.className='notice-dot';const content=document.createElement('div'),title=document.createElement('strong'),time=document.createElement('small');title.textContent=P.text(item);time.textContent=new Date(item.time).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});content.append(title,time);el.append(dot,content);if(P.route(item)&&openNotice){el.setAttribute('role','button');el.tabIndex=0;el.classList.add('notice-link');const arrow=document.createElement('span');arrow.textContent='›';arrow.className='notice-arrow';el.append(arrow);const click=async()=>{if(preview)item.read=true;else if(uid())await P.readOne(uid(),item.key).catch(()=>{});close();draw();await openNotice(item);};el.onclick=click;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();click();}};}list.append(el);}}catch(e){list.textContent='Histórico indisponível neste navegador.';badge.hidden=true;}}
  function close(){panel.hidden=true;bell.setAttribute('aria-expanded','false');}
  bell.addEventListener('click',()=>{if(!panel.hidden){close();return;}panel.hidden=false;bell.setAttribute('aria-expanded','true');draw();});
  $('notification-close').onclick=close;
  $('notification-announcements').onclick=()=>{close();if(openAnnouncements)openAnnouncements();else if(preview)alert('Histórico de avisos disponível no site publicado.');};
  $('notification-settings').onclick=()=>{close();$('settings-btn').click();};
  $('notification-read').onclick=async()=>{if(preview)demo.forEach(x=>x.read=true);else if(uid())await P.mark(uid()).catch(()=>{});draw();};
  $('notification-clear').onclick=async()=>{if(preview)demo.splice(0);else if(uid())await P.mark(uid(),true).catch(()=>{});draw();};
  $('push-test').onclick=async()=>{const b=$('push-test');b.disabled=true;try{if(preview){demo.unshift({kind:'test',time:Date.now(),read:false});$('push-status').textContent='Teste simulado. Nenhum aviso real foi enviado.';draw();}else await test();}finally{b.disabled=false;}};
  document.addEventListener('click',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!bell.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();bell.focus();}});
  window.addEventListener('focus',draw);document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw();});navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='lilies-notice')draw();});
  draw();return {draw,close};
 };
})();
