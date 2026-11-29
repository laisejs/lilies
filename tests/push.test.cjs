const {test}=require('node:test');const assert=require('node:assert/strict');const {resolveEvent,gate,deliver,opted}=require('../lib/push-engine.cjs');
const now=Date.now();const snap=(data,stamp=now)=>({exists:!!data,data:()=>data,createTime:{toMillis:()=>stamp},updateTime:{toMillis:()=>stamp}});
const records={'mensagens/m':snap({uid:'u'}),'liliesReplies/r':snap({uid:'u',postId:'p'}),'liliesPosts/p':snap({uid:'v'}),'filmes/f':snap({tags:['Series']}),'liliesClubs/2026-11':snap({updatedBy:'u'}),'sugestoes/s':snap({sugeridoUid:'v',isEdit:true,filmeId:'f'})};
const db={collection:c=>({doc:i=>({get:async()=>records[c+'/'+i]||snap(null)})})};
test('validates owner and freshness',async()=>{assert.equal((await resolveEvent(db,{uid:'u'},{kind:'chat',id:'m'},now,false)).kind,'chat');await assert.rejects(resolveEvent(db,{uid:'v'},{kind:'chat',id:'m'},now,false),{status:403});await assert.rejects(resolveEvent(db,{uid:'u'},{kind:'chat',id:'m'},now+180000,false),{status:409});});
test('targets actual post author, not arbitrary recipient',async()=>{assert.equal((await resolveEvent(db,{uid:'u'},{kind:'reply',id:'r',target:'evil'},now,false)).target,'v');});
test('admin and catalog category',async()=>{await assert.rejects(resolveEvent(db,{uid:'u'},{kind:'catalog',id:'f'},now,false),{status:403});assert.equal((await resolveEvent(db,{uid:'u'},{kind:'catalog',id:'f'},now,true)).kind,'series');assert.equal((await resolveEvent(db,{uid:'u'},{kind:'approval',id:'s',titleId:'f'},now,true)).target,'v');});
test('limits and deduplicates events',async()=>{let stored;const fake={collection:()=>({doc:()=>({})}),runTransaction:fn=>fn({get:async()=>({data:()=>stored}),set:(_,data)=>stored=data})};const event={kind:'chat',eventId:'x'};assert.equal(await gate(fake,event,'u',now),true);assert.equal(await gate(fake,event,'u',now+70000),false);assert.equal(await gate(fake,{...event,eventId:'y'},'u',now+1000),false);assert.equal(await gate(fake,{...event,eventId:'z'},'u',now+70000),true);});
test('delivers only enabled devices and skips sender',async()=>{const subscription=(uid,k,enabled)=>({exists:true,data:()=>({token:k.repeat(20),prefs:{chat:enabled},updatedAt:now}),ref:{parent:{parent:{id:uid}}}});const docs=[subscription('u','a',true),subscription('v','b',true),subscription('w','c',false)];let sent;const result=await deliver({collectionGroup:()=>({limit:()=>({get:async()=>({docs})})})},{sendEach:async m=>{sent=m;return {successCount:m.length,failureCount:0,responses:m.map(()=>({success:true}))};}},{kind:'chat',sender:'u',eventId:'event'},now);assert.equal(result.sent,1);assert.equal(sent[0].data.uid,'v');assert.equal(sent[0].data.kind,'chat');assert.equal(opted({admin:true},'book'),true);});
const {announcementEvent,publishAnnouncement}=require('../lib/push-engine.cjs');
require('../push-common.js');const P=globalThis.LiliesPush;
test('server derives post and title destinations from actual database documents',async()=>{
 const r=await resolveEvent(db,{uid:'u'},{kind:'reply',id:'r',refId:'fake',destination:'title'},now,false);assert.equal(r.destination,'post');assert.equal(r.refId,'p');
 const f=await resolveEvent(db,{uid:'u'},{kind:'catalog',id:'f'},now,true);assert.equal(f.destination,'title');assert.equal(f.refId,'f');
 const a=await resolveEvent(db,{uid:'u'},{kind:'approval',id:'s',titleId:'f'},now,true);assert.equal(a.refId,'f');assert.equal(a.destination,'title');
 const c=await resolveEvent(db,{uid:'u'},{kind:'club',id:'2026-11'},now,true);assert.equal(c.destination,'club');assert.equal(c.refId,'2026-11');
 records['liliesClubMessages/c']=snap({uid:'u',month:'2026-11',episode:'2'});const room=await resolveEvent(db,{uid:'u'},{kind:'clubChat',id:'c'},now,false);assert.equal(room.refId,'2026-11');assert.equal(room.episode,'2');
});
test('routes are internal and round trip through notification and URL',()=>{
 const base='https://example.invalid/',p={kind:'reply',destination:'post',refId:'p_1',uid:'u',eventId:'e'};
 assert.deepEqual(P.fromURL(P.href(P.options(p,'icon').data,base)),P.route(p));
 assert.equal(P.route(p).showReplies,true);assert.equal(P.route({destination:'https://evil.invalid',refId:'abc'}),null);
 assert.equal(P.route({destination:'title',refId:'../bad'}),null);assert.equal(P.route({destination:'club',refId:'2026-99'}),null);
 assert.equal(P.fromURL(P.href({kind:'like'},base)),null);assert.equal(P.fromURL(P.href({destination:'club',refId:'2026-11',episode:'2'},base)).episode,'2');
});
test('announcement requires administrator and bounded plain text',()=>{
 const data={id:'a1',title:' Atualização V7 ',message:'Novidades!'};assert.throws(()=>announcementEvent({uid:'x'},data,false),{status:403});
 assert.throws(()=>announcementEvent({uid:'x'},{...data,message:'x'.repeat(3001)},true),{status:400});
 const a=announcementEvent({uid:'x'},data,true);assert.equal(a.title,'Atualização V7');assert.equal(a.refId,'a1');assert.equal(a.destination,'announcement');
});
test('manual announcement persists before push, deduplicates and honors explicit opt-in',async()=>{
 let stored,gateDoc,sent;const item=(uid,enabled)=>({exists:true,data:()=>({token:uid.repeat(20),prefs:{announcement:enabled},updatedAt:now}),ref:{parent:{parent:{id:uid}}}});
 const fake={collection:c=>({doc:()=>c==='liliesAnnouncements'?{get:async()=>({exists:!!stored}),create:async data=>{stored=data;}}:{}}),runTransaction:fn=>fn({get:async()=>({data:()=>gateDoc}),set:(_,data)=>gateDoc=data}),collectionGroup:()=>({limit:()=>({get:async()=>({docs:[item('a',true),item('b',false)]})})})};
 const messaging={sendEach:async messages=>{assert.ok(stored);sent=messages;return {successCount:messages.length,failureCount:0,responses:messages.map(()=>({success:true}))}}};
 const input={id:'a1',title:'ATUALIZAÇÃO V7',message:'O texto completo.'};const result=await publishAnnouncement(fake,messaging,{uid:'admin'},input,now,true);assert.equal(result.published,true);assert.equal(result.sent,1);assert.equal(stored.message,input.message);assert.equal(sent[0].data.title,input.title);assert.equal(sent[0].data.refId,'a1');assert.equal(sent[0].data.message,undefined);await assert.rejects(publishAnnouncement(fake,messaging,{uid:'admin'},input,now,true),{status:409});
});
