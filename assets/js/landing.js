/* Baraka — page vitrine */
(function () {
  'use strict';
  var B = window.Baraka;

  function renderHeroQR() {
    var el = document.getElementById('hero-qr');
    if (!el) return;
    B.renderQR(el, B.getDonUrl('saint-michel'), { margin: 1.6, radius: 0.3, ec: 'M', label: 'Code QR — Paroisse Saint-Michel' });
  }

  function initMenu() {
    var btn = document.getElementById('nav-burger');
    var menu = document.getElementById('mobile-menu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function () {
      var open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
      btn.querySelector('use').setAttribute('href', open ? '#i-x' : '#i-list');
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.querySelector('use').setAttribute('href', '#i-list');
      }
    });
  }

  function initScroll() {
    var header = document.querySelector('.site-header');
    if (!header) return;
    var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderHeroQR();
    initMenu();
    initScroll();
  });
})();
