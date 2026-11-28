/* Instalação PWA: prompt nativo quando disponível, guia no iOS/iPadOS. */
(() => {
  'use strict';
  const button = document.getElementById('btn-instalar-app');
  const guide = document.getElementById('ios-install-guide');
  if (!button || !guide) return;
  const standalone = window.matchMedia('(display-mode: standalone)');
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let prompt = null, installedNow = false, requesting = false;
  const runningAsApp = () => standalone.matches || navigator.standalone === true;
  function update() {
    button.hidden = runningAsApp() || installedNow || (!ios && !prompt);
    button.disabled = requesting;
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); prompt = e; installedNow = false; update();
  });
  window.addEventListener('appinstalled', () => {
    installedNow = true; prompt = null; update();
  });
  standalone.addEventListener?.('change', update);
  window.addEventListener('pageshow', update);
  button.addEventListener('click', async () => {
    if (runningAsApp() || requesting) return;
    if (!prompt) { if (ios && !guide.open) guide.showModal(); return; }
    const event = prompt; prompt = null; requesting = true; update();
    try {
      await event.prompt();
      const result = await event.userChoice;
      if (result?.outcome === 'accepted') installedNow = true;
    } catch (e) { console.warn('Lilies: instalação não concluída', e); }
    finally { requesting = false; update(); }
  });
  update();
})();
