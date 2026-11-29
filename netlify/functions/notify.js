'use strict';
const {initializeApp,cert,getApps}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {getMessaging}=require('firebase-admin/messaging');
const {resolveEvent,gate,deliver,publishAnnouncement}=require('../../lib/push-engine.cjs');
function services(){if(!getApps().length){const key=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'{}');if(key.project_id!=='saficos-b5494')throw Error('Projeto incorreto ou credencial ausente.');initializeApp({credential:cert(key),projectId:key.project_id});}return {auth:getAuth(),db:getFirestore(),messaging:getMessaging()};}
const response=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
exports.handler=async event=>{
 if(event.httpMethod!=='POST')return response(405,{error:'Método inválido.'});
 if(event.isBase64Encoded||!event.body||event.body.length>24000)return response(400,{error:'Corpo inválido.'});
 const header=event.headers?.authorization||event.headers?.Authorization||'';if(!header.startsWith('Bearer '))return response(401,{error:'Entre na conta.'});
 try{const {auth,db,messaging}=services();let user;try{user=await auth.verifyIdToken(header.slice(7));}catch{return response(401,{error:'Sessão inválida.'});}let input;try{input=JSON.parse(event.body);}catch{return response(400,{error:'JSON inválido.'});}if(!input||typeof input!=='object')return response(400,{error:'Evento inválido.'});
 const admins=(process.env.LILIES_ADMIN_UIDS||'').split(',').map(x=>x.trim()).filter(Boolean);const isAdmin=user.admin===true||admins.includes(user.uid);const now=Date.now();if(input.kind==='announcement'){if(!isAdmin)return response(403,{error:'Somente administradores podem publicar avisos.'});try{await auth.verifyIdToken(header.slice(7),true);}catch{return response(401,{error:'Sessão inválida.'});}return response(200,await publishAnnouncement(db,messaging,user,input,now,isAdmin));}const notice=await resolveEvent(db,user,input,now,isAdmin);if(!notice)return response(200,{sent:0});if(!await gate(db,notice,user.uid,now))return response(200,{sent:0,throttled:true});return response(200,await deliver(db,messaging,notice,now));
 }catch(e){console.error('Lilies notify',e.status||500,e.code||'failure');return response(e.status||503,{error:e.status?e.message:'Serviço de envio indisponível. Confira configuração e cotas.'});}
};
