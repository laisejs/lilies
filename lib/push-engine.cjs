'use strict';
const crypto=require('node:crypto');
const kinds=['chat','clubChat','reply','like','film','series','book','club','approval','announcement'];
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const fail=(status,message)=>Object.assign(Error(message),{status});
const fresh=(stamp,now,age=120000)=>Number.isFinite(stamp)&&stamp<=now+1000&&stamp>=now-age;
const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,220}$/.test(id);
function opted(d,k){return d.prefs?d.prefs[k]===true:k==='chat'?d.chat===true:['film','series','book'].includes(k)&&d.admin===true;}
async function resolveEvent(db,user,input,now,isAdmin){
 const {kind,id,titleId}=input; if(!idOK(id))throw fail(400,'Identificador inválido.');
 const uid=user.uid; const ref=(c,i)=>db.collection(c).doc(i);
 const load=async(c,i)=>{if(!idOK(i))throw fail(400,'Referência inválida.');const snap=await ref(c,i).get();if(!snap.exists)throw fail(404,'Evento não encontrado.');return snap;};
 if(kind==='test'){const s=await ref('usuarios',uid).collection('liliesPushSubscriptions').doc(id).get();if(!s.exists)throw fail(404,'Inscrição ausente.');return {kind,target:uid,device:id,eventId:'test-'+digest(uid+id+Math.floor(now/60000))};}
 const col={chat:'mensagens',clubChat:'liliesClubMessages',reply:'liliesReplies',like:'liliesLikes',catalog:'filmes',club:'liliesClubs',approval:'sugestoes'}[kind];if(!col)throw fail(400,'Tipo inválido.');
 if(['catalog','club','approval'].includes(kind)&&!isAdmin)throw fail(403,'Ação administrativa.');
 const s=await load(col,id),d=s.data();let type=kind,target, destination='chat', refId='', episode='';
 if(kind==='approval'){const title=await load('filmes',titleId);if(!fresh(title.updateTime?.toMillis(),now,180000))throw fail(409,'Aprovação fora da janela.');if(d.isEdit&&d.filmeId!==titleId)throw fail(400,'Obra incorreta.');if(!d.isEdit&&d.titulo!==title.data().titulo)throw fail(400,'Obra incorreta.');if(typeof d.sugeridoUid!=='string'||!d.sugeridoUid)return null;target=d.sugeridoUid;destination='title';refId=titleId;}
 else {const stamp=(kind==='club'?s.updateTime:s.createTime)?.toMillis();if(!fresh(stamp,now))throw fail(409,'Evento fora da janela.');if(!['catalog','club'].includes(kind)&&d.uid!==uid)throw fail(403,'Evento de outra conta.');if(kind==='club'&&d.updatedBy!==uid)throw fail(403,'Evento de outra conta.');if(kind==='catalog'){const tags=Array.isArray(d.tags)?d.tags:[];type=tags.includes('Livros')?'book':tags.includes('Series')?'series':'film';destination='title';refId=id;}if(kind==='club'){destination='club';refId=id;}if(kind==='clubChat'){destination='club';refId=d.month;episode=String(d.episode||'all');}if(kind==='reply'||kind==='like'){const post=await load('liliesPosts',d.postId);target=post.data().uid;if(typeof target!=='string'||!target||target===uid)return null;destination='post';refId=d.postId;}}
 return {kind:type,target,sender:uid,destination,refId,episode,eventId:digest(col+'/'+id+(kind==='club'?'/'+s.updateTime.toMillis():''))};
}
async function gate(db,event,uid,now){
 // Bounded per-day state: no unbounded document growth and no paid TTL policy.
 const day=new Date(now).toISOString().slice(0,10),ref=db.collection('liliesPushInternal').doc('v6-'+day);
 const scope=event.kind==='test'?event.target+event.device:event.target||'all';const key=digest(event.kind+':'+scope);
 const interval=event.kind==='announcement'?60000:event.kind==='like'?120000:event.kind==='test'||event.kind==='chat'||event.kind==='clubChat'?60000:15000;
 return db.runTransaction(async tx=>{const snap=await tx.get(ref),old=snap.data()||{},events=old.events||{},last=old.last||{},counts=old.counts||{},actor=digest(uid);if(events[event.eventId]||old.total>=100||(counts[actor]||0)>=35||(last[key]&&now-last[key]<interval))return false;tx.set(ref,{total:(old.total||0)+1,events:{...events,[event.eventId]:true},last:{...last,[key]:now},counts:{...counts,[actor]:(counts[actor]||0)+1}});return true;});
}
async function deliver(db,messaging,event,now){
 const query=event.target?db.collection('usuarios').doc(event.target).collection('liliesPushSubscriptions'):db.collectionGroup('liliesPushSubscriptions');
 const snaps=event.device?[await query.doc(event.device).get()]:(await query.limit(200).get()).docs;
 // Prefer most recent subscription if the same browser token exists under two accounts.
 const tokens=new Map();for(const s of snaps){if(!s.exists)continue;const d=s.data(),uid=s.ref.parent.parent?.id;if(!uid||typeof d.token!=='string'||d.token.length<16||!Number.isFinite(d.updatedAt)||d.updatedAt<now-90*86400000)continue;const prev=tokens.get(d.token);if(!prev||prev.d.updatedAt<d.updatedAt)tokens.set(d.token,{s,d,uid});}
 const selected=[...tokens.values()].filter(x=>x.uid!==event.sender&&(event.kind==='test'||opted(x.d,event.kind)));let sent=0,failed=0;
 for(let i=0;i<selected.length;i+=50){const group=selected.slice(i,i+50);const result=await messaging.sendEach(group.map(x=>({token:x.d.token,data:{kind:event.kind,uid:x.uid,eventId:event.eventId,...(event.destination?{destination:event.destination,refId:event.refId||'',episode:event.episode||''}:{}),...(event.kind==='announcement'?{title:event.title}: {})},webpush:{headers:{TTL:event.kind==='announcement'?'86400':'300',Urgency:'normal'}}})));sent+=result.successCount;failed+=result.failureCount;await Promise.all(result.responses.map(async(r,j)=>{if(!r.success&&['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)){const {s,d}=group[j];await db.runTransaction(async tx=>{const current=await tx.get(s.ref);if(current.data()?.token===d.token)tx.delete(s.ref);});}}));}
 return {sent,failed};
}
function announcementEvent(user,input,isAdmin){
 if(!isAdmin)throw fail(403,'Somente administradores podem publicar avisos.');
 const title=typeof input.title==='string'?input.title.trim():'',body=typeof input.message==='string'?input.message.trim():'';
 if(!idOK(input.id)||!title||title.length>80||!body||body.length>3000)throw fail(400,'Preencha título (até 80 caracteres) e mensagem (até 3000).');
 return {kind:'announcement',destination:'announcement',refId:input.id,eventId:digest('announcement/'+input.id),title,body};
}
async function publishAnnouncement(db,messaging,user,input,now,isAdmin){
 const notice=announcementEvent(user,input,isAdmin);const ref=db.collection('liliesAnnouncements').doc(notice.refId);
 const existing=await ref.get();if(existing.exists)throw fail(409,'Este aviso já foi publicado. Consulte o histórico antes de reenviar.');
 if(!await gate(db,notice,user.uid,now))return {published:false,throttled:true,sent:0};
 await ref.create({title:notice.title,message:notice.body,timestamp:now});
 try{return {published:true,...await deliver(db,messaging,notice,now)};}catch(e){console.error('Lilies announcement delivery',e.code||'failure');return {published:true,deliveryUnknown:true};}
}
module.exports={resolveEvent,gate,deliver,opted,idOK,fresh,kinds,announcementEvent,publishAnnouncement};
