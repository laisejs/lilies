// LILIES · Aplicação principal. O catálogo e os perfis permanecem no Firestore original.
const refreshIcons = () => { if (window.lucide?.createIcons) window.lucide.createIcons(); };
const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeURL = (value, fallback = 'assets/poster-placeholder.svg') => {
  const text = String(value || '').trim();
  if (!text) return fallback;
  if (/^(assets\/[a-zA-Z0-9_.-]+|lesbica\.png|bi\.png|pan\.png)$/.test(text)) return text;
  try {
    const url = new URL(text, window.location.href);
    if (['http:', 'https:'].includes(url.protocol) || (url.protocol === 'blob:' && url.origin === window.location.origin)) return url.href;
  } catch (error) {}
  return fallback;
};
// A foto é redimensionada antes de salvar; a prévia não envia nada a serviços externos.
async function uploadProfilePhoto(file, maxDimension=250) {
  const fail=message=>Object.assign(new Error(message),{userMessage:message});
  if(!file.type.startsWith('image/') || file.size>15*1024*1024) throw fail('Escolha uma imagem de até 15 MB.');
  const objectURL=URL.createObjectURL(file);
  let blob;
  try {
    const image=new Image(); image.src=objectURL; await image.decode();
    const ratio=Math.min(1,maxDimension/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(fail('Não foi possível converter a imagem.')),'image/jpeg',0.8));
  } catch(error){throw fail('Não foi possível abrir a imagem. Tente JPG ou PNG.');} finally {URL.revokeObjectURL(objectURL);}
  const data=new FormData();data.append('image',blob,'perfil.jpg');
  const response=await fetch('https://api.imgbb.com/1/upload?key=94f73147336c8ff2f78902a34bd56c3f',{method:'POST',body:data});
  const result=await response.json();
  if(!response.ok||!result.success||!/^https:\/\//.test(result.data?.url||''))throw fail('Não foi possível enviar ao ImgBB. Tente colar um URL.');
  return result.data.url;
}

const imageAttr = (value, fallback) => escapeHTML(safeURL(value, fallback));
const showError = (error, message = 'Não foi possível concluir a ação.') => {
  console.error('[Lilies]', error);
  if (window.customAlert) window.customAlert(message, 'Ocorreu um erro');
};
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
        import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, collection, getDocs, addDoc, deleteDoc, onSnapshot, query, orderBy, limit, arrayUnion, where, deleteField } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
   import { getMessaging, getToken, deleteToken, onMessage, isSupported as isMessagingSupported } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging.js";

    let isAdmin = false;
    let editingFilmeId = null; // Vai guardar o ID do filme quando formos editar

    const firebaseConfig = {
        apiKey: "AIzaSyAb2eewnWnHU3xN3Pxio-Hy55SDz_W3zfI",
        authDomain: "saficos-b5494.firebaseapp.com",
        projectId: "saficos-b5494",
        storageBucket: "saficos-b5494.appspot.com",
        messagingSenderId: "706719668164",
        appId: "1:706719668164:web:265bbd08b6ad395dbf7691",
        measurementId: "G-SVVS0C0C9V"
    };

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getFirestore(app);
    let messaging = null;
    let messagingListenerReady = false;
    let unsubscribeCatalog = null;
    let uiInitialized = false;

// Push por dispositivo, separado dos perfis públicos.
const pushKey = 'lilies_push_device_v4';
let pushDeviceId = localStorage.getItem(pushKey);
if (!pushDeviceId || !/^[a-zA-Z0-9-]{16,80}$/.test(pushDeviceId)) {
  pushDeviceId = globalThis.crypto?.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), x=>x.toString(16).padStart(2,'0')).join('');
  localStorage.setItem(pushKey,pushDeviceId);
}
const pushKinds=Object.keys(window.LiliesPush.labels);
const emptyPrefs=()=>Object.fromEntries(pushKinds.map(k=>[k,false]));
let pushPrefs=emptyPrefs(),pushRegistered=false,pushBusy=false;
const pushControls=()=>[...document.querySelectorAll('[data-push-kind]')];
const pushStatus=text=>{document.getElementById('push-status').textContent=text;};
const pushRef=uid=>doc(db,'usuarios',uid,'liliesPushSubscriptions',pushDeviceId);
const anyPush=p=>pushKinds.some(k=>p[k]===true);
function paintPush(){for(const el of pushControls()){el.checked=!!pushPrefs[el.dataset.pushKind];el.disabled=pushBusy;}}
function pushError(e){console.warn('[Lilies push]',e);return e?.code==='permission-denied'?'Permissão do Firestore negada. Publique as regras V6.':(e?.message||'Falha ao registrar o aparelho.');}
function readyWorker(){return Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Service worker não ativou. Recarregue a página.')),12000))]);}
async function requestPush(kind,id,extra={}){
 const user=auth.currentUser;if(!user)return null;
 try{const token=await user.getIdToken();const response=await fetch('/.netlify/functions/notify',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({kind,id,...extra}),signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Serviço de envio indisponível ('+response.status+').');return await response.json();}catch(e){console.warn('[Lilies envio]',e.message);if(kind==='test'||kind==='announcement')throw e;return null;}
}
function notifyEvent(kind,id,extra){void requestPush(kind,id,extra);}
const noticeCenter=window.LiliesNoticeCenter({uid:()=>auth.currentUser?.uid,openNotice:openNoticeDestination,openAnnouncements:()=>showAnnouncements(),test:async()=>{try{if(!anyPush(pushPrefs)||!pushRegistered)throw Error('Ative pelo menos uma opção neste aparelho primeiro.');const result=await requestPush('test',pushDeviceId);pushStatus(result?.sent?'Teste enviado. Confira os avisos do navegador.':result?.throttled?'Aguarde um minuto antes de repetir o teste.':'O teste não foi entregue. Confira a inscrição e o servidor.');}catch(e){pushStatus(pushError(e));}}});
async function ativarNotificacoesFCM(prefs,ask=false){
 const uid=auth.currentUser?.uid;if(!uid)throw Error('Entre novamente.');
 if(!anyPush(prefs)){await deleteDoc(pushRef(uid));pushRegistered=false;if(messaging)await deleteToken(messaging).catch(()=>{});return;}
 if(!window.isSecureContext||!('Notification' in window)||!('serviceWorker' in navigator))throw Error('Use HTTPS e um navegador compatível. No iPhone, instale o site na tela de início.');
 if(Notification.permission!=='granted'&&ask){if(await Notification.requestPermission()!=='granted')throw Error('Notificações não autorizadas.');}
 if(Notification.permission!=='granted')throw Error('Autorize as notificações neste aparelho.');
 if(!(await isMessagingSupported()))throw Error('Este navegador não oferece suporte ao Firebase Messaging.');
 messaging ||= getMessaging(app);const registration=await readyWorker();
 const token=await getToken(messaging,{vapidKey:'BOIewRnXdZTIADJylvzoKFIYFCpGIoYAtgaibwugyTQvycRSL1kcpLhQIgJiZ0otT_oPxugxIOmSduTt4x9etr8',serviceWorkerRegistration:registration});
 if(!token||auth.currentUser?.uid!==uid)throw Error('Não foi possível registrar este aparelho.');
 await setDoc(pushRef(uid),{token,prefs,updatedAt:Date.now()});pushRegistered=true;
 if(!messagingListenerReady){messagingListenerReady=true;onMessage(messaging,async payload=>{const d=payload.data||{};if(d.uid!==auth.currentUser?.uid||!window.LiliesPush.messages[d.kind]||(d.kind!=='test'&&!pushPrefs[d.kind]))return;try{if(await window.LiliesPush.record(d)){await registration.showNotification(window.LiliesPush.heading(d),window.LiliesPush.options(d,'assets/lily-icon-192.png'));}}catch(e){console.warn('Aviso:',e);}noticeCenter.draw();});}
}
async function restorePush(uid){pushBusy=true;pushRegistered=false;pushPrefs=emptyPrefs();paintPush();pushStatus('Verificando este aparelho…');noticeCenter.draw();try{const snap=await getDoc(pushRef(uid));if(auth.currentUser?.uid!==uid)return;if(snap.exists()){const d=snap.data();pushRegistered=true;for(const k of pushKinds)pushPrefs[k]=d.prefs?d.prefs[k]===true:k==='chat'?d.chat===true:['film','series','book'].includes(k)&&d.admin===true;}
 if(anyPush(pushPrefs)){if(typeof Notification==='undefined'||Notification.permission!=='granted'){await deleteDoc(pushRef(uid));pushRegistered=false;pushPrefs=emptyPrefs();pushStatus('Permissão revogada. Ative novamente se desejar.');}else{await ativarNotificacoesFCM(pushPrefs);pushStatus('Aparelho registrado. Use o teste para conferir a entrega.');}}else pushStatus('Escolha os avisos que deseja receber neste aparelho.');
 }catch(e){pushStatus(pushError(e));}finally{if(auth.currentUser?.uid===uid){pushBusy=false;paintPush();}}}
async function changePush(key,checked){if(pushBusy)return;const old={...pushPrefs},next={...old,[key]:checked};pushBusy=true;paintPush();pushStatus('Atualizando…');try{await ativarNotificacoesFCM(next,checked);pushPrefs=next;pushStatus(anyPush(next)?'Aparelho registrado. Use o teste para conferir a entrega.':'Notificações desativadas neste aparelho.');}catch(e){pushPrefs=old;pushStatus(pushError(e));}finally{pushBusy=false;paintPush();}}
async function logoutPush(){if(pushBusy)return;pushBusy=true;paintPush();try{const uid=auth.currentUser?.uid;if(uid)await deleteDoc(pushRef(uid));pushRegistered=false;if(messaging)await deleteToken(messaging).catch(()=>{});pushPrefs=emptyPrefs();noticeCenter.close();await signOut(auth);}catch(e){showError(e,'Não foi possível sair com segurança. Verifique a conexão.');}finally{pushBusy=false;paintPush();}}

let filmes = []; 
    
    // --- NOVO SISTEMA DE TAGS ---
    const tagsPreDefinidas = [
        "Ação", "Adolescente", "Adulto", "Animação", "Anime", "Aventura", "Biografia", 
        "Comédia", "Criminal", "Curta", "Dança", "Esporte", "Família", "Fantasia", 
        "Histórico", "HQ", "Infantil", "Mangá", "Musical", "Natal", "Novela", 
        "Profissões", "Realeza", "Reality", "Romance", "Sobrenatural", "Super-Herói", 
        "Suspense", "Terror", "Web Série", "Ficção Científica"
    ];
    let tagsSelecionadasAdmin = new Set();
    
    function atualizarPreviewTagsAdmin() {
        const preview = document.getElementById('admin-tags-preview');
        if (!preview) return;
        if(tagsSelecionadasAdmin.size === 0) {
            preview.textContent = "Selecione as tags...";
            preview.style.opacity = '0.5';
        } else {
            preview.textContent = Array.from(tagsSelecionadasAdmin).join(', ');
            preview.style.opacity = '1';
        }
    }
// --- FUNÇÕES GLOBAIS DO POP-UP PADRONIZADO ---
    window.customAlert = function(message, title = "Aviso") {
        return new Promise((resolve) => {
            const bg = document.getElementById('custom-modal-bg');
            if(!bg) { alert(message); return resolve(true); } 
            document.getElementById('custom-modal-title').textContent = title;
            document.getElementById('custom-modal-message').textContent = message;
            document.getElementById('custom-modal-cancel').style.display = 'none';
            bg.style.display = 'flex';
            document.getElementById('custom-modal-confirm').onclick = (e) => { 
                e.stopPropagation(); bg.style.display = 'none'; resolve(true); 
            };
        });
    };

    window.customConfirm = function(message, title = "Confirmação") {
        return new Promise((resolve) => {
            const bg = document.getElementById('custom-modal-bg');
            if(!bg) { return resolve(confirm(message)); } 
            document.getElementById('custom-modal-title').textContent = title;
            document.getElementById('custom-modal-message').textContent = message;
            document.getElementById('custom-modal-cancel').style.display = 'block';
            bg.style.display = 'flex';
            document.getElementById('custom-modal-confirm').onclick = (e) => { 
                e.stopPropagation(); bg.style.display = 'none'; resolve(true); 
            };
            document.getElementById('custom-modal-cancel').onclick = (e) => { 
                e.stopPropagation(); bg.style.display = 'none'; resolve(false); 
            };
        });
    };
// --- FUNÇÃO PARA DELETAR MENSAGEM DO CHAT ---
    window.deletarMensagemChat = async function(id) {
        if (await customConfirm("Tem certeza que deseja apagar esta mensagem?", "Excluir Mensagem")) {
            try {
                await deleteDoc(doc(db, "mensagens", id));
            } catch(e) {
                console.error(e);
                customAlert("Erro ao excluir mensagem.");
            }
        }
        // A MÁGICA DE DESTRAVAR: Limpa a memória de que você estava segurando a mensagem
        setTimeout(() => { window.isLongPressChat = false; }, 300);
    };

    // --- MÁGICA: APAGAR COM BOTÃO DIREITO OU SEGURANDO ---
    window.abrirOpcoesMensagem = function(e, id) {
        e.preventDefault(); // Bloqueia o menu feio do navegador no PC
        deletarMensagemChat(id);
    };

    let timerToqueMensagem;
    window.isLongPressChat = false; 

    window.iniciarToqueMensagem = function(e, id) {
        window.isLongPressChat = false;
        timerToqueMensagem = setTimeout(() => {
            window.isLongPressChat = true; // Ativa a trava global
            deletarMensagemChat(id);
        }, 700); 
    };
    window.cancelarToqueMensagem = function() {
        clearTimeout(timerToqueMensagem); 
    };

    const dom = {
auth: {
          section: document.getElementById('auth-section'),
          emailInput: document.getElementById('auth-email'),
          passwordInput: document.getElementById('auth-password'),
          regEmailInput: document.getElementById('reg-email'), // NOVO
          regPasswordInput: document.getElementById('reg-password'), // NOVO
          errorDisplay: document.getElementById('auth-error'),
          regErrorDisplay: document.getElementById('reg-error'), // NOVO
          loginBtn: document.getElementById('login-btn'),
          registerBtn: document.getElementById('register-btn'),
          forgotPasswordLink: document.getElementById('forgot-password')
      },
      main: document.getElementById("main-content"),
      header: document.getElementById("main-header"),
      title: document.getElementById("main-title"),
      displayArea: document.getElementById("filmes-display-area"),
      tags: {
        fixedContainer: document.getElementById('fixed-tags-container'),
        dropdownBtn: document.getElementById('tag-dropdown-btn'),
        dropdownContent: document.getElementById('tag-dropdown-content'),
        separator: document.getElementById('active-filters-separator'),
        selectedContainer: document.getElementById('selected-tags-container'),
      },
      search: {
        wrapper: document.getElementById("search-wrapper"),
        toggleBtn: document.getElementById("search-toggle"),
        box: document.getElementById("search-box")
      },
      destaque: document.getElementById("destaque-container"),
      sideMenu: {
        menu: document.getElementById("side-menu"),
        overlay: document.getElementById("menu-overlay"),
        openBtn: document.getElementById("hamburger-menu"),
        closeBtn: document.getElementById("close-menu"),
        favBtn: document.getElementById("show-favorites-btn"),
        watchBtn: document.getElementById("show-watched-btn"),
        lidosBtn: document.getElementById("show-lidos-btn"), // <-- ADICIONE ESTA LINHA
        wantBtn: document.getElementById("show-want-btn"),
        amigosBtn: document.getElementById('show-amigos-btn'),
        aprovacoesBtn: document.getElementById('show-aprovacoes-btn'), // <-- NOVA LINHA 
        logoutBtn: document.getElementById("logout-btn"),
        profileName: document.getElementById('profile-name-element'),
        profilePic: document.getElementById('profile-pic-element'),
        profilePicEditBtn: document.getElementById('profile-pic-edit-btn'),
        watchedCounter: document.getElementById('side-menu-watched-counter'),
        visibilityToggle: document.getElementById('visibility-toggle'),
        themeToggle: document.getElementById('theme-toggle'),
        profileFlagBtn: document.getElementById('current-flag-btn'),
        profileFlagDropdown: document.getElementById('flag-dropdown'),
        flagOptions: document.querySelectorAll('.flag-option')
      },
      modal: {
        bg: document.getElementById("modal-bg"),
        content: document.getElementById("modal-content"),
        closeBtn: document.getElementById("modal-close"),
        playBtn: document.getElementById("modal-play-btn"),
        editBtn: document.getElementById("modal-edit-btn"),
        deleteBtn: document.getElementById("modal-delete-btn"),
        poster: document.getElementById("modal-poster"),
        detailsView: document.getElementById("modal-details-view"),
        title: document.getElementById("modal-title"),
        modalDurationDots: document.getElementById("modal-duration-dots"),
        info: document.getElementById("modal-info"),
        sinopse: document.getElementById("modal-sinopse"),
        favBtn: document.getElementById("modal-fav-btn"),
        watchBtn: document.getElementById("modal-watch-btn"),
        wantBtn: document.getElementById("modal-want-btn"),
        stars: document.getElementById("modal-stars"),
        youtubeLink: document.getElementById("modal-youtube-link"),
        inlineGalleryWrapper: document.getElementById("inline-gallery-container"),
        galleryContainer: document.getElementById("gallery-image-container"),
        commentsSection: document.getElementById("comments-section"),
        commentInput: document.getElementById("comment-input"),
        submitCommentBtn: document.getElementById("submit-comment-btn"),
        commentsList: document.getElementById("comments-list")
      },
      chat: {
        floatingBtn: document.getElementById("floating-chat-btn"),
        sidebar: document.getElementById("chat-sidebar"),
        closeBtn: document.getElementById("chat-close"),
        messagesContainer: document.getElementById("chat-messages"),
        input: document.getElementById("chat-input"),
        sendBtn: document.getElementById("send-chat-btn"),
        badge: document.getElementById("chat-badge")
      }
    };

    let currentBaseFilter = 'Todos';
    let currentMenuFilter = 'Todos';
    let activeTags = new Set();
    let currentView = 'home';
    let dynamicFilter = null;
    let userDocRef;
    const baseUserData = () => ({ favoritos: [], assistidos: [], quero: [], estrelas: {}, comentarios: [], bandeira: '', foto: 'assets/avatar.svg', apelido: 'Novo Usuário', isPublic: false, notificacoes: { chat: false, admin: false }, stickers: [] });
    let userData = baseUserData();
    const normalizeUserData = (data) => {
      const normalized = { ...baseUserData(), ...data, notificacoes: { chat: false, admin: false, ...(data?.notificacoes || {}) } };
      for (const key of ['favoritos', 'assistidos', 'quero', 'comentarios', 'stickers']) {
        if (!Array.isArray(normalized[key])) normalized[key] = [];
      }
      if (!normalized.estrelas || typeof normalized.estrelas !== 'object') normalized.estrelas = {};
      return normalized;
    };

    let chatMessages = [];
    const chatReplies = LiliesChatReply.bind(dom.chat.messagesContainer, dom.chat.input.closest(".chat-input-area"), () => chatMessages);
    let lastReadChatTime = parseInt(localStorage.getItem('saficos_last_read_chat')) || 0;
    let unsubscribeChat = null;

    function syncFilmesWithUserData() {
        filmes = filmes.map(filme => ({
            ...filme,
            favorito: userData.favoritos.includes(filme.titulo),
            assistido: userData.assistidos.includes(filme.titulo),
            queroAssistir: userData.quero.includes(filme.titulo),
            userRating: userData.estrelas[filme.titulo] || 0
        }));
    }

    function shuffleArray(array) {
      const shuffled = [...array];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    }

    function render() {
      if (currentView === 'grid') {
        dom.destaque.style.display = 'none';
        applyAllFilters();
      } else if (currentView === 'amigos') {
         mostrarAmigos();
      } else if (currentView === 'ajuda') {
         mostrarAjuda();
      } else if (currentView === 'home') {
        mostrarTelaInicial();
      }
      setTimeout(() => refreshIcons(), 50);
    }

    function renderDestaque() {
        const filmesParaDestaque = filmes.filter(f => !f.assistido && ((Array.isArray(f.galleryImages) && f.galleryImages.length > 0) || f.imagem));
        if (filmesParaDestaque.length === 0) {
            dom.destaque.style.display = 'none';
            return;
        }

        const filmeDestaque = filmesParaDestaque[Math.floor(Math.random() * filmesParaDestaque.length)];
        const opcoesImagens = (Array.isArray(filmeDestaque.galleryImages) && filmeDestaque.galleryImages.length) ? filmeDestaque.galleryImages : [filmeDestaque.imagem];
        const imagemDestaque = opcoesImagens[Math.floor(Math.random() * opcoesImagens.length)];
        dom.destaque.style.backgroundImage = `url("${safeURL(imagemDestaque)}")`;
        dom.destaque.innerHTML = `
          <div class="destaque-info">
            <h2>${escapeHTML(filmeDestaque.titulo)}</h2>
            <p>${escapeHTML(filmeDestaque.sinopse || 'Uma nova história para conhecer.')}</p>
            <div class="hero-meta">${escapeHTML(filmeDestaque.ano || '')} ${filmeDestaque.pais ? '<span>•</span>' + escapeHTML(filmeDestaque.pais) : ''}</div>
            <a href="#" id="destaque-ver-mais">Explorar título <span aria-hidden="true">↗</span></a>
          </div>`;
        dom.destaque.style.display = 'flex';
        document.getElementById('destaque-ver-mais').onclick = (e) => {
            e.preventDefault();
            const index = filmes.findIndex(f => f.id === filmeDestaque.id);
            abrirModal(index);
        };
    }
    
// Função que rola a lista pelos botões (NOVA PARA O PC)
    window.scrollLinha = function(btn, amount) {
        const linha = btn.parentElement.querySelector('.linha-horizontal');
        if(linha) linha.scrollBy({ left: amount, behavior: 'smooth' });
    };

    // Função que verifica o scroll e tira o degradê quando chega no final
    window.handleScrollFade = function(element) {
        const wrapper = element.parentElement;
        setTimeout(() => {
            if (element.scrollWidth <= element.clientWidth || element.scrollLeft + element.clientWidth >= element.scrollWidth - 10) {
                wrapper.classList.add('is-at-end');
            } else {
                wrapper.classList.remove('is-at-end');
            }
        }, 150);
    };

    // Função que garimpa o Ranking e os Comentários aleatórios
    window.carregarExtrasHome = async function() {
        const rankingContainer = document.getElementById('home-ranking-container');
        const commentsContainer = document.getElementById('home-comments-container');
        if(!rankingContainer || !commentsContainer) return;

        try {
            const querySnapshot = await getDocs(query(collection(db, "usuarios"), where("isPublic", "==", true)));
            const usuariosPublicos = [];
            let todosComentarios = [];

            querySnapshot.forEach((doc) => {
                const data = doc.data();
                if (data.isPublic) {
                    usuariosPublicos.push({...data, uid:doc.id});
                    if (data.comentarios) {
                        data.comentarios.forEach(c => {
                            // Agora capturamos o nome do autor!
                            todosComentarios.push({ texto: c.texto, filme: c.filme, autor: data.apelido || "Anônimo" });
                        });
                    }
                }
            });

            // 1. Renderiza o Ranking (Pódio)
            if (usuariosPublicos.length > 0) {
                const usersStats = usuariosPublicos.map(u => {
                    const mapTitles = (u.assistidos || []).map(t => filmes.find(f => f.titulo === t)).filter(Boolean);
                    const countAssistidos = mapTitles.filter(f => !f.tags.includes('Livros')).length;
                    const countLidos = mapTitles.filter(f => f.tags.includes('Livros')).length;
                    return { ...u, countAssistidos, countLidos };
                });

                const topAssistidos = [...usersStats].sort((a,b) => b.countAssistidos - a.countAssistidos).slice(0, 3);
                const topLidos = [...usersStats].sort((a,b) => b.countLidos - a.countLidos).slice(0, 3);
                
                const getPodiumUser = (user, rank, type) => {
                    if(!user || user[type] === 0) return `<div class="podium-step-container step-${rank} empty"></div>`;
                    const count = user[type];
                    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉';
                    const pic = user.foto || 'assets/avatar.svg';
                    const flag = user.bandeira ? `<img src="${imageAttr(({"lesbica.png":"assets/flag-lesbian.svg","bi.png":"assets/flag-bi.svg","pan.png":"assets/flag-pan.svg"})[user.bandeira]||user.bandeira)}" class="podium-flag" alt="Bandeira">` : '';
                    const borderClass = user.bandeira ? 'has-border' : '';
                    const label = type === 'countAssistidos' ? 'assistidos' : 'lidos';
                    return `
                        <div class="podium-step-container step-${rank}">
                            <div class="podium-avatar-wrapper">
                                <span class="podium-medal">${medal}</span>
                                <button type="button" class="avatar-link" data-profile-uid="${escapeHTML(user.uid || "")}" aria-label="Abrir perfil"><img src="${imageAttr(pic, "assets/avatar.svg")}" class="podium-pic ${borderClass}" alt=""></button>
                                ${flag}
                            </div>
                            <span class="podium-name">${escapeHTML(user.apelido || "Pessoa")}</span>
                            <div class="podium-bar">
                                <span class="podium-score">${count} ${label}</span>
                            </div>
                        </div>
                    `;
                };

                rankingContainer.innerHTML = `
                    <div class="double-podium-container home-podium" style="margin-bottom: 50px;">
                        <div class="podium-section">
                            <div class="podium-wrapper" style="margin: 0;">
                                ${getPodiumUser(topAssistidos[1], 2, 'countAssistidos')}
                                ${getPodiumUser(topAssistidos[0], 1, 'countAssistidos')}
                                ${getPodiumUser(topAssistidos[2], 3, 'countAssistidos')}
                            </div>
                        </div>
                        <div class="podium-section">
                            <div class="podium-wrapper" style="margin: 0;">
                                ${getPodiumUser(topLidos[1], 2, 'countLidos')}
                                ${getPodiumUser(topLidos[0], 1, 'countLidos')}
                                ${getPodiumUser(topLidos[2], 3, 'countLidos')}
                            </div>
                        </div>
                    </div>
                `;
            }

            // 2. Renderiza os Mini Cards de Comentários
            if (todosComentarios.length > 0) {
                const comentariosSorteados = shuffleArray(todosComentarios).slice(0, 8); 
                
                let commentsHTML = `<div style="position: relative; margin-top: 20px;">
                    <button class="scroll-btn left" onclick="scrollLinha(this, -400)">&#10094;</button>
                    <div class="scroll-wrapper"><div class="linha-horizontal linha-comentarios" onscroll="handleScrollFade(this)">`;
                
                comentariosSorteados.forEach(c => {
                    const filmeObj = filmes.find(f => f.titulo === c.filme);
                    if (filmeObj) {
                        const bgImage = (filmeObj.galleryImages && filmeObj.galleryImages.length > 0) ? filmeObj.galleryImages[0] : filmeObj.imagem;
                        const index = filmes.findIndex(f => f.titulo === c.filme);
                        commentsHTML += `
                            <div class="mini-comment-card" onclick="abrirModal(${index})">
                                <div class="mini-comment-bg" style="background-image: url('${imageAttr(bgImage)}')"></div>
                                <div class="mini-comment-overlay">
                                    <div style="width: 100%;">
                                        <div class="mini-comment-quote">"${escapeHTML(c.texto)}"</div>
                                        <div class="mini-comment-author">— ${escapeHTML(c.autor)}</div>
                                    </div>
                                </div>
                            </div>
                        `;
                    }
                });
                
                commentsHTML += `</div></div>
                    <button class="scroll-btn right" onclick="scrollLinha(this, 400)">&#10095;</button>
                </div>`;
                commentsContainer.innerHTML = commentsHTML;
                
                setTimeout(() => {
                    const commentLine = commentsContainer.querySelector('.linha-horizontal');
                    if(commentLine) handleScrollFade(commentLine);
                }, 100);
            }

        } catch(e) {
            console.error("Erro ao carregar extras da home", e);
        }
    };

    async function loadHomeClub() {
      const host=document.getElementById('home-club-container'); if(!host)return;
      const key=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date()).replace(/\//g,'-');
      let club=null; try {const snap=await getDoc(doc(db,'liliesClubs',key)); if(snap.exists())club=snap.data();}catch(e){console.warn('Clube do mês:',e);}
      if(!host.isConnected||currentView!=='home')return;
      const f=filmes.find(x=>x.id===club?.titleId);
      host.innerHTML=`<section class="home-club-card"><div class="home-club-copy"><span class="social-eyebrow">${escapeHTML(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',month:'long',year:'numeric'}).format(new Date()))}</span><h2>Clube do mês</h2><strong>${escapeHTML(f?.titulo||'Próximo destaque')}</strong><p>${f?'Uma obra para assistir e discutir em comunidade.':'Acompanhe a próxima escolha da comunidade.'}</p><button type="button" class="social-btn primary" data-home-club>Visitar clube <i data-lucide="chevron-right"></i></button></div>${f?`<img src="${imageAttr(f.imagem)}" alt="${escapeHTML(f.titulo)}" loading="lazy" onerror="this.onerror=null;this.src='assets/poster-placeholder.svg'">`:''}</section>`;
      host.querySelector('[data-home-club]').onclick=()=>community.open('club'); refreshIcons();
    }

let homeGeneration=0;
async function mostrarTelaInicial() {
        const generation=++homeGeneration;
        // Prateleiras estáveis durante o dia para que o Voltar preserve a posição.
        let randomSeed=2166136261;for(const c of (auth.currentUser?.uid||'')+new Date().toDateString())randomSeed=Math.imul(randomSeed^c.charCodeAt(0),16777619);
        const homeShuffle=items=>{const copy=[...items];for(let i=copy.length-1;i>0;i--){randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0;const j=Math.floor(randomSeed/4294967296*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;};
        currentView = 'home';
        currentMenuFilter = 'Todos';
        dom.displayArea.innerHTML = "";
        dom.displayArea.className = '';
        resetFilters();
        renderDestaque();

        // Array onde guardaremos as prateleiras para embaralhar depois
        let secoesDaHome = [];

        // 1. GERAÇÃO DOS BLOCOS DE CONTEÚDO
        // Bloco A: Pódio e Comentários (FIXOS NO TOPO, NÃO VÃO PRO SORTEIO)
        const extrasHTML = `
            <div id="home-club-container"></div>
            <div id="home-ranking-container"></div>
            <div id="home-comments-container"></div>
        `;

        // Função de apoio que gera o HTML de uma "estante" de filmes com os números do Top 10!
        const renderSectionHTML = (title, data, isTop = false) => {
            if (!data.length) return "";
            
            let html = `<section style="margin-bottom: 30px;">
                <h2 class="section-title">${title}</h2>
                <div style="position: relative;">
                    <button class="scroll-btn left" onclick="scrollLinha(this, -400)">&#10094;</button>
                    <div class="scroll-wrapper">
                        <div class="linha-horizontal" onscroll="handleScrollFade(this)">`;
            
            data.forEach((filme, idx) => {
                const tempDiv = document.createElement('div');
                const cardNode = createCard(filme, 'home');
                cardNode.dataset.filmeId = filme.id;

                // INJETA O NÚMERO DO RANKING SÓ SE FOR O TOP 10
                if (isTop) {
                    const badge = document.createElement('div');
                    badge.className = 'netflix-rank';
                    badge.textContent = idx + 1; // 1, 2, 3...
                    const imgWrapper = cardNode.querySelector('.card-image-wrapper');
                    if(imgWrapper) imgWrapper.appendChild(badge);
                }
                
                tempDiv.appendChild(cardNode);
                html += tempDiv.innerHTML;
            });
            
            html += `       </div>
                    </div>
                    <button class="scroll-btn right" onclick="scrollLinha(this, 400)">&#10095;</button>
                </div>
            </section>`;
            return html;
        };

        try {
            // Conta os dados direto do banco para um ranking real
            const usuariosSnapshot = await getDocs(query(collection(db, "usuarios"), where("isPublic", "==", true)));
            let contagemGlobal = {};
            
            usuariosSnapshot.forEach(doc => {
                const data = doc.data();
                if (data.assistidos) {
                    data.assistidos.forEach(titulo => {
                        contagemGlobal[titulo] = (contagemGlobal[titulo] || 0) + 1;
                    });
                }
            });

            const getRealTop10 = (categoriaTag) => {
                let filtrados;
                if (categoriaTag === 'Filmes') {
                    filtrados = filmes.filter(f => !f.tags.includes('Livros') && !f.tags.includes('Series'));
                } else if (categoriaTag === 'Series') {
                    filtrados = filmes.filter(f => f.tags.includes('Series'));
                } else if (categoriaTag === 'Livros') {
                    filtrados = filmes.filter(f => f.tags.includes('Livros'));
                }
                
                filtrados.sort((a, b) => {
                    const countA = contagemGlobal[a.titulo] || 0;
                    const countB = contagemGlobal[b.titulo] || 0;
                    return countB - countA;
                });

                return filtrados.filter(f => (contagemGlobal[f.titulo] || 0) > 0).slice(0, 10);
            };

            const topFilmes = getRealTop10('Filmes');
            if(topFilmes.length) secoesDaHome.push({ html: renderSectionHTML("Top 10 Filmes", topFilmes, true) });

            const topSeries = getRealTop10('Series');
            if(topSeries.length) secoesDaHome.push({ html: renderSectionHTML("Top 10 Séries", topSeries, true) });

            const topLivros = getRealTop10('Livros');
            if(topLivros.length) secoesDaHome.push({ html: renderSectionHTML("Top 10 Livros", topLivros, true) });
            
        } catch (e) {
            console.error("Erro ao gerar Top 10 reais:", e);
        }

// Bloco C: Descubra (Filmes que VOCÊ não viu) - AGORA FIXO NO TOPO!
        let descubraHTML = "";
        const naoAssistidos = homeShuffle(filmes.filter(f => !f.assistido)).slice(0, 10);
        if(naoAssistidos.length) {
            // Repare que não jogamos ele na 'secoesDaHome'. Ele fica guardado separado!
            descubraHTML = renderSectionHTML("Descubra", naoAssistidos);
        }

        // Bloco D: Queridinhos (Seus favoritos)
        const favoritos = filmes.filter(f => f.favorito);
        if(favoritos.length) secoesDaHome.push({ html: renderSectionHTML("Seus Queridinhos", favoritos) });

        // Bloco E: Tags Aleatórias (AUMENTADO PARA 5)
        const tagsExcluidas = ['Series', 'Filmes', 'Adult'];
        const todasAsTags = Array.from(new Set(filmes.flatMap(f => f.tags))).filter(tag => !tagsExcluidas.includes(tag));
        // A MÁGICA AQUI: O .slice(0, 5) agora sorteia 5 tags diferentes em vez de 3!
        const tagsAleatorias = homeShuffle(todasAsTags).slice(0, 7); 
        tagsAleatorias.forEach(tag => {
            const filmesDaTag = homeShuffle(filmes.filter(f => f.tags.includes(tag))).slice(0, 10);
            if(filmesDaTag.length) secoesDaHome.push({ html: renderSectionHTML(tag, filmesDaTag) });
        });

        // 2. EMBARALHA AS PRATELEIRAS MÓVEIS E INJETA NA TELA
        secoesDaHome = homeShuffle(secoesDaHome);
        
        // A MÁGICA DO LAYOUT: O HTML começa com Extras (Ranking/Comentários) + Descubra!
        let htmlFinal = extrasHTML + descubraHTML;
        
        // Depois, adicionamos todo o resto que foi embaralhado
        secoesDaHome.forEach(secao => {
            htmlFinal += secao.html;
        });
        
        if (currentView !== 'home'||generation!==homeGeneration) return;
        dom.displayArea.innerHTML = htmlFinal;
        // Cards das prateleiras são serializados como HTML: o clique é tratado por delegação abaixo.


        // 3. PÓS-PROCESSAMENTO
        carregarExtrasHome();
        loadHomeClub(); 

        setTimeout(() => {
            document.querySelectorAll('.linha-horizontal').forEach(linha => {
                handleScrollFade(linha);
            });
            refreshIcons();
        }, 150);
    }
    function mostrarFilmesGrid(lista) {
      currentView = 'grid';
      dom.destaque.style.display = 'none';
      dom.displayArea.innerHTML = ""; 
      dom.displayArea.className = 'grid-container'; 

      const grid = document.createElement('div');
      grid.className = 'grid';

      if(lista.length === 0) {
      grid.innerHTML = '<div class="no-items-center">Nenhum título encontrado.</div>'
      } else {
        lista.forEach(filme => grid.appendChild(createCard(filme, 'grid')));
      }
      dom.displayArea.appendChild(grid); 
    }

    function mostrarAjuda() {
        resetPageScroll();
        currentView = 'ajuda'; updateTagUI();
        dom.destaque.style.display = 'none';
        dom.displayArea.innerHTML = '';
        dom.displayArea.className = 'ajuda-wrapper';
        ocultarContador();

        const ajudaHTML = `
            <div class="ajuda-container">
                <h2 class="section-title dynamic-title">Ajuda & Tutoriais</h2>
                
                <div class="ajuda-card">
                    <h3>👤 Perfil e Amigos</h3>
                    <ul>
                        <li><strong>Como ser visto na aba Amigos:</strong> Para interagir e ter o seu perfil listado, abra o menu lateral (☰), vá até o final e ative <strong>Perfil Público 👁️</strong>.</li>
                        <li><strong>Como mudar a foto de perfil:</strong> Abra o menu lateral e clique no ícone de lápis (✎) sobre a sua foto.</li>
                        <li><strong>Como colar o URL da foto:</strong> Ao clicar no lápis, vá no Google ou Pinterest, clique com o botão direito na foto escolhida e clique em <em>"Copiar endereço da imagem"</em>. Cole esse texto no site.</li>
                        <li><strong>Como escolher sua bandeira:</strong> Abra seu perfil na comunidade e clique em Editar perfil para escolher uma bandeira ou deixá-la sem seleção.</li>
                    </ul>
                </div>

                <div class="ajuda-card">
                    <h3>🔍 Pesquisa e Filtros</h3>
                    <ul>
                        <li><strong>Filtros por Clique:</strong> Ao abrir os detalhes de um filme, clique no <strong>Ano, País, Plataforma ou Elenco</strong> para filtrar todos os filmes relacionados automaticamente!</li>
                        <li><strong>Como pesquisar:</strong> Clique na lupa no topo direito para buscar por título, ator ou sinopse.</li>
                        <li><strong>Como usar as Tags:</strong> Use o menu central lá em cima para filtrar "Séries" ou "Filmes". Clique em Tags para selecionar os gêneros no catálogo completo.</li>
                    </ul>
                </div>

                <div class="ajuda-card">
                    <h3>⭐ Avaliações, Comentários e Chat</h3>
                    <ul>
                        <li><strong>Como dar Nota:</strong> Nos detalhes do filme, clique nas estrelinhas abaixo dos botões (1 a 5 estrelas). Ao avaliar um filme, ele é automaticamente marcado como "Assistido"!</li>
                        <li><strong>Como Comentar:</strong> Role os detalhes do filme até a aba "Comentários". Escreva sua opinião e clique em Publicar. Você pode excluir seu próprio comentário clicando na lixeira (🗑️).</li>
                        <li><strong>Chat Global:</strong> Clique no botão flutuante redondo (💬) no canto inferior direito da tela para conversar com todo mundo. Uma bolinha com o número de mensagens não lidas te avisa se tiver novidades!</li>
                    </ul>
                </div>
            </div>
        `;
        dom.displayArea.innerHTML = ajudaHTML;
    }
async function mostrarAprovacoes() {
        if (!isAdmin) return;
        currentView = 'aprovacoes'; updateTagUI();
        dom.destaque.style.display = 'none';
        ocultarContador();
        
        dom.displayArea.innerHTML = '<div class="ajuda-container"><h2 class="section-title dynamic-title">Sugestões Pendentes</h2><p style="text-align: center;">Procurando na gaveta secreta...</p></div>';
        dom.displayArea.className = 'ajuda-wrapper'; 

        try {
            const querySnapshot = await getDocs(collection(db, "sugestoes"));
            const sugestoes = [];
            querySnapshot.forEach((doc) => sugestoes.push({ id: doc.id, ...doc.data() }));

            if (sugestoes.length === 0) {
                dom.displayArea.innerHTML = '<div class="ajuda-container"><h2 class="section-title dynamic-title">Sugestões Pendentes</h2><p style="text-align: center; color: var(--cor-texto-secundario);">A fila está limpa! Nenhuma sugestão pendente no momento.</p></div>';
                return;
            }

            let html = '<div class="ajuda-container"><h2 class="section-title dynamic-title">Sugestões Pendentes</h2>';
            
        sugestoes.forEach(s => {
                    const isLivro = s.tags.includes('Livros');
                    const cat = isLivro ? 'Livro' : s.tags.includes('Series') ? 'Série' : 'Filme';
                    const autor = isLivro ? 'Autor(a):' : 'Elenco:';
                    const capa = s.imagem || 'assets/poster-placeholder.svg';
                    
                    // Badge dinâmico para diferenciar Edições de Novas Adições
                    const badgeTipo = s.isEdit 
                        ? `<span style="font-size:11px; background:#b8860b; padding:2px 8px; border-radius:10px; color:white; vertical-align:middle; font-weight:bold; margin-left:5px;">EDIÇÃO</span>`
                        : `<span style="font-size:11px; background:var(--cor-principal); padding:2px 8px; border-radius:10px; color:white; vertical-align:middle; font-weight:bold; margin-left:5px;">NOVO</span>`;
                    
                    html += `
                        <div class="ajuda-card sugestao-card" id="sugestao-${s.id}">
                            <img src="${imageAttr(capa)}">
                            <div class="sugestao-info">
                                <h3 style="margin:0 0 5px 0; border:none; padding:0; font-size:22px;">
                                    ${escapeHTML(s.titulo)} ${badgeTipo}
                                </h3>
                                <p style="font-size:14px; color:var(--cor-texto-secundario); margin:0 0 10px 0;">Sugerido por: <strong style="color:var(--cor-principal);">${escapeHTML(s.sugeridoPor)}</strong></p>
                                <p style="font-size:13px; margin:0 0 5px 0;"><strong>${autor}</strong> ${escapeHTML(s.elenco || "Não informado")}</p>
                                <p style="font-size:13px; margin:0 0 5px 0;"><strong>Onde Ver/Editora:</strong> ${escapeHTML(s.plataforma || "Não informado")}</p>
                                <p style="font-size:13px; margin:0 0 10px 0;"><strong>Tags:</strong> ${escapeHTML((s.tags || []).join(", "))}</p>
                                <div class="sugestao-actions">
                                    <button class="btn-aprovar" onclick="aprovarSugestao('${s.id}')">Aprovar Alteração</button>
                                    <button class="btn-rejeitar" onclick="rejeitarSugestao('${s.id}')">Rejeitar</button>
                                </div>
                            </div>
                        </div>
                    `;
                });
            html += '</div>';
            dom.displayArea.innerHTML = html;
        } catch (e) {
            console.error(e);
            dom.displayArea.innerHTML = '<p>Erro ao carregar a fila de aprovação.</p>';
        }
    }

    // Comandos de ação que os botões vão chamar
window.aprovarSugestao = async function(id) {
        if(!(await customConfirm("Deseja aprovar esta sugestão e aplicar as mudanças no catálogo?", "Aprovar"))) return;
        try {
            const docRef = doc(db, "sugestoes", id);
            const docSnap = await getDoc(docRef);
            if(docSnap.exists()){
                const data = docSnap.data();
                const isEdit = data.isEdit || false;
                const filmeId = data.filmeId || null;
                delete data.sugeridoPor; delete data.sugeridoUid; delete data.isEdit; delete data.filmeId;
                let approvedTitleId=filmeId;
                
                if (isEdit && filmeId) {
                    await updateDoc(doc(db, "filmes", filmeId), data);
                    data.id = filmeId;
                    const idx = filmes.findIndex(f => f.id === filmeId);
                    if (idx !== -1) filmes[idx] = data;
                    await requestPush("approval",id,{titleId:approvedTitleId});
                    await customAlert("Edição aprovada e aplicada com sucesso!", "Sucesso");
                } else {
                    const novoRef = await addDoc(collection(db, "filmes"), data);
                    data.id = novoRef.id;
                    approvedTitleId=novoRef.id;
                    notifyEvent("catalog",novoRef.id);
                    filmes.push(data);
                    await requestPush("approval",id,{titleId:approvedTitleId});
                    await customAlert("Novo título aprovado e adicionado ao catálogo!", "Sucesso");
                }
                filmes.sort((a, b) => a.titulo.localeCompare(b.titulo));
                popularTags();
                await deleteDoc(docRef); 
                document.getElementById('sugestao-'+id).remove();
                if(!document.querySelector('.sugestao-card')) mostrarAprovacoes(); 
            }
        } catch(e) {
            console.error(e);
            customAlert("Erro ao aprovar.", "Erro");
        }
    };

    window.rejeitarSugestao = async function(id) {
        if(!(await customConfirm("Tem certeza que deseja apagar esta sugestão?", "Rejeitar"))) return;
        try {
            await deleteDoc(doc(db, "sugestoes", id));
            document.getElementById('sugestao-'+id).remove();
            if(!document.querySelector('.sugestao-card')) mostrarAprovacoes(); 
        } catch(e) { customAlert("Erro ao rejeitar.", "Erro"); }
    };
let isInitialChatLoad = true;

function updateChatBadge() {
        if (dom.chat.sidebar.classList.contains('open')) {
            lastReadChatTime = Date.now();
            localStorage.setItem('saficos_last_read_chat', lastReadChatTime);
            dom.chat.badge.style.display = 'none';
            return;
        }
        
        const unreadCount = chatMessages.filter(m => m.timestamp > lastReadChatTime).length;
        if (unreadCount > 0) {
            dom.chat.badge.textContent = ''; // <- Mudamos para vazio
            dom.chat.badge.style.display = 'block'; 
        } else {
            dom.chat.badge.style.display = 'none';
        }
    }

    function abrirChat() {
        fecharModal(); 
        dom.chat.sidebar.classList.add('open');
        lastReadChatTime = Date.now();
        localStorage.setItem('saficos_last_read_chat', lastReadChatTime);
        updateChatBadge();
        renderChatMessages();
        
        setTimeout(() => {
            dom.chat.messagesContainer.scrollTop = dom.chat.messagesContainer.scrollHeight;
        }, 100);
        
        // O teclado só abre quando a pessoa toca no campo de mensagem.
    }

    function fecharChat() {
        if(dom.chat.sidebar.contains(document.activeElement)) document.activeElement.blur();
        dom.chat.sidebar.classList.remove('open');
        lastReadChatTime = Date.now();
        localStorage.setItem('saficos_last_read_chat', lastReadChatTime);
        updateChatBadge();
    }

    async function enviarMensagemChat() {
        const texto = dom.chat.input.value.trim();
        if (!texto) return;
        
        const mentions = community.mentions(dom.chat.input);
        const replyTo = chatReplies.id();
        dom.chat.sendBtn.disabled = true;
        try {
            const sentRef=await addDoc(collection(db, "mensagens"), {
                uid: auth.currentUser.uid,
                nome: userData.apelido || "Anônimo",
                foto: userData.foto || "assets/avatar.svg",
                bandeira: userData.bandeira || "",
                texto: texto, mentions, ...(replyTo ? {replyTo} : {}),
                timestamp: Date.now()
            });
            notifyEvent("chat",sentRef.id);
            community.clearEditor(dom.chat.input);
            chatReplies.sent(replyTo);
        } catch(e) { showError(e, "Não foi possível enviar a mensagem."); } finally { dom.chat.sendBtn.disabled = false; }
    }

// --- NOVA FUNÇÃO DE DESENHAR CHAT ---
    function renderSingleChatMessage(m) {
        const isOwn = m.uid === auth.currentUser?.uid;
        const canDelete = isOwn || isAdmin; 

        const date = new Date(m.timestamp);
        const dia = date.getDate().toString().padStart(2, '0');
        const mes = (date.getMonth() + 1).toString().padStart(2, '0');
        const horas = date.getHours().toString().padStart(2, '0');
        const minutos = date.getMinutes().toString().padStart(2, '0');
        
        const timeStr = `${dia}/${mes} às ${horas}:${minutos}`;
        const flagHtml = m.bandeira ? `<img src="${imageAttr(m.bandeira)}" class="chat-flag">` : '';
        const borderClass = m.bandeira ? 'has-border' : '';
        const bubbleClass = isOwn ? 'chat-msg own' : 'chat-msg';

        const bubbleContent = m.imagem 
            ? `<img src="${imageAttr(m.imagem)}" class="chat-sticker-img" loading="lazy" style="cursor: pointer;" title="Clique para salvar" data-sticker-url="${imageAttr(m.imagem)}">`
            : `<div class="chat-bubble">${escapeHTML(m.texto)}</div>`;

        // O botão X volta, mas agora puxa o pop-up bonitinho!
        const deleteBtnHtml = canDelete 
            ? `<button class="delete-chat-msg-btn" onclick="deletarMensagemChat('${m.id}')" title="Excluir">×</button>` 
            : '';

        const actionHtml = canDelete 
            ? `oncontextmenu="abrirOpcoesMensagem(event, '${m.id}')" ontouchstart="iniciarToqueMensagem(event, '${m.id}')" ontouchend="cancelarToqueMensagem()" ontouchmove="cancelarToqueMensagem()"` 
            : '';

        const html = `
            <div class="${bubbleClass}" id="msg-${escapeHTML(m.id)}" data-chat-id="${escapeHTML(m.id)}">
                <div class="chat-user-profile">
                    <div class="chat-pic-wrapper">
                        <button type="button" class="avatar-link" data-profile-uid="${escapeHTML(m.uid || "")}" aria-label="Abrir perfil"><img src="${imageAttr(m.foto, "assets/avatar.svg")}" class="chat-pic ${borderClass}" alt=""></button>
                        ${flagHtml}
                    </div>
                    <div class="chat-name">${escapeHTML(m.nome)}</div>
                </div>
                
                <div class="chat-bubble-container" ${actionHtml}>
                    ${chatReplies.quote(m)}
                    ${bubbleContent}
                    ${community.mentionHTML(m.mentions || [])}
                    <div class="chat-message-meta"><span class="chat-time">${timeStr}</span>${LiliesChatReply.button()}</div>
                    ${deleteBtnHtml}
                </div>
            </div>
        `;
        dom.chat.messagesContainer.insertAdjacentHTML('beforeend', html);
    }

    dom.chat.messagesContainer.addEventListener('click', (event) => {
      const sticker = event.target.closest('[data-sticker-url]');
      if (sticker) window.salvarStickerDoChat(sticker.dataset.stickerUrl);
    });

    // --- LÓGICA DA GAVETA DE STICKERS (UNIFICADA E CORRIGIDA) ---
    const clipBtn = document.getElementById('chat-clip-btn');
    const stickerDrawer = document.getElementById('chat-sticker-drawer');
    const addStickerBtn = document.getElementById('add-sticker-btn');
    const newStickerArea = document.getElementById('new-sticker-input-area');
    const saveStickerBtn = document.getElementById('save-sticker-btn');
    const newStickerUrl = document.getElementById('new-sticker-url');
    const stickerGrid = document.getElementById('sticker-grid');

    if (clipBtn) {
        clipBtn.onclick = () => {
            stickerDrawer.style.display = stickerDrawer.style.display === 'none' ? 'block' : 'none';
            if (stickerDrawer.style.display === 'block') window.renderStickers();
        };

        addStickerBtn.onclick = () => {
            newStickerArea.style.display = newStickerArea.style.display === 'none' ? 'flex' : 'none';
        };

        saveStickerBtn.onclick = async () => {
            const url = newStickerUrl.value.trim();
            if (url) {
                saveStickerBtn.textContent = "...";
                if (!userData.stickers) userData.stickers = [];
                userData.stickers.push(url);
                
                await updateDoc(userDocRef, { stickers: userData.stickers });
                
                newStickerUrl.value = '';
                newStickerArea.style.display = 'none';
                saveStickerBtn.textContent = "Salvar";
                window.renderStickers();
            }
        };

        window.renderStickers = function() {
            stickerGrid.innerHTML = '';
            if (!userData.stickers || userData.stickers.length === 0) {
                stickerGrid.innerHTML = '<p style="font-size: 12px; color: #888; grid-column: span 4; text-align: center; margin: 20px 0;">Clique no + para adicionar seu primeiro sticker!</p>';
                return;
            }
            
            [...userData.stickers].reverse().forEach(url => {
                const img = document.createElement('img');
                img.src = url;
                img.className = 'sticker-item';
                img.loading = 'lazy';
                
// --- INÍCIO DA LÓGICA DO STICKER ---
                let timerSticker;
                let travaDeToqueLongo = false;

                const abrirExclusao = async () => {
                    travaDeToqueLongo = true;
                    // MÁGICA: Dá uma leve vibrada no celular para confirmar o toque longo
                    if(navigator.vibrate) navigator.vibrate(50); 
                    
                    const querApagar = await customConfirm('Excluir este sticker da sua coleção?', 'Aviso');
                    
                    if (querApagar) {
                        userData.stickers = userData.stickers.filter(s => s !== url);
                        await updateDoc(userDocRef, { stickers: userData.stickers });
                        window.renderStickers();
                    } else {
                        // A SOLUÇÃO DO CONGELAMENTO: Se cancelar, destrava o sticker!
                        setTimeout(() => { travaDeToqueLongo = false; }, 300);
                    }
                };

                // 1. Enviar para o chat
                img.onclick = async (e) => {
                    e.preventDefault();
                    if (travaDeToqueLongo) return; // Ignora o clique se estava segurando
                    
                    stickerDrawer.style.display = 'none';
                    const replyTo = chatReplies.id();
                    try {
                        const sentRef=await addDoc(collection(db, "mensagens"), {
                            uid: auth.currentUser.uid,
                            nome: userData.apelido || "Anônimo",
                            foto: userData.foto,
                            bandeira: userData.bandeira || "",
                            texto: "", 
                            imagem: url, ...(replyTo ? {replyTo} : {}),
                            timestamp: Date.now()
                        });
                        notifyEvent("chat",sentRef.id);
                        chatReplies.sent(replyTo);
                    } catch(err) { console.error(err); }
                };
                
                // 2. Apagar no PC (Botão Direito)
                img.oncontextmenu = (e) => {
                    e.preventDefault();
                    abrirExclusao();
                };
                
                // 3. Apagar no Celular (Segurar o dedo)
                img.ontouchstart = (e) => {
                    travaDeToqueLongo = false;
                    timerSticker = setTimeout(() => {
                        abrirExclusao();
                    }, 600);
                };
                img.ontouchend = () => clearTimeout(timerSticker);
                img.ontouchmove = () => clearTimeout(timerSticker);
                // --- FIM DA LÓGICA DO STICKER ---

                stickerGrid.appendChild(img);
            });
        };
    }

    function renderChatMessages() {
        dom.chat.messagesContainer.innerHTML = '';
        chatMessages.forEach(m => renderSingleChatMessage(m));
        chatReplies.refresh();
        if (dom.chat.sidebar.classList.contains('open')) {
            dom.chat.messagesContainer.scrollTop = dom.chat.messagesContainer.scrollHeight;
        }
    }

    // --- FUNÇÃO PARA "ROUBAR" O STICKER DOS OUTROS ---
    window.salvarStickerDoChat = async function(url) {
        if (window.isLongPressChat) {
            window.isLongPressChat = false;
            return; // Se a pessoa segurou para apagar a mensagem, cancela o "salvar sticker"
        }
        
        if (!userDocRef) return; 
        
        if (!userData.stickers) userData.stickers = [];
        
        if (userData.stickers.includes(url)) {
            customAlert("Você já tem este sticker na sua coleção! 😎", "Aviso");
            return;
        }

        if (await customConfirm("Deseja salvar este sticker na sua coleção?", "Salvar Sticker")) {
            userData.stickers.push(url); 
            
            try {
                await updateDoc(userDocRef, { stickers: userData.stickers });
                customAlert("Sticker salvo com sucesso! 📎", "Sucesso");
                
                if (typeof window.renderStickers === 'function') {
                    window.renderStickers();
                }
            } catch (e) {
                console.error("Erro ao salvar sticker:", e);
                customAlert("Erro ao salvar. Tente novamente.", "Erro");
            }
        }
    };
function formatScreentimeText(screentime) {
      if (!screentime) return '';
      const lower = screentime.toLowerCase();
      if (lower === 'long' || lower === 'longo') return 'Longo';
      if (lower === 'medium' || lower === 'medio' || lower === 'médio') return 'Médio';
      if (lower === 'short' || lower === 'curto') return 'Curto';
      return screentime;
    }

    function createStarsHTML(rating) {
        rating = LiliesChatReply.rating(rating);
        if (!rating) return '';
        let starsHTML = '';
        for (let i = 1; i <= 5; i++) {
            starsHTML += `<span class="star ${i <= rating ? 'filled' : 'empty-star'}">${i <= rating ? '★' : '☆'}</span>`;
        }
        return starsHTML;
    }
    
    function createCard(filme, type) {
      const card = document.createElement('article');
      card.className = `card-base ${type === 'grid' ? 'card' : 'card-mini'}${type === 'home' ? ' home-poster' : ''}`;
      card.dataset.filmeId = filme.id || '';
      card.innerHTML = `
        <div class="card-image-wrapper">
          <img loading="lazy" src="${imageAttr(filme.imagem)}" alt="Capa de ${escapeHTML(filme.titulo)}" onerror="this.onerror=null;this.src='assets/poster-placeholder.svg'">
        </div>
        ${type === 'home' ? '' : `<div class="card-content">
          <h3>${escapeHTML(filme.titulo)}</h3>
          <div class="card-meta">${escapeHTML(filme.ano || 'Sem ano')}${filme.pais ? ' · ' + escapeHTML(filme.pais) : ''}</div>
          ${type === 'grid' ? `<p class="synopsis">${escapeHTML(filme.sinopse || 'Descubra mais sobre esta obra.')}</p>` : ''}
        </div>`}`;
      const favButton = document.createElement('button');
      favButton.type = 'button';
      favButton.className = `favorite-heart ${filme.favorito ? 'favorited' : ''}`;
      favButton.innerHTML = `<i data-lucide="heart" class="heart-icon ${filme.favorito ? 'filled' : ''}"></i>`;
      favButton.title = filme.favorito ? 'Retirar dos favoritos' : 'Adicionar aos favoritos';
      favButton.setAttribute('aria-label', favButton.title);
      favButton.onclick = (event) => { event.stopPropagation(); toggleFavorite(filme.titulo); };
      card.prepend(favButton);
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `Ver detalhes: ${filme.titulo}`);
      card.onclick = () => { const i = filmes.findIndex(f => f.id === filme.id); if (i >= 0) abrirModal(i); };
      card.onkeydown = (event) => { if (event.target === card && ['Enter', ' '].includes(event.key)) { event.preventDefault(); card.click(); } };
      return card;
    }

// --- FUNÇÕES DE CLIQUE NAS TAGS QUE FALTAVAM ---
    function resetPageScroll() { window.scrollTo({top:0,left:0,behavior:"instant"}); dom.main.scrollTop=0; }

    function handleBaseFilterClick(tagId) {
        resetPageScroll();
        currentBaseFilter = tagId;
        if(tagId==='Todos'){activeTags.clear();dynamicFilter=null;}
        currentView = 'grid';
        applyAllFilters();
    }

    function toggleTagFilter(tagText) {
        resetPageScroll();
        if (activeTags.has(tagText)) {
            activeTags.delete(tagText);
        } else {
            activeTags.add(tagText);
        }
        currentView = 'grid';
        applyAllFilters();
    }
function popularTags() {
        dom.tags.fixedContainer.innerHTML = '';
        const baseTags = [
            { id: 'Todos', icon: 'layout-grid', label: 'Todos' },
            { id: 'Series', icon: 'square-play', label: 'Séries' },
            { id: 'Filmes', icon: 'clapperboard', label: 'Filmes' },
            { id: 'Livros', icon: 'book-marked', label: 'Livros' }
        ];

        baseTags.forEach(tagInfo => { 
            const el = document.createElement("button");
            el.type = "button";
            el.className = "tag base-tag";
            el.dataset.filter = tagInfo.id;
            el.setAttribute("aria-label",tagInfo.label); el.title=tagInfo.label;
            el.innerHTML = `<i data-lucide="${tagInfo.icon}" class="header-base-icon" style="width: 16px; height: 16px;"></i>${tagInfo.id==='Todos'?'':`<span class="base-tag-text">${tagInfo.label}</span>`}`;
            el.onclick = () => handleBaseFilterClick(tagInfo.id);
            dom.tags.fixedContainer.appendChild(el);
        });

        const allOtherTags = new Set(filmes.flatMap(f => f.tags));
        ['Series', 'Filmes', 'Livros', 'Adult'].forEach(t => allOtherTags.delete(t));
        dom.tags.dropdownContent.innerHTML = '';
        allOtherTags.forEach(tagText => {
            const el = document.createElement("a");
            el.href = "#";
            el.className = "dropdown-tag";
            el.textContent = tagText;
            el.onclick = (e) => {
                e.preventDefault(); e.stopPropagation(); toggleTagFilter(tagText);
            };
            dom.tags.dropdownContent.appendChild(el);
        });
        updateTagUI();
        setTimeout(() => refreshIcons(), 10);
    }

    function updateTagUI() {
        const grid=currentView==='grid';
        document.querySelector('.header-center').hidden=!grid;
        const summary=document.getElementById('filter-summary');summary.hidden=!grid;
        const labels={Todos:'Todos',Series:'Séries',Filmes:'Filmes',Livros:'Livros'};
        const parts=[currentMenuFilter==='Todos'?'':currentMenuFilter,labels[currentBaseFilter],...activeTags,dynamicFilter?dynamicFilter.type+': '+dynamicFilter.value:'',dom.search.box.value.trim()?'Busca: '+dom.search.box.value.trim():''].filter(Boolean);
        summary.textContent='Exibindo por: '+parts.join(' · ');
        const page=currentView==='home'?'nav-home':currentView==='amigos'?'show-amigos-btn':grid&&currentMenuFilter==='Todos'?'nav-catalog':'';
        document.querySelectorAll('.main-pages button').forEach(b=>{if(b.id===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
        if(!grid)dom.tags.dropdownContent.classList.remove('show');
        dom.tags.fixedContainer.querySelectorAll('.base-tag').forEach(el => {
            const selected = currentView === 'grid' && el.dataset.filter === currentBaseFilter;
            el.classList.toggle('active', selected);
            el.setAttribute('aria-pressed', String(selected));
        });
        dom.tags.selectedContainer.innerHTML = '';
        activeTags.forEach(tagText => {
            const el = document.createElement("span");
            el.className = "tag active";
            el.textContent = tagText;
            el.onclick = () => toggleTagFilter(tagText);
            dom.tags.selectedContainer.appendChild(el);
        });
        dom.tags.separator.style.display = activeTags.size > 0 ? 'block' : 'none';

        dom.tags.dropdownContent.querySelectorAll('.dropdown-tag').forEach(el => {
            el.classList.toggle('active', activeTags.has(el.textContent));
        });
    }

function applyAllFilters() {
      syncFilmesWithUserData();
      let filteredList = [...filmes];

      // 1. FILTRO DO MENU LATERAL (Status)
      if (currentMenuFilter === 'Favoritos') {
          filteredList = filteredList.filter(f => f.favorito);
      } else if (currentMenuFilter === 'Assistidos') {
          filteredList = filteredList.filter(f => f.assistido && !f.tags.includes('Livros'));
      } else if (currentMenuFilter === 'Lidos') {
          filteredList = filteredList.filter(f => f.assistido && f.tags.includes('Livros'));
      } else if (currentMenuFilter === 'Lista') {
          filteredList = filteredList.filter(f => f.queroAssistir);
      }

      // 2. FILTRO DO TOPO (Categoria) - FUNCIONA JUNTO COM O DE CIMA!
      if (currentBaseFilter === 'Series') {
          filteredList = filteredList.filter(f => f.tags.includes('Series'));
      } else if (currentBaseFilter === 'Filmes') {
          filteredList = filteredList.filter(f => !f.tags.includes('Series') && !f.tags.includes('Livros'));
      } else if (currentBaseFilter === 'Livros') {
          filteredList = filteredList.filter(f => f.tags.includes('Livros'));
      }

      if (activeTags.size > 0) {
          filteredList = filteredList.filter(f => {
              return Array.from(activeTags).every(tag => f.tags.includes(tag));
          });
      }

      if(dynamicFilter){const {type,value}=dynamicFilter; filteredList=filteredList.filter(f=>{const v=f[type];return (Array.isArray(v)?v:String(v||'').split(/\s*[\/,]\s*/)).some(x=>String(x).trim()===value);});}
      const searchTerm = dom.search.box.value.toLowerCase().trim();
      if (searchTerm) {
          filteredList = filteredList.filter(f => {
            const titulo = (f.titulo || '').toLowerCase();
            const sinopse = (f.sinopse || '').toLowerCase();
            const elenco = (Array.isArray(f.elenco) ? f.elenco.join(', ') : (f.elenco || '')).toLowerCase();
            return titulo.includes(searchTerm) || elenco.includes(searchTerm) || sinopse.includes(searchTerm);
          });
      }

      mostrarFilmesGrid(filteredList);
      updateTagUI();
      
      // Escreve o título da página
      if (currentMenuFilter !== 'Todos') {
          const title = document.createElement('h2');
          title.className = 'section-title dynamic-title';
          title.textContent = currentMenuFilter;
          dom.displayArea.prepend(title);
      }
      
      // A MÁGICA: Manda desenhar os corações sempre que você pesquisar ou mudar de Tag!
      setTimeout(() => refreshIcons(), 10);
    }

    function setSearchOpen(open, focus=true) {
        dom.search.wrapper.classList.toggle('show', open);
        dom.header.classList.toggle('search-open', open);
        dom.search.toggleBtn.setAttribute('aria-expanded', String(open));
        dom.search.toggleBtn.title = open ? 'Fechar busca' : 'Buscar';
        dom.search.toggleBtn.setAttribute('aria-label', dom.search.toggleBtn.title);
        dom.search.toggleBtn.innerHTML = `<i data-lucide="${open ? 'x' : 'search'}"></i>`;
        refreshIcons();
        if (open && focus) dom.search.box.focus();
        else if (!open && dom.search.box.value) { dom.search.box.value = ''; if (currentView === 'grid') applyAllFilters(); }
    }
    function closeFlagDropdown() {
        dom.sideMenu.profileFlagDropdown.classList.remove('show');
        document.getElementById('flag-trigger').setAttribute('aria-expanded', 'false');
    }
    function updateProfileFlag(value) {
        const flag = value ? safeURL(value, 'assets/flag-none.svg') : 'assets/flag-none.svg';
        dom.sideMenu.profileFlagBtn.src = flag;
        dom.sideMenu.profilePic.classList.toggle('has-border', !!value);
    }

    function resetFilters() {
        dynamicFilter=null;
        currentBaseFilter = 'Todos';
        activeTags.clear();
        updateTagUI();
    }

async function toggleFavorite(titulo) {
      const idx = userData.favoritos.indexOf(titulo);
      let marcouComoAssistido = false;

      if (idx >= 0) {
          userData.favoritos.splice(idx, 1);
      } else {
          userData.favoritos.push(titulo);
          // A MÁGICA: Se favoritar, automaticamente marca como assistido (se já não estiver)
          if (!userData.assistidos.includes(titulo)) {
              userData.assistidos.push(titulo);
              marcouComoAssistido = true;
          }
      }
      
      await updateDoc(userDocRef, { 
          favoritos: userData.favoritos,
          assistidos: userData.assistidos 
      });
      
      syncFilmesWithUserData();
      
      if (marcouComoAssistido) {
          updateWatchedCounters();
      }

      const index = filmes.findIndex(f => f.titulo === titulo);
      if (dom.modal.bg.classList.contains("open") && index >= 0) updateModalButtons(index);
      
      // MÁGICA 2: Atualiza a cor dos corações na tela sem recarregar o site
      document.querySelectorAll('.card-base').forEach(card => {
          const cardTitle = card.querySelector('h3');
          if (card.dataset.filmeId === filmes.find(f => f.titulo === titulo)?.id || (cardTitle && cardTitle.textContent === titulo)) {
              const favBtn = card.querySelector('.favorite-heart');
              if (favBtn) {
                  const isFav = userData.favoritos.includes(titulo);
                  favBtn.classList.toggle('favorited', isFav);
                  const icon = favBtn.querySelector('svg');
                  if(icon) {
                      if(isFav) icon.classList.add('filled');
                      else icon.classList.remove('filled');
                  }
              }
          }
      });
      // A linha render() foi removida para parar de embaralhar a tela!
    }
    
    async function toggleAssistido(titulo) {
      const idx = userData.assistidos.indexOf(titulo);
      if (idx >= 0) userData.assistidos.splice(idx, 1);
      else userData.assistidos.push(titulo);
      await updateDoc(userDocRef, { assistidos: userData.assistidos });
      syncFilmesWithUserData();
      updateWatchedCounters(); 
      const index = filmes.findIndex(f => f.titulo === titulo);
      if (dom.modal.bg.classList.contains("open") && index >= 0) updateModalButtons(index);
      // A linha render() foi removida para parar de embaralhar a tela!
    }

    async function toggleQueroAssistir(titulo) {
      const idx = userData.quero.indexOf(titulo);
      if (idx >= 0) userData.quero.splice(idx, 1);
      else userData.quero.push(titulo);
      await updateDoc(userDocRef, { quero: userData.quero });
      syncFilmesWithUserData();
      const index = filmes.findIndex(f => f.titulo === titulo);
      if (dom.modal.bg.classList.contains("open") && index >= 0) updateModalButtons(index);
      // A linha render() foi removida para parar de embaralhar a tela!
    }

    async function setUserRating(titulo, rating) {
      const currentRating = userData.estrelas[titulo] || 0;
      userData.estrelas[titulo] = currentRating === rating ? 0 : rating;
      
      let marcouComoAssistido = false;
      let assistidosAtualizados = userData.assistidos;

      // Adiciona automaticamente aos assistidos se der uma nota e ainda não estiver
      if (rating > 0 && !userData.assistidos.includes(titulo)) {
          assistidosAtualizados.push(titulo);
          marcouComoAssistido = true;
      }

      await updateDoc(userDocRef, { 
          estrelas: userData.estrelas,
          assistidos: assistidosAtualizados
      });

      syncFilmesWithUserData();
      const index = filmes.findIndex(f => f.titulo === titulo);
      if (dom.modal.bg.classList.contains("open")) {
          renderStarsInModal(index);
          if(marcouComoAssistido) updateModalButtons(index);
          renderCommentsForMovie(titulo); 
      }
      if(marcouComoAssistido) updateWatchedCounters();
      
      // A linha render() foi removida para parar de embaralhar a tela!
    }
async function adicionarComentario(titulo) {
        const texto = dom.modal.commentInput.value.trim();
        if(!texto) return;
        if (!userData.comentarios) userData.comentarios = [];
        const novoComentario = { filme: titulo, rating: LiliesChatReply.rating(userData.estrelas[titulo]), texto: texto, mentions: community.mentions(dom.modal.commentInput), timestamp: Date.now() };
        const nextComments = [...userData.comentarios, novoComentario];
        try {
            await updateDoc(userDocRef, { comentarios: nextComments });
            userData.comentarios = nextComments;
            community.clearEditor(dom.modal.commentInput); 
            renderCommentsForMovie(titulo); 
        } catch(e) { customAlert("Erro ao publicar comentário.", "Erro"); }
    }

    async function deletarComentario(timestamp, titulo) {
        if(!(await customConfirm("Tem certeza que deseja excluir este comentário?", "Excluir"))) return;
        userData.comentarios = userData.comentarios.filter(c => c.timestamp !== timestamp);
        try {
            await updateDoc(userDocRef, { comentarios: userData.comentarios });
            if (dom.modal.bg.classList.contains("open")) renderCommentsForMovie(titulo); 
            if (currentView === 'amigos') mostrarAmigos();
        } catch(e) { customAlert("Erro ao excluir comentário.", "Erro"); }
    }

    async function renderCommentsForMovie(titulo) {
        dom.modal.commentsList.innerHTML = '<p style="color:#888; font-size: 13px;">Carregando comentários...</p>';
        try {
            const querySnapshot = await getDocs(query(collection(db, "usuarios"), where("isPublic", "==", true)));
            let todosComentarios = [];
            if (!userData.isPublic) for (const c of (userData.comentarios || []).filter(c => c.filme === titulo)) todosComentarios.push({uid:auth.currentUser.uid,nome:userData.apelido,foto:userData.foto,texto:c.texto,mentions:c.mentions||[],timestamp:c.timestamp,rating:LiliesChatReply.commentRating(c,userData.estrelas[titulo])});

            querySnapshot.forEach(doc => {
                const data = doc.data();
                if (data.isPublic || doc.id === auth.currentUser.uid) {
                    const userComments = data.comentarios || [];
                    const userRating = (data.estrelas && data.estrelas[titulo]) ? data.estrelas[titulo] : 0;
                    const movieComments = userComments.filter(c => c.filme === titulo);

                    movieComments.forEach(c => {
                        todosComentarios.push({
                            uid: doc.id,
                            nome: data.apelido || "Anônimo",
                            foto: data.foto || "assets/avatar.svg",
                            texto: c.texto,
                            mentions: c.mentions || [],
                            timestamp: c.timestamp,
                            rating: LiliesChatReply.commentRating(c,userRating)
                        });
                    });
                }
            });

            todosComentarios.sort((a, b) => b.timestamp - a.timestamp);

            dom.modal.commentsList.innerHTML = '';
            if(todosComentarios.length === 0) {
                dom.modal.commentsList.innerHTML = '<p style="color:#888; font-size: 13px; font-style: italic;">Ninguém comentou sobre ainda. Seja a primeira!</p>';
            } else {
                todosComentarios.forEach(c => {
                    const div = document.createElement('div');
                    div.className = 'comment-bubble';
                    
                    const isOwner = c.uid === auth.currentUser.uid;
                    const deleteBtnHtml = isOwner ? `<button class="delete-comment-btn" title="Excluir" aria-label="Excluir comentário">×</button>` : '';

                    div.innerHTML = `
                        <button type="button" class="avatar-link" data-profile-uid="${escapeHTML(c.uid || "")}" aria-label="Abrir perfil"><img src="${imageAttr(c.foto, "assets/avatar.svg")}" class="comment-pic" alt=""></button>
                        <div class="comment-content">
                            <div class="comment-header">
                                <strong>${escapeHTML(c.nome)}</strong>
                                <span class="comment-stars">${createStarsHTML(c.rating)}</span>
                                ${deleteBtnHtml}
                            </div>
                            <p>${escapeHTML(c.texto)}</p>
                            ${community.mentionHTML(c.mentions)}
                            <span class="comment-date">${new Date(c.timestamp).toLocaleDateString('pt-BR')}</span>
                        </div>
                    `;
                    
                    if (isOwner) {
                        div.querySelector('.delete-comment-btn').onclick = () => deletarComentario(c.timestamp, titulo);
                    }

                    dom.modal.commentsList.appendChild(div);
                });
            }
        } catch(e) {
            console.error("Erro ao carregar comentários:", e);
            dom.modal.commentsList.innerHTML = '<p style="color:red; font-size: 13px;">Erro ao carregar os comentários.</p>';
        }
    }


    function openSideMenu() { 
      dom.sideMenu.menu.classList.add('open'); 
      dom.sideMenu.overlay.style.display = 'block'; 
      document.body.classList.add('noscroll'); 
      // Esconde botão flutuante quando menu abre
      dom.chat.floatingBtn.style.display = 'none';
    }

    function closeSideMenu() { 
      dom.sideMenu.menu.classList.remove('open'); 
      dom.sideMenu.overlay.style.display = 'none'; 
      document.body.classList.remove('noscroll'); 
      // Mostra botão flutuante quando menu fecha
      if(auth.currentUser) dom.chat.floatingBtn.style.display = 'flex';
    }
    
    function ocultarContador() {
        const counter = document.getElementById('watched-counter');
        if (counter) counter.style.display = 'none';
    }

// Função global para clicar no número e abrir a lista
    window.abrirListaMenu = function(lista) {
        resetPageScroll();
        currentMenuFilter = lista; dynamicFilter=null; dom.search.box.value=''; setSearchOpen(false);
        currentBaseFilter = 'Todos'; // Reseta o topo
        activeTags.clear();
        currentView = 'grid';
        document.getElementById('watched-counter').style.display = 'block';
        applyAllFilters();
        if(dom.sideMenu.menu.classList.contains('open')) closeSideMenu();
    };

function updateWatchedCounters() {
        syncFilmesWithUserData();
        const assistidosFilmesSeries = filmes.filter(f => f.assistido && !f.tags.includes('Livros')).length;
        const totalFilmesSeries = filmes.filter(f => !f.tags.includes('Livros')).length;
        
        const lidosLivros = filmes.filter(f => f.assistido && f.tags.includes('Livros')).length;
        const totalLivros = filmes.filter(f => f.tags.includes('Livros')).length;
        
if(dom.sideMenu.watchBtn) {
            dom.sideMenu.watchBtn.innerHTML = `<i data-lucide="play" class="menu-icon"></i> Assistidos <span style="float:right; opacity:0.7; font-size:13px; font-weight:normal;">${assistidosFilmesSeries} / ${totalFilmesSeries}</span>`;
        }
        if(dom.sideMenu.lidosBtn) {
            dom.sideMenu.lidosBtn.innerHTML = `<i data-lucide="book-marked" class="menu-icon"></i> Lidos <span style="float:right; opacity:0.7; font-size:13px; font-weight:normal;">${lidosLivros} / ${totalLivros}</span>`;
        }
        setTimeout(() => refreshIcons(), 10);

        // Atualiza a barrinha de contagem da página principal (caso ativada)
        const mainHtml = `<span class="clickable-counter" onclick="abrirListaMenu('Assistidos')">Assistidos: ${assistidosFilmesSeries} / ${totalFilmesSeries}</span> &nbsp;&nbsp;|&nbsp;&nbsp; <span class="clickable-counter" onclick="abrirListaMenu('Lidos')">Lidos: ${lidosLivros} / ${totalLivros}</span>`;
        const mainCounter = document.getElementById('watched-counter');
        if (mainCounter) mainCounter.innerHTML = mainHtml;
    }

    function createClickableFilterHTML(type, data, joiner = ', ') {
        if (!data) return '';
        let items = [];

        if (Array.isArray(data)) {
            items = data;
        } else {
            items = String(data).split(/\s*[\/,]\s*/);
        }

        return items
            .map(item => {
                const cleanItem = item.trim();
                if (cleanItem) {
                    return `<span class="clickable-filter" data-filter-type="${type}" data-filter-value="${escapeHTML(cleanItem)}">${escapeHTML(cleanItem)}</span>`;
                }
                return null;
            })
            .filter(Boolean)
            .join(joiner);
    }

    function handleDynamicFilterClick(type, value) {
        fecharModal(); resetPageScroll(); currentMenuFilter='Todos'; resetFilters(); dom.search.box.value='';
        dynamicFilter={type,value}; ocultarContador(); applyAllFilters();
    }

let heroInterval; // Controla a troca de imagens da galeria

let navigationTitleId = "";
window.abrirModal = function(index, focus=true) {
      fecharChat(); 
      syncFilmesWithUserData();
      const f = filmes[index];
      if (!f) return;
      navigationTitleId=f.id;

// --- MÁGICA DA GALERIA HBO/NETFLIX (FADE SUAVE + BOTÃO) ---
      const heroEl = document.getElementById('modal-hero');
      const btnNextHero = document.getElementById('hero-next-btn'); // O novo botão
      
      if (heroInterval) clearInterval(heroInterval); 
      
      if (f.galleryImages && f.galleryImages.length > 0) {
          let currentImg = 0;
          heroEl.style.opacity = 1;
          heroEl.style.backgroundImage = `url(${JSON.stringify(safeURL(f.galleryImages[currentImg]))})`;
          
          if (f.galleryImages.length > 1) {
              btnNextHero.style.display = 'flex'; // Mostra a setinha se tiver + de 1 foto
              
              // Função isolada que faz a troca com fade
              const advanceImage = () => {
                  heroEl.style.opacity = 0; // 1. Escurece
                  setTimeout(() => {
                      currentImg = (currentImg + 1) % f.galleryImages.length; // Looping circular!
                      heroEl.style.backgroundImage = `url(${JSON.stringify(safeURL(f.galleryImages[currentImg]))})`;
                      heroEl.style.opacity = 1; // 2. Clareia
                  }, 400);
              };

              // O carrossel automático a cada 10s
              heroInterval = setInterval(advanceImage, 10000); 

              // Quando você clica na setinha manualmente:
              btnNextHero.onclick = () => {
                  advanceImage(); 
                  // Zera o cronômetro para não pular de foto 1 segundo depois de você clicar
                  clearInterval(heroInterval);
                  heroInterval = setInterval(advanceImage, 10000);
              };

          } else {
              btnNextHero.style.display = 'none'; // Esconde o botão se só tiver 1 foto
          }
      } else {
          heroEl.style.opacity = 1;
          heroEl.style.backgroundImage = `url(${JSON.stringify(safeURL(f.imagem))})`; 
          if(btnNextHero) btnNextHero.style.display = 'none';
      }

      const btnPlay = document.getElementById("modal-play-btn");
      const btnEdit = document.getElementById("modal-edit-btn");
      const btnDelete = document.getElementById("modal-delete-btn");

      if (btnPlay) {
          if (f.youtubeLink) {
              btnPlay.style.display = 'inline-block';
              btnPlay.onclick = () => { const url = safeURL(f.youtubeLink, ''); if (url) window.open(url, '_blank', 'noopener,noreferrer'); };
          } else {
              btnPlay.style.display = 'none';
          }
      }

if (btnEdit && btnDelete) {
          // O botão Editar agora fica visível e funcional para todos!
          btnEdit.style.display = 'inline-block';
          btnEdit.onclick = () => abrirModalEdicao(index);
          
          if (isAdmin) {
              // Apenas Admin pode Excluir
              btnDelete.style.display = 'inline-block';
              btnDelete.onclick = () => deletarFilme(index);
          } else {
              btnDelete.style.display = 'none';
          }
      }

      dom.modal.poster.src = safeURL(f.imagem);
      dom.modal.poster.onerror = () => { dom.modal.poster.onerror = null; dom.modal.poster.src = 'assets/poster-placeholder.svg'; };
      dom.modal.title.textContent = f.titulo;
      dom.modal.modalDurationDots.textContent = formatScreentimeText(f.screentime);
      dom.modal.sinopse.textContent = f.sinopse;

    const isLivro = f.tags && f.tags.includes('Livros');
      const elencoLabel = isLivro ? 'Autor(a)' : 'Elenco';
      const plataformaLabel = isLivro ? 'Editora' : 'Plataforma';

      const anoHTML = createClickableFilterHTML('ano', f.ano);
      const paisHTML = createClickableFilterHTML('pais', f.pais);
      const plataformaHTML = createClickableFilterHTML('plataforma', f.plataforma, ' / ');
      const elencoHTML = createClickableFilterHTML('elenco', f.elenco, ', ');
      const tagsHTML = createClickableFilterHTML('tags', f.tags, ', '); // PUXA AS TAGS AQUI

      dom.modal.info.innerHTML = `<strong>Ano:</strong> ${anoHTML} | <strong>País:</strong> ${paisHTML}<br><strong>${plataformaLabel}:</strong> ${plataformaHTML}<br><strong>${elencoLabel}:</strong> ${elencoHTML || 'Não informado'}<br><strong>Tags:</strong> ${tagsHTML || 'Nenhuma'}`;
      
      updateModalButtons(index);

      // Desliga a galeria antiga para não duplicar fotos
      dom.modal.inlineGalleryWrapper.style.display = 'none';

      dom.modal.favBtn.onclick = () => toggleFavorite(f.titulo);
      dom.modal.watchBtn.onclick = () => toggleAssistido(f.titulo);
      dom.modal.wantBtn.onclick = () => toggleQueroAssistir(f.titulo);

      renderStarsInModal(index);

      dom.modal.commentInput.value = ''; 
      dom.modal.submitCommentBtn.onclick = () => adicionarComentario(f.titulo);
      renderCommentsForMovie(f.titulo); 
      
      dom.modal.bg.classList.add("open");
      if(focus)dom.modal.closeBtn.focus();
    }

function updateModalButtons(index){
      const f = filmes[index];
      const isLivro = f.tags && f.tags.includes('Livros');
      const isSerie = f.tags && f.tags.includes('Series');
      // A mágica: Escolhe o ícone baseado na categoria!
      const watchIcon = isLivro ? 'book-marked' : (isSerie ? 'square-play' : 'clapperboard');
      
      dom.modal.favBtn.classList.toggle('active', f.favorito);
      dom.modal.favBtn.innerHTML = `<i data-lucide="heart" class="${f.favorito ? 'filled' : ''}"></i> ` + (f.favorito ? '' : '');
      
      dom.modal.watchBtn.classList.toggle('active', f.assistido);
      dom.modal.watchBtn.innerHTML = `<i data-lucide="${watchIcon}"></i> ` + (f.assistido ? (isLivro ? 'Lido' : 'Assistido') : (isLivro ? 'Marcar como lido' : 'Marcar como assistido'));
      
dom.modal.wantBtn.classList.toggle('active', f.queroAssistir);
      dom.modal.wantBtn.innerHTML = `<i data-lucide="${f.queroAssistir ? 'bookmark-check' : 'bookmark'}"></i> ` + (f.queroAssistir ? '' : '');
      // Manda o Lucide desenhar os novos ícones injetados
      setTimeout(() => refreshIcons(), 10);
    }

    function renderStarsInModal(index) {
      const filme = filmes[index];
      dom.modal.stars.innerHTML = '';
      for (let i = 1; i <= 5; i++) {
        const star = document.createElement('span');
        star.className = 'star';
        const chosen = i <= LiliesChatReply.rating(filme.userRating);
        star.textContent = chosen ? '★' : '☆';
        star.setAttribute('role','button'); star.tabIndex=0;
        star.setAttribute('aria-label',i+' de 5 estrelas');
        star.setAttribute('aria-pressed',String(chosen));
        if (chosen) star.classList.add('selected');
        star.onkeydown = e => {if(e.key==='Enter'||e.key===' '){e.preventDefault();star.click();}};
        star.onclick = () => setUserRating(filme.titulo, i);
        dom.modal.stars.appendChild(star);
      }
    }
    
    function fecharModal() {
        dom.modal.bg.classList.remove("open");
        if (typeof heroInterval !== 'undefined') clearInterval(heroInterval);
    }
async function deletarFilme(index) {
        const f = filmes[index];
        if (!(await customConfirm(`Tem certeza que deseja excluir o filme "${f.titulo}" do catálogo?`, "Excluir"))) return;
        try {
            dom.modal.deleteBtn.textContent = 'Excluindo...';
            await deleteDoc(doc(db, "filmes", f.id)); 
            filmes.splice(index, 1); 
            await customAlert("Excluído com sucesso!", "Sucesso");
            fecharModal();
            mostrarTelaInicial(); 
        } catch (error) { customAlert("Erro ao excluir.", "Erro");
        } finally { dom.modal.deleteBtn.textContent = 'Excluir'; }
    }

    function abrirModalEdicao(index) {
        const f = filmes[index];
        editingFilmeId = f.id; // Salva o ID que estamos editando
        
        // Preenche tudo no formulário do Administrador
        document.getElementById('admin-titulo').value = f.titulo || '';
        document.getElementById('admin-ano').value = f.ano || '';
        document.getElementById('admin-pais').value = f.pais || '';
        document.getElementById('admin-imagem').value = f.imagem || '';
        // Puxa as tags e descobre a categoria do item
        let tagsDoFilme = [...(f.tags || [])];
        let categoriaSelecionada = 'Filmes';
        
        if (tagsDoFilme.includes('Livros')) {
            categoriaSelecionada = 'Livros';
            tagsDoFilme = tagsDoFilme.filter(t => t !== 'Livros');
        } else if (tagsDoFilme.includes('Series')) {
            categoriaSelecionada = 'Series';
            tagsDoFilme = tagsDoFilme.filter(t => t !== 'Series');
        } else {
            tagsDoFilme = tagsDoFilme.filter(t => t !== 'Filmes'); // Limpa se for filme normal
        }
        
document.getElementById('admin-categoria').value = categoriaSelecionada;
        
        // Atualiza as tags visuais selecionadas
        tagsSelecionadasAdmin.clear();
        tagsDoFilme.forEach(t => {
            tagsSelecionadasAdmin.add(t);
        });
        document.querySelectorAll('.admin-tag-option').forEach(el => {
            el.classList.toggle('active', tagsSelecionadasAdmin.has(el.textContent));
        });
        atualizarPreviewTagsAdmin();

        document.getElementById('admin-screentime').value = ({'Médio':'Medium','medio':'Medium','médio':'Medium','Longo':'Long','longo':'Long','Curto':'Curto','curto':'Curto'}[f.screentime] || f.screentime || 'Medium');
        document.getElementById('admin-elenco').value = f.elenco || '';
        document.getElementById('admin-plataforma').value = f.plataforma || '';
        document.getElementById('admin-youtube').value = f.youtubeLink || '';
        document.getElementById('admin-sinopse').value = f.sinopse || '';
        
        document.getElementById('admin-gallery-1').value = f.galleryImages && f.galleryImages[0] ? f.galleryImages[0] : '';
        document.getElementById('admin-gallery-2').value = f.galleryImages && f.galleryImages[1] ? f.galleryImages[1] : '';
        document.getElementById('admin-gallery-3').value = f.galleryImages && f.galleryImages[2] ? f.galleryImages[2] : '';
        
        // Simula a digitação para as imagens aparecerem
        ['admin-imagem', 'admin-gallery-1', 'admin-gallery-2', 'admin-gallery-3'].forEach(id => {
            const el = document.getElementById(id);
            if(el) el.dispatchEvent(new Event('input'));
        });

        document.querySelector('#modal-admin-bg h2').textContent = "Editar";
        document.getElementById('salvar-novo-filme').textContent = "Atualizar";

        fecharModal(); 
        document.getElementById('modal-admin-bg').style.display = 'flex';
    }

    document.addEventListener('click', (event) => {
      if (currentView !== 'home') return;
      const card = event.target.closest('#filmes-display-area .linha-horizontal .card-base');
      if (!card) return;
      const film = filmes.find(f => f.id === card.dataset.filmeId);
      if (!film) return;
      event.stopPropagation();
      if (event.target.closest('.favorite-heart')) toggleFavorite(film.titulo);
      else { const i = filmes.findIndex(f => f.id === film.id); if (i >= 0) abrirModal(i); }
    });
    document.addEventListener('keydown', (event) => {
      if (currentView !== 'home') return;
      const card = event.target.closest('#filmes-display-area .linha-horizontal .card-base');
      if (card && event.target === card && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); card.click(); }
    });

    const community = window.LiliesCommunity({
      films: () => filmes, me: () => ({...userData, uid: auth.currentUser?.uid}), admin: () => isAdmin,
      active: () => currentView === 'amigos' && !!auth.currentUser,
      openTitle: id => { const index = filmes.findIndex(f => f.id === id); if (index >= 0) abrirModal(index); },
      go: () => { resetPageScroll(); activeTags.clear(); currentView = 'amigos'; dynamicFilter=null; dom.destaque.style.display = 'none'; ocultarContador(); updateTagUI(); },
      scrollTop: resetPageScroll,
      root: dom.displayArea, escape: escapeHTML, safeURL, icons: refreshIcons,
      alert: (m) => customAlert(m), confirm: (m) => customConfirm(m),
      async profiles() { const snap = await getDocs(query(collection(db, 'usuarios'), where('isPublic','==',true))); return snap.docs.map(d => ({...d.data(), uid:d.id})); },
      uploadProfilePhoto,
      async saveProfile(data) { await updateDoc(userDocRef, data); Object.assign(userData, data); dom.sideMenu.profileName.textContent = userData.apelido; dom.sideMenu.profilePic.src = safeURL(userData.foto, "assets/avatar.svg"); updateProfileFlag(userData.bandeira); },
      async list(name, field, value) { const ref = collection(db, name); const snap = await getDocs(field ? query(ref, where(field,'==',value)) : ref); return snap.docs.map(d => ({...d.data(), id:d.id})); },
      async read(name,id) { const snap=await getDoc(doc(db,name,id)); return snap.exists() ? {...snap.data(),id} : null; },
      async create(name,data) { const ref=await addDoc(collection(db,name),data);const kind={liliesReplies:"reply",liliesClubMessages:"clubChat"}[name];if(kind)notifyEvent(kind,ref.id);return ref; },
      async put(name,id,data) { await setDoc(doc(db,name,id),data);const kind={liliesLikes:"like",liliesClubs:"club"}[name];if(kind)notifyEvent(kind,id); },
      async remove(name,id) { return deleteDoc(doc(db,name,id)); },
      watch(name,field,value,cb,fail) { return onSnapshot(query(collection(db,name),where(field,'==',value)), snap => cb(snap.docs.map(d=>({...d.data(),id:d.id}))), fail); }
    });
    let noticeCatalogReady=false,noticeOpening=false,announcementGeneration=0,announcementNavigationId="";
    async function showAnnouncements(id=''){
      const uid=auth.currentUser?.uid;if(!uid)return false;
      const generation=++announcementGeneration;announcementNavigationId=id;
      document.getElementById('lilies-announcements-dialog')?.remove();
      const dialog=document.createElement('dialog');dialog.id='lilies-announcements-dialog';dialog.className='lilies-announcements-dialog';
      dialog.innerHTML=`<header><div><small>LILIES</small><h2>Avisos</h2></div><button type="button" data-close aria-label="Fechar">×</button></header><div class="announcement-body"><div class="announcement-content" aria-live="polite">Carregando…</div>${!id&&isAdmin?`<form class="announcement-compose"><h3>Publicar aviso</h3><label>Título<input name="title" maxlength="80" required placeholder="ATUALIZAÇÃO V7"></label><label>Mensagem<textarea name="message" maxlength="3000" rows="6" required placeholder="Escreva as novidades..."></textarea></label><small>O título pode aparecer na tela bloqueada. O aviso fica disponível a todas as pessoas conectadas ao Lilies; o push vai aos aparelhos que ativaram avisos da administração.</small><label class="announcement-confirm"><input type="checkbox" required> Confirmo a publicação para a comunidade.</label><button type="submit" class="social-btn primary">Publicar e notificar</button><p class="announcement-status" role="status"></p></form>`:''}</div>`;
      document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();});
      const active=()=>dialog.isConnected&&auth.currentUser?.uid===uid&&generation===announcementGeneration;
      const content=dialog.querySelector('.announcement-content');
      const showEntry=(entry)=>{content.replaceChildren();const article=document.createElement('article');article.className='announcement-entry';const title=document.createElement('h2'),time=document.createElement('small'),body=document.createElement('p'),back=document.createElement('button');title.textContent=entry.title;time.textContent=new Date(entry.timestamp).toLocaleString('pt-BR');body.textContent=entry.message;back.type='button';back.textContent='Ver todos os avisos';back.className='social-btn';back.onclick=()=>showAnnouncements();article.append(title,time,body,back);content.append(article);};
      async function load(){try{if(id){const snap=await getDoc(doc(db,'liliesAnnouncements',id));if(!active())return false;if(!snap.exists()){content.textContent='Este aviso não está mais disponível.';return false;}showEntry(snap.data());}else{const snap=await getDocs(query(collection(db,'liliesAnnouncements'),orderBy('timestamp','desc'),limit(30)));if(!active())return false;content.replaceChildren();if(snap.empty)content.textContent='Nenhum aviso publicado ainda.';for(const item of snap.docs){const entry=item.data(),b=document.createElement('button'),t=document.createElement('strong'),d=document.createElement('small');b.type='button';b.className='announcement-row';t.textContent=entry.title;d.textContent=new Date(entry.timestamp).toLocaleDateString('pt-BR');b.append(t,d);b.onclick=()=>showAnnouncements(item.id);content.append(b);}}return true;}catch(e){if(active())content.textContent='Não foi possível carregar os avisos. Confira a conexão e as novas regras do Firestore.';return false;}}
      const form=dialog.querySelector('form');if(form){let sending=false;let attemptId='';form.onsubmit=async e=>{e.preventDefault();if(sending||!active())return;sending=true;const b=form.querySelector('[type=submit]'),status=form.querySelector('.announcement-status');b.disabled=true;status.textContent='Publicando…';try{attemptId ||= crypto.randomUUID();const result=await requestPush('announcement',attemptId,{title:form.elements.title.value,message:form.elements.message.value});if(!active())return;if(result?.published){status.textContent=result.deliveryUnknown?'Aviso publicado. Não foi possível confirmar a entrega do push.':`Aviso publicado. ${result.sent||0} aparelho(s) aceito(s) pelo FCM; ${result.failed||0} falha(s).`;form.reset();attemptId='';await load();}else if(result?.throttled){status.textContent='Limite de envio atingido. Aguarde pelo menos um minuto ou a renovação da cota diária.';}else status.textContent='Envio não confirmado. Consulte o histórico antes de repetir.';}catch(e){if(active())status.textContent=e.message+' Confira o histórico antes de repetir.';}finally{sending=false;b.disabled=false;}};form.addEventListener('input',()=>{if(!sending)attemptId='';});}
      return await load();
    }
    async function openNoticeDestination(data){
      const r=window.LiliesPush.route(data),uid=auth.currentUser?.uid;if(!r||!uid)return false;
      try{if(dom.sideMenu.menu.classList.contains('open'))closeSideMenu();if(dom.chat.sidebar.classList.contains('open'))fecharChat();if(dom.modal.bg.classList.contains('open'))fecharModal();
        if(r.destination==='announcement'){await showAnnouncements(r.refId);return true;}
        let found=false;if(r.destination==='chat'){abrirChat();found=true;}else if(r.destination==='title'){const i=filmes.findIndex(f=>f.id===r.refId);if(i>=0){abrirModal(i);found=true;}}else if(r.destination==='post'){found=await community.openPostNotice(r.refId,r.showReplies);}else if(r.destination==='club'){found=await community.openClubNotice(r.refId,r.episode);}
        if(!found&&auth.currentUser?.uid===uid)await customAlert('Este conteúdo foi removido ou não está disponível no momento.');return found;
      }catch(e){console.error('Lilies: abrir notificação',e);if(auth.currentUser?.uid===uid)await customAlert('Não foi possível abrir o conteúdo. Confira a conexão.');return false;}
    }
    async function consumeNoticeURL(){if(!sessionReady||!noticeCatalogReady||!auth.currentUser||noticeOpening)return;const r=window.LiliesPush.fromURL(location.href);if(!r)return;noticeOpening=true;try{const u=new URL(location.href);for(const k of ['notice','id','episode','replies'])u.searchParams.delete(k);history.replaceState(history.state,'',u.href);await openNoticeDestination(r);}finally{noticeOpening=false;}}
    navigator.serviceWorker?.addEventListener('message',e=>{
      if(e.data?.type!=='lilies-open-notice')return;
      try{const u=new URL(e.data.url,location.href);if(u.origin!==location.origin)return;const r=window.LiliesPush.fromURL(u.href);if(!r)return;if(sessionReady&&auth.currentUser)void openNoticeDestination(r);else history.replaceState(history.state,'',u.href);e.ports?.[0]?.postMessage('ok');}catch{}
    });
    function mostrarAmigos() { return community.open(); }
    async function openPersonProfile(uid) {
      if (!uid || !auth.currentUser) return;
      // A comunidade só carrega perfis públicos e o próprio perfil.
      if(dom.sideMenu.menu.classList.contains('open')) closeSideMenu();
      if(dom.chat.sidebar.classList.contains('open')) fecharChat();
      if(dom.modal.bg.classList.contains('open')) fecharModal();
      await community.open('profile', uid);
    }
    document.addEventListener('click', e => {
      const button=e.target.closest('[data-profile-uid],#own-profile-link');
      if(!button) return;
      e.preventDefault();
      openPersonProfile(button.id==='own-profile-link'?auth.currentUser?.uid:button.dataset.profileUid);
    });

    community.bindEditor(dom.chat.input);
    community.bindEditor(dom.modal.commentInput);
    const fontSetting = document.getElementById('font-size-setting');
    function applyFontSize(value) { const size = ['small','medium','large'].includes(value) ? value : 'medium'; document.documentElement.dataset.fontSize = size; fontSetting.value = size; }
    applyFontSize(localStorage.getItem('lilies_font_size') || 'medium');
    fontSetting.addEventListener('change', () => { applyFontSize(fontSetting.value); localStorage.setItem('lilies_font_size',fontSetting.value); });
    const searchMedia = matchMedia('(min-width: 1051px)');
    function placeSearch() { const parent = searchMedia.matches ? document.querySelector('.header-right') : document.querySelector('.header-left'); if (searchMedia.matches) parent.insertBefore(dom.search.wrapper,dom.search.toggleBtn); else parent.append(dom.search.wrapper); }
    placeSearch(); searchMedia.addEventListener('change',placeSearch);
    function init() {
    dom.auth.section.style.display = "none";
    if (uiInitialized) { dom.main.style.display = 'block'; syncFilmesWithUserData(); updateWatchedCounters(); popularTags(); currentView='home'; dom.chat.floatingBtn.style.display = "flex"; return; }
    uiInitialized = true;
      dom.main.style.display = "block";
      syncFilmesWithUserData();
      updateWatchedCounters(); 
      popularTags();
      currentView='home';
      
      
      if(auth.currentUser) dom.chat.floatingBtn.style.display = 'flex';
       // EVENTOS DO PAINEL ADMIN
      const btnAddFilme = document.getElementById('btn-add-filme');
      const modalAdmin = document.getElementById('modal-admin-bg');
      const btnCloseAdmin = document.getElementById('admin-close');
      const btnSalvarAdmin = document.getElementById('salvar-novo-filme');
        // FUNÇÃO DE PREVIEW DE IMAGENS (ADMIN)
      const setupPreview = (inputId, previewId) => {
          const input = document.getElementById(inputId);
          const preview = document.getElementById(previewId);
          if(input && preview) {
              input.addEventListener('input', () => {
                  if (input.value.trim() !== "") {
                      preview.src = input.value;
                      preview.style.display = 'block';
                  } else {
                      preview.style.display = 'none';
                  }
              });
          }
      };
      setupPreview('admin-imagem', 'preview-poster');
      setupPreview('admin-gallery-1', 'preview-g1');
      setupPreview('admin-gallery-2', 'preview-g2');
      setupPreview('admin-gallery-3', 'preview-g3');
      // NOVO SISTEMA DE TAGS EM POP-UP
      const modalTagsAdmin = document.getElementById('modal-tags-admin-bg');
      const adminTagsPopupContent = document.getElementById('admin-tags-popup-content');
      const adminTagsContainer = document.getElementById('admin-tags-container');
      
      if (adminTagsPopupContent && adminTagsContainer) {
          adminTagsPopupContent.innerHTML = '';
          tagsPreDefinidas.forEach(tag => {
              const el = document.createElement('span');
              el.className = 'dropdown-tag admin-tag-option';
              el.textContent = tag;
              
              // Deixei a tag mais "gordinha" para ficar perfeito de clicar!
              el.style.padding = '8px 15px'; 
              el.style.fontSize = '14px';
              
              el.onclick = (e) => {
                  e.stopPropagation();
                  if(tagsSelecionadasAdmin.has(tag)) {
                      tagsSelecionadasAdmin.delete(tag);
                      el.classList.remove('active');
                  } else {
                      tagsSelecionadasAdmin.add(tag);
                      el.classList.add('active');
                  }
                  atualizarPreviewTagsAdmin();
              };
              adminTagsPopupContent.appendChild(el);
          });

          // Abrir o pop-up
          adminTagsContainer.onclick = (e) => {
              e.preventDefault();
              modalTagsAdmin.style.display = 'flex';
          };
          
          // Fechar o pop-up (no X ou no Pronto)
          document.getElementById('close-tags-admin').onclick = () => {
              modalTagsAdmin.style.display = 'none';
          };
          document.getElementById('confirm-tags-admin').onclick = () => {
              modalTagsAdmin.style.display = 'none';
          };
      }
if (btnAddFilme) {
          btnAddFilme.onclick = () => {
              editingFilmeId = null; // Garante que é um novo
              document.querySelector('#modal-admin-bg h2').textContent = isAdmin ? "Cadastrar no Catálogo" : "Sugerir Título";
              btnSalvarAdmin.textContent = isAdmin ? "Salvar no Catálogo" : "Enviar Sugestão";
              document.querySelectorAll('#modal-admin-bg input, #modal-admin-bg textarea').forEach(input => input.value = '');
    
              document.getElementById('admin-categoria').value = 'Filmes';
              
              document.querySelectorAll('#modal-admin-bg img').forEach(img => img.style.display = 'none');
tagsSelecionadasAdmin.clear();
              document.querySelectorAll('.admin-tag-option').forEach(el => el.classList.remove('active'));
              atualizarPreviewTagsAdmin();              
              // A MÁGICA VOLTOU AQUI: Este comando faz a janela aparecer!
              modalAdmin.style.display = 'flex'; 
              
              closeSideMenu();
          };
      }
      
      if (btnCloseAdmin) {
          btnCloseAdmin.onclick = () => {
              modalAdmin.style.display = 'none';
          };
      }

 if (btnSalvarAdmin) {
          btnSalvarAdmin.onclick = async () => {
              const titulo = document.getElementById('admin-titulo').value.trim();
              if (!titulo) return customAlert("Informe o título para continuar.");
              
              const categoriaSelecionada = document.getElementById('admin-categoria').value;
 const tagsArray = Array.from(tagsSelecionadasAdmin);
              
              // A MÁGICA: Embutir a categoria secreta nas tags
              if (!tagsArray.includes(categoriaSelecionada)) {
                  tagsArray.push(categoriaSelecionada);
              }
              
              const urlsGaleria = [
                  document.getElementById('admin-gallery-1').value.trim(),
                  document.getElementById('admin-gallery-2').value.trim(),
                  document.getElementById('admin-gallery-3').value.trim()
              ].filter(url => url !== "");

              const novoFilme = {
                  titulo: titulo,
                  ano: document.getElementById('admin-ano').value.trim(),
                  pais: document.getElementById('admin-pais').value.trim(),
                  imagem: document.getElementById('admin-imagem').value.trim(),
                  tags: tagsArray,
                  screentime: document.getElementById('admin-screentime').value,
                  elenco: document.getElementById('admin-elenco').value.trim(),
                  plataforma: document.getElementById('admin-plataforma').value.trim(),
                  sinopse: document.getElementById('admin-sinopse').value.trim(),
                  youtubeLink: document.getElementById('admin-youtube').value.trim(),
                  galleryImages: urlsGaleria,
                  favorito: false, 
                  assistido: false,
                  userRating: 0,
                  queroAssistir: false
              };

try {
                  btnSalvarAdmin.textContent = "Salvando...";
                  if (editingFilmeId) {
                      if (isAdmin) {
                          await updateDoc(doc(db, "filmes", editingFilmeId), novoFilme);
                          novoFilme.id = editingFilmeId;
                          const idx = filmes.findIndex(f => f.id === editingFilmeId);
                          if (idx !== -1) filmes[idx] = novoFilme;
                          await customAlert("Atualizado com sucesso no catálogo!", "Sucesso");
                      } else {
                          novoFilme.sugeridoPor = userData.apelido || "Anônimo";
                          novoFilme.sugeridoUid = auth.currentUser.uid;
                          novoFilme.isEdit = true;
                          novoFilme.filmeId = editingFilmeId; 
                          await addDoc(collection(db, "sugestoes"), novoFilme);
                          await customAlert("Sua sugestão de edição foi enviada para aprovação! Obrigada ❤", "Recebido");
                      }
                  } else {
                      if (isAdmin) {
                          const docRef = await addDoc(collection(db, "filmes"), novoFilme);
                          novoFilme.id = docRef.id;
                          notifyEvent("catalog",docRef.id);
                          filmes.push(novoFilme);
                          await customAlert("Adicionado ao catálogo com sucesso!", "Sucesso");
                      } else {
                          novoFilme.sugeridoPor = userData.apelido || "Anônimo";
                          novoFilme.sugeridoUid = auth.currentUser.uid;
                          await addDoc(collection(db, "sugestoes"), novoFilme);
                          await customAlert("Sua sugestão foi enviada para aprovação! Obrigada ❤", "Recebido");
                      }
                  }
                  filmes.sort((a, b) => a.titulo.localeCompare(b.titulo));
                  popularTags();
                  mostrarTelaInicial(); 
                  document.querySelectorAll('#modal-admin-bg input, #modal-admin-bg textarea').forEach(input => input.value = '');
                  document.querySelectorAll('#modal-admin-bg img').forEach(img => img.style.display = 'none');
                  modalAdmin.style.display = 'none';

              } catch (e) {
                  customAlert("Erro ao enviar. Tente novamente.", "Erro");
              } finally {
                  btnSalvarAdmin.textContent = isAdmin ? "Salvar no Catálogo" : "Enviar Sugestão";
              }
          }; // <-- ADICIONE ESTA LINHA (Fecha o onclick)
      } // <-- ADICIONE ESTA LINHA (Fecha o if do botão)

      // EVENTOS DO CHAT
      dom.chat.floatingBtn.addEventListener('click', abrirChat);
      dom.chat.sendBtn.addEventListener('click', enviarMensagemChat);   
      dom.chat.input.addEventListener('keydown', (e) => {
          if(e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              enviarMensagemChat();
          }
      });
      dom.chat.closeBtn.addEventListener('click', fecharChat);

      const flagTrigger = document.getElementById('flag-trigger');
      flagTrigger.addEventListener('click', (e) => {
          e.stopPropagation();
          const open = dom.sideMenu.profileFlagDropdown.classList.toggle('show');
          flagTrigger.setAttribute('aria-expanded', String(open));
      });
      dom.sideMenu.flagOptions.forEach(opt => {
          opt.addEventListener('click', async (e) => {
              const selectedFlag = e.currentTarget.dataset.flag;
              closeFlagDropdown();
              if (!userDocRef) return;
              try {
                  await updateDoc(userDocRef, { bandeira: selectedFlag });
                  userData.bandeira = selectedFlag;
                  updateProfileFlag(selectedFlag);
              } catch (error) { showError(error, 'Não foi possível salvar a bandeira.'); }
          });
      });

      dom.search.box.addEventListener("input", () => {
          if (currentView !== 'grid') { resetPageScroll(); currentBaseFilter = 'Todos'; currentMenuFilter = 'Todos'; activeTags.clear(); dynamicFilter=null; ocultarContador(); }
          applyAllFilters();
      });
      const openHome=()=>{resetPageScroll();dom.search.box.value='';setSearchOpen(false);ocultarContador();mostrarTelaInicial();};
      document.getElementById('home-brand')?.addEventListener('click',openHome);
      document.getElementById('nav-home').addEventListener('click',openHome);
      document.getElementById('nav-catalog').addEventListener('click',()=>{resetPageScroll();dom.search.box.value='';setSearchOpen(false);currentMenuFilter='Todos';currentView='grid';resetFilters();ocultarContador();applyAllFilters();});

      dom.modal.info.addEventListener('click', e => {
        if (e.target.classList.contains('clickable-filter')) {
            const type = e.target.dataset.filterType;
            const value = e.target.dataset.filterValue;
            handleDynamicFilterClick(type, value);
        }
      });
      
      dom.modal.closeBtn.addEventListener("click", fecharModal);
      
      document.addEventListener("keydown", (e) => { 
          if(e.key === "Escape") {
              if (dom.search.wrapper.classList.contains('show')) setSearchOpen(false);
              closeFlagDropdown();
              dom.tags.dropdownContent.classList.remove('show');
              if (dom.modal.bg.classList.contains("open")) fecharModal(); 
              if (dom.chat.sidebar.classList.contains("open")) fecharChat(); 
          }
      });

      // ==========================================
      // MAGIA DOS GESTOS (SWIPES DO TELEMÓVEL)
      // ==========================================
      let touchStartX = 0;
      let touchStartY = 0;

      document.addEventListener('touchstart', e => {
          touchStartX = e.changedTouches[0].screenX;
          touchStartY = e.changedTouches[0].screenY;
      }, { passive: true });

      document.addEventListener('touchend', e => {
          const touchEndX = e.changedTouches[0].screenX;
          const touchEndY = e.changedTouches[0].screenY;
          
          const deltaX = touchEndX - touchStartX;
          const deltaY = touchEndY - touchStartY;
          
          // Se o movimento for mais vertical do que horizontal (scroll de página), 
          // ou for um puxão muito curtinho, ignoramos.
          if (Math.abs(deltaY) > Math.abs(deltaX) || Math.abs(deltaX) < 50) return;

          // Proteção: Não aciona se a pessoa estiver a rolar a lista de filmes na horizontal
          if (e.target.closest('.linha-horizontal, .amigo-list-selector, .admin-gallery-mini-grid, input, textarea')) return;

          const isMenuOpen = dom.sideMenu.menu.classList.contains('open');
          const isChatOpen = dom.chat.sidebar.classList.contains('open');
          const isModalOpen = dom.modal.bg.classList.contains('open');

          if (deltaX > 0) {
              // 👉 DESLIZAR PARA A DIREITA
              if (isMenuOpen) {
                  closeSideMenu(); // Fecha o menu (empurra de volta para a direita)
              } else if (!isChatOpen && !isModalOpen && touchStartX >= 28 && touchStartX < 80) {
                  // Abre o Chat (Se puxar a partir da borda esquerda)
                  abrirChat();
              }
          } else {
              // 👈 DESLIZAR PARA A ESQUERDA
              if (isChatOpen) {
                  fecharChat(); // Fecha o chat (empurra de volta para a esquerda)
              } else if (isModalOpen) {
                  fecharModal(); // Fecha os detalhes do filme (empurra para a esquerda)
              } else if (!isMenuOpen && touchStartX > window.innerWidth - 80 && touchStartX <= window.innerWidth - 28) {
                  // Abre o Menu (Se puxar a partir da borda direita)
                  openSideMenu();
              }
          }
      }, { passive: true });

      dom.sideMenu.openBtn.addEventListener('click', openSideMenu);
      dom.sideMenu.closeBtn.addEventListener('click', closeSideMenu);
      dom.sideMenu.overlay.addEventListener('click', closeSideMenu);
      dom.sideMenu.logoutBtn.addEventListener('click', logoutPush);
      dom.search.toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          setSearchOpen(!dom.search.wrapper.classList.contains('show'));
      });
      dom.tags.dropdownBtn.onclick = (e) => {
          e.stopPropagation();
          const wasOpen = dom.tags.dropdownContent.classList.contains('show');
          dom.tags.dropdownContent.classList.toggle('show', !wasOpen);
      };
      
      document.addEventListener('click', (e) => {
          if (!e.target.closest('#dropdown-container') && dom.tags.dropdownContent.classList.contains('show')) {
              dom.tags.dropdownContent.classList.remove('show');
          }
          if (!e.target.closest('#flag-selector')) closeFlagDropdown();
          // Fechar Gaveta de Stickers ao clicar fora
          const stickerDrawer = document.getElementById('chat-sticker-drawer');
          const clipBtn = document.getElementById('chat-clip-btn');
          if (stickerDrawer && stickerDrawer.style.display === 'block' && !stickerDrawer.contains(e.target) && !clipBtn.contains(e.target)) {
              stickerDrawer.style.display = 'none';
          }
          
// --- MÁGICA: FECHAR MODAIS LATERAIS AO CLICAR FORA ---
          // Fechar Detalhes do Filme
          if (dom.modal.bg.classList.contains('open')) {
              // Só fecha se o clique não for na aba, capa, destaque E NÃO FOR NO POP-UP DE AVISO
              if (!e.composedPath().includes(dom.modal.bg) && !e.target.closest('.card-base') && !e.target.closest('#destaque-ver-mais') && !e.target.closest('.mini-comment-card') && !e.target.closest('[data-mention-id], [data-social=title]') && !e.target.closest('#custom-modal-bg')) {
                  fecharModal();
              }
          }
          // Fechar Chat Global
          if (dom.chat.sidebar.classList.contains('open')) {
              // Só fecha se o clique não for no chat, no botão de abrir E NÃO FOR NO POP-UP DE AVISO
              if (!e.composedPath().includes(dom.chat.sidebar) && !e.target.closest('.floating-chat-btn') && !e.target.closest('#custom-modal-bg')) {
                  fecharChat();
              }
          }
      });
      
const createSideMenuFilterHandler = (statusText) => () => {
        resetPageScroll();
        currentMenuFilter = statusText; dynamicFilter=null; dom.search.box.value=''; setSearchOpen(false);
        currentBaseFilter = 'Todos'; // Reseta o topo para mesclar certinho
        activeTags.clear();
        currentView = 'grid';
        if (statusText === 'Assistidos' || statusText === 'Lidos') {
            document.getElementById('watched-counter').style.display = 'block';
        } else {
            ocultarContador();
        }
        applyAllFilters();
        closeSideMenu();
        resetPageScroll();
      };

      dom.sideMenu.favBtn.onclick = createSideMenuFilterHandler('Favoritos');
      dom.sideMenu.watchBtn.onclick = createSideMenuFilterHandler('Assistidos');
      dom.sideMenu.lidosBtn.onclick = createSideMenuFilterHandler('Lidos');
      dom.sideMenu.wantBtn.onclick = createSideMenuFilterHandler('Lista');
      dom.sideMenu.amigosBtn.onclick = () => {
          dom.search.box.value="";setSearchOpen(false);mostrarAmigos();
          closeSideMenu();
      };
      dom.sideMenu.aprovacoesBtn.onclick = () => {
          resetPageScroll();
          mostrarAprovacoes();
          closeSideMenu();
      };

      dom.sideMenu.watchBtn.addEventListener("click", () => {
        document.getElementById('watched-counter').style.display = 'block';
      });
      
      dom.sideMenu.favBtn.addEventListener("click", ocultarContador);
      dom.sideMenu.wantBtn.addEventListener("click", ocultarContador);
      dom.sideMenu.lidosBtn.addEventListener("click", () => {
        document.getElementById('watched-counter').style.display = 'block';
      });

// --- LÓGICA INVERTIDA DO TEMA ---
      const savedTheme = localStorage.getItem('saficos_theme');
      
      // Se a pessoa tinha salvo o escuro antes, liga o botão e tira o claro
      if (savedTheme === 'dark') {
          document.body.classList.remove('light-theme');
          dom.sideMenu.themeToggle.checked = true;
      } else {
          // Por padrão (ou se salvou claro), garante que o claro está ativo e o botão desligado
          document.body.classList.add('light-theme');
          dom.sideMenu.themeToggle.checked = false;
      }

      // Quando clica no interruptor
      dom.sideMenu.themeToggle.addEventListener('change', (e) => {
          if (e.target.checked) {
              // Se ligou o botão, tira a classe clara (o site volta ao CSS escuro base)
              document.body.classList.remove('light-theme');
              localStorage.setItem('saficos_theme', 'dark');
          } else {
              // Se desligou o botão, adiciona a classe clara
document.body.classList.add('light-theme');
              localStorage.setItem('saficos_theme', 'light');
          }
      });

      // --- MENU DE CONFIGURAÇÕES ---
      const modalSettings = document.getElementById('modal-settings-bg');
      document.getElementById('settings-btn').addEventListener('click', () => {
          modalSettings.style.display = 'flex';
          closeSideMenu();
      });
      document.getElementById('settings-close').addEventListener('click', () => {
          modalSettings.style.display = 'none';
      });

      // Preferências individuais deste aparelho.
      for(const el of pushControls())el.addEventListener('change',e=>changePush(el.dataset.pushKind,e.target.checked));

    } // FIM DA FUNÇÃO INIT

// --- ALTERNAR ENTRE LOGIN E CADASTRO ---
    document.getElementById('go-to-register').onclick = (e) => {
        e.preventDefault();
        document.getElementById('login-form-container').style.display = 'none';
        document.getElementById('register-form-container').style.display = 'block';
    };
    
    document.getElementById('go-to-login').onclick = (e) => {
        e.preventDefault();
        document.getElementById('register-form-container').style.display = 'none';
        document.getElementById('login-form-container').style.display = 'block';
    };

    refreshIcons();

    // Enter nos formulários de acesso, inclusive no celular.
    [['auth-email','auth-password','login-btn'], ['reg-email','reg-password','register-btn']].forEach(([emailId,passwordId,buttonId]) => {
      [emailId,passwordId].forEach(id => document.getElementById(id)?.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); document.getElementById(buttonId)?.click(); }
      }));
    });

    // --- FUNÇÃO DE LOGIN ---
    dom.auth.loginBtn.onclick = async () => {
      dom.auth.errorDisplay.style.color = '#db1f20'; // Garante a cor vermelha para erros
      dom.auth.errorDisplay.textContent = '';
      try {
        await signInWithEmailAndPassword(auth, dom.auth.emailInput.value, dom.auth.passwordInput.value);
      } catch (e) {
        switch(e.code) {
            case 'auth/user-not-found':
            case 'auth/wrong-password':
            case 'auth/invalid-credential':
                dom.auth.errorDisplay.textContent = 'Email ou senha inválidos.';
                break;
            default:
                dom.auth.errorDisplay.textContent = 'Erro no login: ' + e.message;
        }
      }
    };

    // --- FUNÇÃO DE CADASTRO ---
    dom.auth.registerBtn.onclick = async () => {
      dom.auth.regErrorDisplay.textContent = '';
      try {
        const cred = await createUserWithEmailAndPassword(auth, dom.auth.regEmailInput.value, dom.auth.regPasswordInput.value);
        await setDoc(doc(db, "usuarios", cred.user.uid), {
          favoritos: [],
          assistidos: [],
          quero: [],
          estrelas: {},
          comentarios: [], 
          bandeira: "", 
          apelido: "Novo Usuário",
          foto: "assets/avatar.svg",
          isPublic: true
        });
      } catch (e) {
         switch(e.code) {
            case 'auth/email-already-in-use':
                dom.auth.regErrorDisplay.textContent = 'Este email já está em uso.';
                break;
            case 'auth/weak-password':
                dom.auth.regErrorDisplay.textContent = 'A senha deve ter no mínimo 6 caracteres.';
                break;
            default:
                dom.auth.regErrorDisplay.textContent = 'Erro no cadastro: ' + e.message;
        }
      }
    };

    // --- FUNÇÃO DE RECUPERAR SENHA (MODERNA E CORRIGIDA) ---
    dom.auth.forgotPasswordLink.onclick = async (e) => {
      e.preventDefault(); 
      
      const emailDigitado = dom.auth.emailInput.value.trim();
      
      if (!emailDigitado) {
          dom.auth.errorDisplay.style.color = '#db1f20'; // Vermelho
          dom.auth.errorDisplay.textContent = 'Por favor, digite seu e-mail no campo acima para recuperar a senha.';
          return;
      }
      
      try {
        dom.auth.errorDisplay.style.color = '#709e75'; // Verde Lily
        dom.auth.errorDisplay.textContent = 'Enviando link de recuperação...';
        
        await sendPasswordResetEmail(auth, emailDigitado);
        
        dom.auth.errorDisplay.textContent = 'E-mail enviado! Verifique sua caixa de entrada e spam.';
      } catch (e) {
        dom.auth.errorDisplay.style.color = '#db1f20'; // Vermelho
        if (e.code === 'auth/user-not-found') {
             dom.auth.errorDisplay.textContent = 'Este e-mail não está cadastrado na Lilies.';
        } else if (e.code === 'auth/invalid-email') {
             dom.auth.errorDisplay.textContent = 'Formato de e-mail inválido.';
        } else {
             dom.auth.errorDisplay.textContent = 'Erro ao enviar email. Tente novamente.';
        }
      }
    };
    // Permissão solicitada apenas quando a pessoa ativa as notificações nas configurações.

    // V7.3 — rotas da UI; o Firebase permanece como única fonte de autenticação.
    const byId=id=>document.getElementById(id);
    const navLayers=()=>{
      const a=[];const add=(kind,id='')=>a.push({kind,id});
      const open=id=>byId(id)?.classList.contains('open');
      const shown=id=>{const el=byId(id);return el&&el.style.display!==''&&el.style.display!=='none';};
      if(dom.search.wrapper.classList.contains('show'))add('search');
      if(dom.tags.dropdownContent.classList.contains('show'))add('tags');
      if(open('side-menu'))add('menu');
      if(open('side-menu')&&dom.sideMenu.profileFlagDropdown.classList.contains('show'))add('flag');
      if(open('chat-sidebar')){add('chat');if(shown('chat-sticker-drawer'))add('stickers');}
      if(open('modal-bg')&&navigationTitleId)add('title',navigationTitleId);
      if(!byId('notification-panel').hidden)add('notices');
      for(const [id,kind] of [['modal-settings-bg','settings'],['modal-admin-bg','admin'],['modal-tags-admin-bg','adminTags'],['modal-profile-pic-bg','photo']])if(shown(id))add(kind);
      if(byId('ios-install-guide')?.open)add('install');
      const socialDialog=document.querySelector('dialog.social-dialog[open]');if(socialDialog)add('socialDialog',socialDialog.querySelector('form')?.dataset.form||'');
      if(byId('lilies-announcements-dialog')?.open)add('announcement',announcementNavigationId);
      if(shown('custom-modal-bg'))add('confirm');
      return a;
    };
    const navHome=()=>({page:{view:'home'},layers:[],scroll:0,detailScroll:0});
    function captureNavigation(){
      let page={view:currentView};
      if(currentView==='grid')page={view:'grid',menu:currentMenuFilter,base:currentBaseFilter,tags:[...activeTags].sort(),dynamic:dynamicFilter?{...dynamicFilter}:null,search:dom.search.box.value};
      else if(currentView==='amigos')page={view:'amigos',social:community.navigationState()};
      return {page,layers:navLayers(),scroll:Math.max(0,window.scrollY||0),detailScroll:dom.modal.bg.classList.contains('open')?dom.modal.content.scrollTop:0};
    }
    function closeNavLayer(l){switch(l.kind){
      case 'confirm':{const cancel=byId('custom-modal-cancel');if(cancel.style.display!=='none')cancel.click();else byId('custom-modal-confirm').click();break;}
      case 'announcement':byId('lilies-announcements-dialog')?.close();break;
      case 'socialDialog':document.querySelector('dialog.social-dialog[open]')?.close();break;
      case 'install':byId('ios-install-guide')?.close();break;
      case 'photo':byId('modal-profile-pic-bg').style.display='none';break;
      case 'adminTags':byId('modal-tags-admin-bg').style.display='none';break;
      case 'admin':byId('modal-admin-bg').style.display='none';break;
      case 'settings':byId('modal-settings-bg').style.display='none';break;
      case 'notices':noticeCenter.close();break;
      case 'title':fecharModal();break;
      case 'stickers':byId('chat-sticker-drawer').style.display='none';break;
      case 'chat':fecharChat();byId('chat-sticker-drawer').style.display='none';break;
      case 'flag':closeFlagDropdown();break;
      case 'menu':closeSideMenu();break;
      case 'tags':dom.tags.dropdownContent.classList.remove('show');break;
      case 'search':setSearchOpen(false,false);break;
    }}
    const sameNav=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    async function restoreNavigation(route,valid){
      if(!route?.page||!Array.isArray(route.layers)||!valid())return;
      const target=route.page;
      // Fecha somente as sobreposições que não pertencem ao destino, de cima para baixo.
      for(const layer of navLayers().reverse())if(!route.layers.some(l=>sameNav(l,layer)))closeNavLayer(layer);
      if(!valid())return;
      if(!sameNav(captureNavigation().page,target)){
        if(target.view==='grid'){
          currentView='grid';currentMenuFilter=['Todos','Favoritos','Assistidos','Lidos','Lista'].includes(target.menu)?target.menu:'Todos';currentBaseFilter=['Todos','Series','Filmes','Livros'].includes(target.base)?target.base:'Todos';activeTags=new Set(Array.isArray(target.tags)?target.tags.filter(t=>typeof t==='string').slice(0,100):[]);dynamicFilter=target.dynamic&&['ano','pais','plataforma','elenco'].includes(target.dynamic.type)&&typeof target.dynamic.value==='string'?target.dynamic:null;
          dom.search.box.value=typeof target.search==='string'?target.search:'';
          if(['Assistidos','Lidos'].includes(currentMenuFilter))byId('watched-counter').style.display='block';else ocultarContador();applyAllFilters();
        }else if(target.view==='amigos')await community.restoreNavigation(target.social);
        else if(target.view==='ajuda')mostrarAjuda();
        else if(target.view==='aprovacoes'&&isAdmin)await mostrarAprovacoes();
        else{dom.search.box.value='';ocultarContador();await mostrarTelaInicial();}
      }
      if(!valid())return;
      // Diálogos de edição/confirmação não são recriados; apenas conteúdo e painéis não destrutivos.
      for(const l of route.layers){if(navLayers().some(x=>sameNav(x,l)))continue;switch(l.kind){
        case 'search':setSearchOpen(true,false);break;
        case 'tags':dom.tags.dropdownContent.classList.add('show');break;
        case 'menu':openSideMenu();break;
        case 'flag':byId('flag-trigger').click();break;
        case 'chat':abrirChat();break;
        case 'stickers':byId('chat-clip-btn').click();break;
        case 'title':{const i=filmes.findIndex(f=>f.id===l.id);if(i>=0)abrirModal(i,false);break;}
        case 'notices':byId('notification-bell').click();break;
        case 'settings':byId('modal-settings-bg').style.display='flex';break;
        case 'announcement':await showAnnouncements(l.id||'');break;
        default:break;
      }if(!valid())return;}
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(!valid())return;window.scrollTo({top:Math.max(0,Number(route.scroll)||0),behavior:'instant'});
      if(dom.modal.bg.classList.contains('open'))dom.modal.content.scrollTop=Math.max(0,Number(route.detailScroll)||0);
    }
    const navigation=window.LiliesNavigation({capture:captureNavigation,restore:restoreNavigation,home:navHome});
    let sessionGeneration=0,sessionUID='',sessionReady=false,loggedOut=false;
    function sessionPending(message='Verificando sua sessão…'){
      document.body.classList.add('session-pending');byId('session-message').textContent=message;byId('session-retry').hidden=true;
    }
    function sessionDone(){document.body.classList.remove('session-pending');}
    function sessionError(error){console.error('Lilies: iniciar sessão',error);sessionPending('Não foi possível carregar a biblioteca. Verifique a conexão e tente novamente.');byId('session-retry').hidden=false;}
    onAuthStateChanged(auth, async (user) => {
        if(user&&sessionUID===user.uid&&sessionReady)return;
        const run=++sessionGeneration;
        const valid=()=>run===sessionGeneration&&auth.currentUser?.uid===user?.uid;
        if(sessionUID&&sessionUID!==user?.uid){navigation.stop(true);for(const l of navLayers().reverse())closeNavLayer(l);community.reset();}
        sessionUID=user?.uid||'';sessionReady=false;
        if(user)sessionPending('Carregando sua biblioteca…');
        try {
        if (user) {
            userDocRef = doc(db, "usuarios", user.uid); // A MÁGICA DE VOLTA: Diz quem é a pessoa logada
            
            // Crie a sua lista de e-mails administradores aqui:
            const adminEmails = [
                "laisejschimithes@gmail.com", 
                "coisasinuteis454@gmail.com" // <-- Insira o novo e-mail aqui!
            ];
            
            if (adminEmails.includes(user.email)) {
                isAdmin = true; 
                dom.sideMenu.aprovacoesBtn.style.display = 'block'; // Mostra menu Admin
            } else {
                isAdmin = false;
                dom.sideMenu.aprovacoesBtn.style.display = 'none'; // Esconde menu Admin
            }
            document.getElementById('btn-add-filme').style.display = 'flex'; // O botão + APARECE PARA TODAS

        if (!window.__liliesProfileBound) {
        window.__liliesProfileBound = true;
        dom.sideMenu.profileName.addEventListener('blur', async () => {
            const newName = dom.sideMenu.profileName.textContent.trim();
            if (newName && userDocRef) {
                await updateDoc(userDocRef, { apelido: newName });
                userData.apelido = newName;
            }
        });

const modalProfile = document.getElementById('modal-profile-pic-bg');
        const inputProfile = document.getElementById('profile-pic-input');
        const previewProfile = document.getElementById('profile-pic-preview');
        const defaultPic = "assets/avatar.svg";
        
        const fileInputProfile = document.getElementById('profile-pic-file');
        const btnUploadProfile = document.getElementById('btn-upload-galeria');
        let arquivoParaSubirProfile = null;

        // A MÁGICA DA COMPRESSÃO: Encolhe a foto no celular da pessoa para não gastar internet!
        // Abrir o pop-up de Foto
        dom.sideMenu.profilePicEditBtn.addEventListener('click', () => {
            const currentPic = userData.foto || defaultPic;
            inputProfile.value = currentPic !== defaultPic ? currentPic : "";
            previewProfile.src = currentPic;
            arquivoParaSubirProfile = null; 
            btnUploadProfile.innerHTML = `<i data-lucide="upload" style="width: 18px;"></i> Escolher da Galeria`;
            refreshIcons();
            modalProfile.style.display = 'flex';
        });

        // Se ela preferir digitar um link
        inputProfile.addEventListener('input', () => {
            const val = inputProfile.value.trim();
            previewProfile.src = val ? safeURL(val, defaultPic) : defaultPic;
            arquivoParaSubirProfile = null; 
            btnUploadProfile.innerHTML = `<i data-lucide="upload" style="width: 18px;"></i> Escolher da Galeria`;
            refreshIcons();
        });

        // Clique no botão de Escolher da Galeria
        btnUploadProfile.addEventListener('click', () => {
            fileInputProfile.click();
        });

        // Quando ela seleciona a foto no celular
        fileInputProfile.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                arquivoParaSubirProfile = file;
                previewProfile.src = URL.createObjectURL(file); 
                inputProfile.value = ""; 
                btnUploadProfile.innerHTML = `<i data-lucide="check" style="width: 18px; color: var(--cor-principal);"></i> Foto Carregada!`;
                refreshIcons();
            }
        });

        // Fechar no "X"
        document.getElementById('profile-pic-close').addEventListener('click', () => {
            modalProfile.style.display = 'none';
        });

        // O BOTÃO DE SALVAR
        document.getElementById('save-profile-pic-btn').addEventListener('click', async () => {
            if (!userDocRef) return;
            
            const btnSave = document.getElementById('save-profile-pic-btn');
            btnSave.textContent = 'Aguarde, processando...';
            btnSave.disabled = true;

            let finalUrl = defaultPic;

            try {
                if (arquivoParaSubirProfile) {
                    btnSave.textContent = 'Enviando foto...';
                    
                    finalUrl = await uploadProfilePhoto(arquivoParaSubirProfile);
                } else {
                    const newUrl = inputProfile.value.trim();
                    if (newUrl) finalUrl = newUrl;
                }
                
                // Salva a foto nova na conta da pessoa
                await updateDoc(userDocRef, { foto: finalUrl });
                userData.foto = finalUrl;
                dom.sideMenu.profilePic.src = finalUrl;
                
                modalProfile.style.display = 'none';
                if (currentView === 'amigos') mostrarAmigos();

            } catch (error) {
                console.error("Erro ao fazer upload:", error);
                alert("Erro ao enviar a imagem. Tente colocar um link em vez disso.");
            } finally {
                btnSave.textContent = 'Salvar Foto';
                btnSave.disabled = false;
            }
        });
        
        dom.sideMenu.visibilityToggle.addEventListener('change', async (e) => {
            const isPublic = e.target.checked;
            if(userDocRef) {
                await updateDoc(userDocRef, { isPublic: isPublic });
                userData.isPublic = isPublic;
            }
        });
        } // listeners de perfil são cadastrados uma vez.

const docSnap = await getDoc(userDocRef);
        if(!valid())return;
        if (docSnap.exists()) {
          userData = normalizeUserData(docSnap.data());
          if (!userData.comentarios) userData.comentarios = []; 
          if (!userData.notificacoes) userData.notificacoes = { chat: false, admin: false }; // Cria a gaveta se for usuário antigo
          
          // MÁGICA: Atualiza as chaves das notificações para mostrarem o que está salvo!

          
          if (userData.foto) dom.sideMenu.profilePic.src = userData.foto;
          if (userData.apelido) dom.sideMenu.profileName.textContent = userData.apelido;
          dom.sideMenu.visibilityToggle.checked = !!userData.isPublic; 

          

          updateProfileFlag(userData.bandeira);
        } else {
          userData = baseUserData();
          await setDoc(userDocRef, userData);
          if(!valid())return;
          dom.sideMenu.visibilityToggle.checked = false;
          updateProfileFlag('');
        }



function initChatListener() {
        if (unsubscribeChat) unsubscribeChat();
        chatMessages = [];
        isInitialChatLoad = true;
        const q = query(collection(db, "mensagens"), orderBy("timestamp", "asc"));
        
        unsubscribeChat = onSnapshot(q, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "added") {
                    const m = { id: change.doc.id, ...change.doc.data() };
                    
                    if (isInitialChatLoad) {
                        chatMessages.push(m);
                    } else {
                        chatMessages.push(m);
                        renderSingleChatMessage(m);
                        
                        if (dom.chat.sidebar.classList.contains('open')) {
                            dom.chat.messagesContainer.scrollTop = dom.chat.messagesContainer.scrollHeight;
                        }
                    }
                }
                // MÁGICA: Se apagarem a mensagem, ela some da tela na mesma hora!
                if (change.type === "removed") {
                    chatMessages = chatMessages.filter(msg => msg.id !== change.doc.id);
                    const msgDiv = document.getElementById(`msg-${change.doc.id}`);
                    if (msgDiv) msgDiv.remove();
                    chatReplies.refresh();
                }
            });

            if (isInitialChatLoad) {
                renderChatMessages();
                isInitialChatLoad = false;
            }
            updateChatBadge();
        });
    }
        // PASSO 4: Sorteia uma imagem de fundo do catálogo para a janela de login
        getDocs(collection(db, "filmes")).then(snapshot => {
            const imagensParaFundo = [];
            snapshot.forEach(doc => {
                const filme = doc.data();
                if (filme.galleryImages && filme.galleryImages.length > 0) {
                    imagensParaFundo.push(filme.galleryImages[0]); 
                } else if (filme.imagem) {
                    imagensParaFundo.push(filme.imagem);
                }
            });
            
            if (imagensParaFundo.length > 0) {
                const randomImg = imagensParaFundo[Math.floor(Math.random() * imagensParaFundo.length)];
                const sideImg = document.querySelector('.split-visual');
                if(sideImg) sideImg.style.setProperty('--bg-image', `url(${JSON.stringify(safeURL(randomImg))})`);
            }
        }).catch(e => {
            console.error("Erro ao puxar imagens para o fundo:", e);
        });

        // A MÁGICA: Diz para o ecrã de login desaparecer e a biblioteca abrir!
// O MOTOR DO CATÁLOGO: Puxa os filmes em tempo real e dispara notificações
        let isInitialCatalogLoad = true;noticeCatalogReady=false;

        if (unsubscribeCatalog) unsubscribeCatalog();
        unsubscribeCatalog = onSnapshot(collection(db, "filmes"), async (snapshot) => {
            if(!valid())return;
            try {
            // Atualiza o catálogo
            filmes = [];
            snapshot.forEach((doc) => {
                filmes.push({ id: doc.id, ...doc.data() });
            });
            filmes.sort((a, b) => a.titulo.localeCompare(b.titulo));
            
            popularTags();
            updateWatchedCounters();
            if(isInitialCatalogLoad){
              isInitialCatalogLoad=false;noticeCatalogReady=true;
              syncFilmesWithUserData();await mostrarTelaInicial();if(!valid())return;
              await navigation.start(user.uid,{ignoreSaved:loggedOut||!!window.LiliesPush.fromURL(location.href)});if(!valid())return;
              sessionReady=true;loggedOut=false;sessionDone();void consumeNoticeURL();
            }else if(currentView==='home')void mostrarTelaInicial();else if(currentView==='grid')applyAllFilters();
            }catch(error){if(valid()&&!sessionReady)sessionError(error);else console.warn(error);}
        },error=>{if(valid()&&!sessionReady)sessionError(error);else console.warn(error);});
        // A MÁGICA: Diz para o ecrã de login desaparecer e a biblioteca abrir!
        init();
        initChatListener();
        // Elimina os tokens legados do documento público quando esta conta entra.
        if (docSnap.exists() && Object.hasOwn(docSnap.data(),'fcmTokens')) {
          updateDoc(userDocRef,{fcmTokens:deleteField()}).catch(e=>console.warn('Migração de tokens legados:',e));
          delete userData.fcmTokens;
        }
        restorePush(user.uid);

      } else {
        navigation.stop(true);loggedOut=true;
        for(const l of navLayers().reverse())closeNavLayer(l);
        noticeCatalogReady=false;announcementGeneration++;document.getElementById('lilies-announcements-dialog')?.remove();pushPrefs=emptyPrefs();pushRegistered=false;pushBusy=false;paintPush();noticeCenter.close();noticeCenter.draw();
        community.reset();
        if (unsubscribeCatalog) { unsubscribeCatalog(); unsubscribeCatalog = null; }
        if (unsubscribeChat) { unsubscribeChat(); unsubscribeChat = null; }
        userDocRef = null;
        userData = baseUserData();
        dom.search.box.value = '';
        setSearchOpen(false);
        closeFlagDropdown();
        updateProfileFlag('');
        filmes = [];
        isAdmin = false;
        chatMessages = [];
        chatReplies.clear();
        isInitialChatLoad = true;
        fecharChat();
        closeSideMenu();
        dom.chat.floatingBtn.style.display = 'none';
        document.getElementById('btn-add-filme').style.display = 'none';
        dom.auth.section.style.display = 'flex';
        dom.main.style.display = 'none';
        sessionDone();
      }
      } catch(error){if(valid())sessionError(error);}
    },error=>sessionError(error)); // FECHA O onAuthStateChanged

// Instalação PWA gerenciada por install.js.

    // Comando que desenha os ícones na tela!
// --- LÓGICA DO OLHINHO DA SENHA ---
// --- LÓGICA DO OLHINHO DA SENHA (CORRIGIDA) ---
    document.addEventListener('click', function(e) {
        // Verifica se o clique acertou o ícone de senha (mesmo que ele tenha acabado de ser redesenhado)
        const icon = e.target.closest('.toggle-password');
        
        if (icon) {
            // Pega o input de senha que mora na mesma caixa do ícone
            const input = icon.parentElement.querySelector('input');
            
            if (input && input.type === 'password') {
                input.type = 'text';
                icon.setAttribute('data-lucide', 'eye-off'); // Muda para o olho cortado
            } else if (input) {
                input.type = 'password';
                icon.setAttribute('data-lucide', 'eye'); // Muda para o olho aberto
            }
            
            // Pede para o Lucide atualizar apenas os ícones da tela
            refreshIcons();
        }
    });
// Rotinas destrutivas de manutenção removidas da interface pública.
