/* Lilies V7.4: referências de mensagens e avaliações. Não faz consultas extras. */
(function(root){
  'use strict';
  const E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rating=value=>Math.max(0,Math.min(5,Math.round(Number(value)||0)));
  const commentRating=(comment,fallback)=>rating(comment?.rating??fallback);
  const excerpt=m=>m.imagem?'Sticker':String(m.texto??m.text??'Mensagem').replace(/\s+/g,' ').trim().slice(0,180)||'Mensagem';
  const person=m=>String(m.nome||'Anônimo').slice(0,120);
  const find=(rows,id)=>rows.find(m=>m.id===id);
  const quote=(m,rows)=>{if(typeof m.replyTo!=='string'||!m.replyTo)return '';const original=find(rows,m.replyTo);return `<button type="button" class="chat-reply-quote" data-reply-jump="${E(m.replyTo)}" ${original?'':'disabled'}><strong>${original?E(person(original)):'Mensagem indisponível'}</strong><span>${original?E(excerpt(original)):'A mensagem original foi excluída ou não está nesta sala.'}</span></button>`;};
  const button=()=>'<button type="button" class="chat-reply-action" data-reply-action aria-label="Responder mensagem" title="Responder"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6-6 6 6 6M3 12h10a7 7 0 0 1 7 7"/></svg></button>';
  function bind(container,composer,getRows){
    const preview=document.createElement('div');preview.className='chat-reply-preview';preview.hidden=true;
    preview.innerHTML='<div class="chat-reply-preview-copy" aria-live="polite"><strong></strong><span></span></div><button type="button" class="chat-reply-cancel" aria-label="Cancelar resposta" title="Cancelar resposta">×</button>';
    composer.before(preview);let target='',gesture=null,suppress=0;
    const rowFor=id=>Array.from(container.querySelectorAll('[data-chat-id]')).find(el=>el.dataset.chatId===id);
    const paint=()=>{const m=find(getRows(),target);if(!m)target='';preview.hidden=!m;preview.querySelector('strong').textContent=m?'Respondendo a '+person(m):'';preview.querySelector('span').textContent=m?excerpt(m):'';};
    const select=id=>{if(find(getRows(),id)){target=id;paint();}};
    const clear=()=>{target='';paint();};
    const resetGesture=()=>{if(gesture){gesture.bubble.style.transform='';gesture.bubble.classList.remove('reply-swiping');gesture=null;}};
    const cancel=()=>clear();preview.querySelector('button').addEventListener('click',cancel);
    function click(e){if(Date.now()<suppress){e.preventDefault();e.stopImmediatePropagation();return;}const action=e.target.closest('[data-reply-action]');if(action){select(action.closest('[data-chat-id]')?.dataset.chatId);return;}const jump=e.target.closest('[data-reply-jump]');if(jump){const row=rowFor(jump.dataset.replyJump);if(row){row.scrollIntoView({block:'center',behavior:'smooth'});row.classList.add('chat-reply-highlight');setTimeout(()=>row.classList.remove('chat-reply-highlight'),1300);}}}
    function down(e){if(e.pointerType!=='touch'&&e.pointerType!=='pen')return;if(!e.isPrimary||e.target.closest('button,a,input,textarea'))return;const row=e.target.closest('[data-chat-id]'),bubble=e.target.closest('.chat-bubble-container');if(!row||!bubble)return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY,row,bubble,active:false,dx:0};}
    function move(e){const g=gesture;if(!g||g.id!==e.pointerId)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(!g.active){if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){resetGesture();return;}if(dx< -12){resetGesture();return;}if(dx<14||dx<Math.abs(dy)*1.35)return;g.active=true;g.bubble.classList.add('reply-swiping');try{g.bubble.setPointerCapture(e.pointerId);}catch{}}
      g.dx=dx;if(e.cancelable)e.preventDefault();g.bubble.style.transform=`translateX(${Math.max(0,Math.min(62,dx*.55))}px)`;
    }
    function up(e){const g=gesture;if(!g||g.id!==e.pointerId)return;const respond=g.active&&g.dx>=58;const id=g.row.dataset.chatId;if(g.active)suppress=Date.now()+350;resetGesture();if(respond)select(id);}
    function interrupted(e){if(gesture?.id===e.pointerId)resetGesture();}
    container.addEventListener('click',click,true);container.addEventListener('pointerdown',down);container.addEventListener('pointermove',move,{passive:false});container.addEventListener('pointerup',up);container.addEventListener('pointercancel',interrupted);container.addEventListener('lostpointercapture',interrupted);
    return {id:()=>find(getRows(),target)?target:'',clear,sent:id=>{if(id&&id===target)clear();},quote:m=>quote(m,getRows()),refresh(){paint();for(const node of container.querySelectorAll('[data-reply-jump]')){const original=find(getRows(),node.dataset.replyJump);node.disabled=!original;node.querySelector('strong').textContent=original?person(original):'Mensagem indisponível';node.querySelector('span').textContent=original?excerpt(original):'A mensagem original foi excluída ou não está nesta sala.';}},destroy(){resetGesture();container.removeEventListener('click',click,true);container.removeEventListener('pointerdown',down);container.removeEventListener('pointermove',move);container.removeEventListener('pointerup',up);container.removeEventListener('pointercancel',interrupted);container.removeEventListener('lostpointercapture',interrupted);preview.remove();}};
  }
  const api={rating,commentRating,quote,button,bind};root.LiliesChatReply=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
