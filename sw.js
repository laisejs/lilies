/* Lilies service worker · Atualize o nome do cache a cada nova publicação. */
const CACHE = 'lilies-studio-v7.4';
const FILES = ['./', './index.html', './style.css', './app.js', './install.js', './push-common.js', './notifications.js', './navigation.js', './chat-replies.js', './community.js', './community.css', './icons.js', './manifest.json', './assets/lily-mark.svg', './assets/poster-placeholder.svg', './assets/avatar.svg', './assets/flag-none.svg', './assets/flag-lesbian.svg', './assets/flag-bi.svg', './assets/flag-pan.svg', './lesbica.png', './bi.png', './pan.png', './assets/lily-icon-192.png', './assets/lily-icon-512.png'];
const VERSIONED = ['./push-common.js?v=7.4', './notifications.js?v=7.4', './navigation.js?v=7.4', './chat-replies.js?v=7.4', './style.css?v=7.4', './community.css?v=7.4', './community.js?v=7.4', './app.js?v=7.4', './icons.js?v=7.4', './assets/lily-mark.svg?v=7.4', './assets/lily-icon-192.png?v=7.4', './manifest.json?v=7.4'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...FILES,...VERSIONED])));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name.startsWith('lilies-') && name !== CACHE).map(name => caches.delete(name)))));
  self.clients.claim();
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // Firebase e imagens remotas usam rede direta.
  if (url.pathname.includes('/__/auth/') || url.pathname.startsWith('/.netlify/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    if (response.ok && response.type === 'basic') caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
    return response;
  })));
});

// O listener de clique deve ser instalado antes do SDK FCM.
self.addEventListener('notificationclick', event => {
  if (!event.notification.data?.liliesPush) return;
  event.notification.close();
  event.waitUntil((async () => {
    const d=event.notification.data;if(d.uid&&d.eventId)await self.LiliesPush?.readOne(d.uid,d.uid+':'+d.eventId).catch(()=>{});
    const home = self.LiliesPush?.href(event.notification.data,self.registration.scope)||new URL('index.html', self.registration.scope).href;
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing = windows.find(c=>c.url.startsWith(self.registration.scope));
    if(existing){try{
      // Se o aplicativo já estiver aberto, entrega a rota sem recarregar. Clientes antigos usam o fallback.
      const accepted=await new Promise(resolve=>{const channel=new MessageChannel();const timeout=setTimeout(()=>{channel.port1.close();resolve(false);},800);channel.port1.onmessage=e=>{clearTimeout(timeout);channel.port1.close();resolve(e.data==='ok');};try{existing.postMessage({type:'lilies-open-notice',url:home},[channel.port2]);}catch{clearTimeout(timeout);channel.port1.close();resolve(false);}});
      if(accepted)return existing.focus();const navigated=await existing.navigate(home);if(navigated)return navigated.focus();
    }catch(e){console.warn('Navegação do aviso:',e);}}
    return self.clients.openWindow(home);
  })());
});
try {
  importScripts('./push-common.js?v=7.4');
  importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js','https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');
  firebase.initializeApp({apiKey:'AIzaSyAb2eewnWnHU3xN3Pxio-Hy55SDz_W3zfI',authDomain:'saficos-b5494.firebaseapp.com',projectId:'saficos-b5494',storageBucket:'saficos-b5494.appspot.com',messagingSenderId:'706719668164',appId:'1:706719668164:web:265bbd08b6ad395dbf7691'});
  firebase.messaging().onBackgroundMessage(async payload=>{
    const d=payload.data||{};if(!self.LiliesPush.messages[d.kind]||!d.uid||!d.eventId)return;
    let fresh=true;try{fresh=await self.LiliesPush.record(d);}catch(e){console.warn('Histórico indisponível',e);}
    if(!fresh)return;
    await self.registration.showNotification(self.LiliesPush.heading(d),self.LiliesPush.options(d,new URL('assets/lily-icon-192.png',self.registration.scope).href));
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});clients.forEach(c=>c.postMessage({type:'lilies-notice'}));
  });
} catch(error) { console.warn('[Lilies] Firebase push não carregou:',error); }
