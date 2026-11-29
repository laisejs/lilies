/* Lilies · ícones locais leves. Sem dependência de CDN. */
(() => {
  const shapes = {
    'house': '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
    'heart': '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
    'menu': '<path d="M4 6h16M4 12h16M4 18h16"/>',
    'align-justify': '<path d="M4 6h16M4 12h16M4 18h16"/>',
    'x': '<path d="M18 6 6 18M6 6l12 12"/>',
    'plus': '<path d="M12 5v14M5 12h14"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'mail': '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 7L2 7"/>',
    'lock': '<rect x="5" y="11" width="14" height="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    'eye': '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M3 3l18 18M10.6 5.1A10.3 10.3 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-3 3.8M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7a10 10 0 0 0 4.3-.9"/><path d="M10 10a3 3 0 0 0 4 4"/>',
    'film': '<rect x="2" y="2" width="20" height="20" rx="2"/><path d="M7 2v20M17 2v20M2 7h5M2 17h5M17 7h5M17 17h5"/>',
    'clapperboard': '<path d="M20 6 4 10 3 6l16-4 1 4ZM4 10h16v10H4zM8 4l2 4M14 2l2 4"/>',
    'tv-2': '<rect x="2" y="7" width="20" height="15" rx="2"/><path d="m7 2 5 5 5-5"/>',
    'square-play': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m10 8 6 4-6 4V8Z"/>',
    'tv-minimal-play': '<rect x="2" y="3" width="20" height="15" rx="2"/><path d="m10 7 6 4-6 4zM8 22h8"/>',
    'book-open': '<path d="M12 7c-3-2-7-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V6c-3-1-7-1-10 1Z"/><path d="M12 7v14"/>',
    'book-marked': '<path d="M4 19V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2ZM4 19a2 2 0 0 1 2-2h14"/><path d="m10 3 2 2 2-2v8l-2-1-2 1V3Z"/>',
    'library': '<path d="M3 3v18M7 3v18M11 3v18M15 5l4-1 3 16-4 1-3-16Z"/>',
    'bookmark': '<path d="M6 4h12v18l-6-4-6 4V4Z"/>',
    'bookmark-check': '<path d="M6 4h12v18l-6-4-6 4V4Z"/><path d="m9 11 2 2 4-4"/>',
    'play': '<path d="m8 5 11 7-11 7V5Z"/>',
    'check': '<path d="m4 12 5 5L20 6"/>',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    'settings': '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1 2-2.4 2.4-2-.1-1 1.5h-4.2l-1-1.5-2 .1-2.4-2.4.1-2-1.5-1v-4.2l1.5-1-.1-2L6.9 4l2 .1 1-1.5h4.2l1 1.5 2-.1 2.4 2.4-.1 2 1.5 1v4.2Z"/>',
    'download': '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    'upload': '<path d="M12 17V5m-5 5 5-5 5 5M4 17v4h16v-4"/>',
    'bell': '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
    'sliders-horizontal': '<path d="M3 6h12M19 6h2M3 12h2M9 12h12M3 18h12M19 18h2"/><circle cx="17" cy="6" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    'message-circle': '<path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5 8.7 8.7 0 0 1-4.5-1.3L3 20l1.3-4a8.5 8.5 0 1 1 15.7-4.5Z"/>',
    'sticker': '<path d="M22 12.5V7a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v10a5 5 0 0 0 5 5h5.5L22 12.5Z"/><path d="M15 22v-5a2 2 0 0 1 2-2h5M8 10h.01M15 10h.01M8 14c1.5 2 4 2.5 6 0"/>',
    'paperclip': '<path d="m21 11.5-8.3 8.3a6 6 0 0 1-8.5-8.5l8.7-8.7a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8l8.3-8.3"/>',
    'image': '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    'external-link': '<path d="M13 4h7v7m0-7-9 9M20 13v7H4V4h7"/>',
    'moon': '<path d="M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z"/>',
    'log-in': '<path d="M10 17l5-5-5-5m5 5H3M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
    'sparkles': '<path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3ZM19 17l.7 2.3L22 20l-2.3.7L19 23l-.7-2.3L16 20l2.3-.7L19 17Z"/>',
    'layout-grid': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
  };
  function createIcons() {
    document.querySelectorAll('[data-lucide]').forEach(node => {
      const name = node.getAttribute('data-lucide');
      if (node.namespaceURI === 'http://www.w3.org/2000/svg' && node.getAttribute('data-rendered-icon') === name) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox','0 0 24 24');
      svg.setAttribute('width','24');
      svg.setAttribute('height','24');
      svg.setAttribute('fill','none');
      svg.setAttribute('stroke','currentColor');
      svg.setAttribute('stroke-width','1.8');
      svg.setAttribute('stroke-linecap','round');
      svg.setAttribute('stroke-linejoin','round');
      svg.setAttribute('aria-hidden','true');
      svg.setAttribute('data-lucide',name);
      svg.setAttribute('data-rendered-icon',name);
      if (node.getAttribute('class')) svg.setAttribute('class',node.getAttribute('class'));
      if (node.getAttribute('style')) svg.setAttribute('style',node.getAttribute('style'));
      svg.innerHTML = shapes[name] || shapes['sparkles'];
      node.replaceWith(svg);
    });
  }
  window.lucide = { createIcons };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',createIcons);
  else createIcons();
})();
