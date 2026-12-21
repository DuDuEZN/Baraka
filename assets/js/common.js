/* Baraka — utilitaires partagés (formatage, QR code, affiche, toasts, modales) */
(function () {
  'use strict';

  var MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0; v = Math.abs(v);
    var s = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
    return (neg ? '−' : '') + s;
  }
  function money(n) { return fmt(n) + '\u00A0FCFA'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* 0.0075 -> "0,75 %" ; 0.9925 -> "99,25 %" */
  function pct(rate) {
    var v = Math.round((Number(rate) || 0) * 100000) / 1000;
    var s = String(v).replace('.', ',');
    return s + '\u00A0%';
  }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function startOfDay(ts) { var d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

  function relativeDate(ts) {
    var d = new Date(ts), now = new Date();
    var hhmm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    var diff = Math.round((startOfDay(now.getTime()) - startOfDay(ts)) / 86400000);
    if (diff === 0) return "Aujourd'hui, " + hhmm;
    if (diff === 1) return 'Hier ' + hhmm;
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function shortDate(ts) {
    var d = new Date(ts), now = new Date();
    var hhmm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    var diff = Math.round((startOfDay(now.getTime()) - startOfDay(ts)) / 86400000);
    if (diff === 0) return 'Auj. ' + hhmm;
    if (diff === 1) return 'Hier ' + hhmm;
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' · ' + hhmm;
  }
  function dateLong(d) {
    d = d instanceof Date ? d : new Date();
    var s = DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function dateShort(ts) {
    var d = new Date(ts);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function dateInputValue(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function formatDateInput(v) {
    if (!v) return '';
    var p = v.split('-');
    if (p.length !== 3) return v;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  /* ---------- URL publique & QR ---------- */
  function getBaseUrl() {
    var override = '';
    try { override = localStorage.getItem('baraka_base_url') || ''; } catch (e) {}
    if (override) return override.replace(/\/+$/, '') + '/';
    var cfg = window.BARAKA_CONFIG || {};
    if (cfg.publicBaseUrl) return String(cfg.publicBaseUrl).replace(/\/+$/, '') + '/';
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return location.origin + location.pathname.replace(/[^/]*$/, '');
    }
    return 'http://localhost:8080/';
  }
  function getDonUrl(slug) { return getBaseUrl() + 'don.html?eglise=' + encodeURIComponent(slug); }
  function displayUrl(url) { return String(url).replace(/^https?:\/\//, '').replace(/\/$/, ''); }
  function isLocalBase() {
    var b = getBaseUrl();
    return /localhost|127\.0\.0\.1|file:|^http:\/\/10\.|^http:\/\/192\.168\.|^http:\/\/172\.(1[6-9]|2\d|3[01])\./.test(b) || /^[^/]*$/.test(displayUrl(b));
  }

  function makeQR(text, ec) {
    var qr = window.qrcode(0, ec || 'M');
    qr.addData(text, 'Byte');
    qr.make();
    return qr;
  }

  /* Rend un QR code SVG (modules légèrement arrondis, style maquette) */
  function renderQR(el, text, opts) {
    if (!el) return null;
    opts = opts || {};
    var qr = makeQR(text, opts.ec || 'M');
    var n = qr.getModuleCount();
    var margin = opts.margin == null ? 2 : opts.margin;
    var total = n + margin * 2;
    var color = opts.color || '#221A0B';
    var bg = opts.bgColor || '#FFFFFF';
    var rx = opts.radius == null ? 0.2 : opts.radius;
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" width="100%" height="100%" role="img" aria-label="' + esc(opts.label || 'Code QR vers la page de don') + '" shape-rendering="geometricPrecision">';
    if (opts.bg !== false) s += '<rect width="' + total + '" height="' + total + '" rx="' + (opts.bgRadius || 0) + '" fill="' + bg + '"/>';
    s += '<g fill="' + color + '">';
    for (var row = 0; row < n; row++) {
      for (var col = 0; col < n; col++) {
        if (qr.isDark(row, col)) {
          s += '<rect x="' + (col + margin) + '" y="' + (row + margin) + '" width="1" height="1" rx="' + rx + '"/>';
        }
      }
    }
    s += '</g></svg>';
    el.innerHTML = s;
    return qr;
  }

  /* Dessine un QR (carrés nets, lisible à l'impression) sur un canvas */
  function drawQRCanvas(ctx, qr, x, y, size, color) {
    var n = qr.getModuleCount();
    var cell = size / n;
    ctx.fillStyle = color || '#1E1708';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(x + c * cell, y + r * cell, Math.ceil(cell) + 0.35, Math.ceil(cell) + 0.35);
        }
      }
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* Génère et télécharge l'affiche PNG (1080×1440) avec le vrai QR code */
  function downloadPoster(eglise) {
    var url = getDonUrl(eglise.slug);
    var qr = makeQR(url, 'Q');
    var W = 1080, H = 1440;
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var font = "'Plus Jakarta Sans', system-ui, sans-serif";

    function draw() {
      /* fond crème */
      ctx.fillStyle = '#FFFBF0'; ctx.fillRect(0, 0, W, H);
      /* halo doré discret */
      var g = ctx.createRadialGradient(900, 140, 20, 900, 140, 620);
      g.addColorStop(0, 'rgba(244,184,0,.22)'); g.addColorStop(1, 'rgba(244,184,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, 760);

      /* marque */
      ctx.fillStyle = '#F4B800'; roundRect(ctx, 72, 64, 68, 68, 18); ctx.fill();
      ctx.fillStyle = '#2A2110'; ctx.font = '800 40px ' + font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.fillText('B', 106, 100);
      ctx.textAlign = 'left'; ctx.font = '800 42px ' + font; ctx.fillText('Baraka', 158, 100);

      /* bandeau titre */
      ctx.fillStyle = '#F4B800'; roundRect(ctx, 72, 190, W - 144, 316, 48); ctx.fill();
      ctx.fillStyle = '#2A2110'; ctx.font = '800 86px ' + font; ctx.textBaseline = 'alphabetic';
      ctx.fillText('Faites votre don', 124, 320);
      ctx.font = '600 34px ' + font; ctx.fillStyle = 'rgba(42,33,16,.86)';
      ctx.fillText(eglise.nom, 126, 382);
      ctx.font = '500 28px ' + font; ctx.fillStyle = 'rgba(42,33,16,.72)';
      ctx.fillText(eglise.confession + ' · ' + eglise.ville, 126, 428);
      ctx.font = '700 26px ' + font; ctx.fillStyle = '#2A2110';
      ctx.fillText('Offrande  ·  Dîme  ·  Quête  ·  Appels de fonds', 126, 474);

      /* carte blanche + QR */
      ctx.save();
      ctx.shadowColor = 'rgba(42,33,16,.14)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 22;
      ctx.fillStyle = '#FFFFFF'; roundRect(ctx, 150, 548, 780, 600, 52); ctx.fill();
      ctx.restore();
      var qrSize = 488, qx = (W - qrSize) / 2, qy = 596;
      /* cadre fin autour du QR */
      drawQRCanvas(ctx, qr, qx, qy, qrSize, '#1E1708');

      /* texte sous la carte */
      ctx.textAlign = 'center'; ctx.fillStyle = '#2A2110'; ctx.font = '800 46px ' + font;
      ctx.fillText('Scannez pour faire un don', W / 2, 1236);
      ctx.font = '500 28px ' + font; ctx.fillStyle = '#6C6352';
      ctx.fillText('avec l’appareil photo de votre téléphone', W / 2, 1280);

      /* pill lien */
      var link = displayUrl(url);
      ctx.font = '700 26px ' + font;
      var tw = ctx.measureText(link).width;
      var pw = Math.min(tw + 76, W - 160);
      ctx.fillStyle = '#FFF1C2'; roundRect(ctx, (W - pw) / 2, 1312, pw, 58, 29); ctx.fill();
      ctx.fillStyle = '#2A2110'; ctx.textBaseline = 'middle';
      ctx.fillText(link.length > 46 ? link.slice(0, 44) + '…' : link, W / 2, 1342, pw - 44);

      /* pied */
      ctx.textBaseline = 'alphabetic'; ctx.font = '600 22px ' + font; ctx.fillStyle = '#8B8271';
      ctx.fillText('Paiement sécurisé  ·  Reçu immédiat  ·  Versé instantanément au lieu de culte', W / 2, 1410);

      canvas.toBlob(function (blob) {
        var a = document.createElement('a');
        var obj = URL.createObjectURL(blob);
        a.href = obj; a.download = 'affiche-don-' + eglise.slug + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(obj); }, 4000);
      }, 'image/png');
    }

    var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    ready.then(function () { setTimeout(draw, 30); });
    return url;
  }

  /* ---------- Fichiers ---------- */
  function downloadFile(filename, content, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    var obj = URL.createObjectURL(blob);
    a.href = obj; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(obj); }, 4000);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); resolve();
      } catch (e) { reject(e); }
    });
  }

  /* ---------- Toasts ---------- */
  function toast(message, type) {
    var box = $('.toasts');
    if (!box) {
      box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite'); document.body.appendChild(box);
    }
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' toast--error' : '');
    el.innerHTML = (window.BarakaIcons ? window.BarakaIcons.icon(type === 'error' ? 'info' : 'check-circle') : '') + '<span>' + esc(message) + '</span>';
    box.appendChild(el);
    setTimeout(function () { el.classList.add('is-out'); setTimeout(function () { el.remove(); }, 260); }, 3200);
  }

  /* ---------- Modales ---------- */
  function openModal(id) {
    var el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    var focusable = el.querySelector('input, select, textarea, button');
    if (focusable) setTimeout(function () { focusable.focus(); }, 80);
  }
  function closeModal(id) {
    var el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal-backdrop.is-open')) document.body.style.overflow = '';
  }
  function bindModals() {
    document.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close-modal]');
      if (closer) {
        var m = closer.closest('.modal-backdrop');
        if (m) closeModal(m);
        return;
      }
      if (e.target.classList && e.target.classList.contains('modal-backdrop')) closeModal(e.target);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var open = document.querySelector('.modal-backdrop.is-open');
        if (open) closeModal(open);
      }
    });
  }

  function debounce(fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 200); };
  }

  window.Baraka = {
    $: $, $$: $$, esc: esc, fmt: fmt, money: money, pad: pad, pct: pct, initials: initials,
    relativeDate: relativeDate, shortDate: shortDate, dateLong: dateLong, dateShort: dateShort,
    dateInputValue: dateInputValue, formatDateInput: formatDateInput,
    getBaseUrl: getBaseUrl, getDonUrl: getDonUrl, displayUrl: displayUrl, isLocalBase: isLocalBase,
    makeQR: makeQR, renderQR: renderQR, drawQRCanvas: drawQRCanvas, roundRect: roundRect,
    downloadPoster: downloadPoster, downloadFile: downloadFile, copyText: copyText,
    toast: toast, openModal: openModal, closeModal: closeModal, bindModals: bindModals, debounce: debounce
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindModals);
  else bindModals();
})();
