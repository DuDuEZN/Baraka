/* Baraka — état partagé & logique métier (API Python si disponible, sinon localStorage)
   Modèle marketplace : à chaque don, la répartition est appliquée automatiquement.
   Aucun reversement manuel n'est effectué par la plateforme. */
(function () {
  'use strict';

  var LS_KEY = 'baraka_state_v2';
  var STATE_VERSION = 2;
  var API_STATE = 'api/state';
  var API_RESET = 'api/reset';
  var DEFAULT_RATE = 0.0075;

  var state = null;
  var mode = 'local';       // 'api' | 'local'
  var lastSnapshot = '';

  function seed() { return window.BARAKA_SEED(); }

  function normalize(s) {
    if (!s || !Array.isArray(s.eglises) || !Array.isArray(s.donations) || !s.platform) return null;
    if ((s.version || 1) < STATE_VERSION) return null;   // ancien modèle (reversements manuels) → on repart du jeu de démo
    return s;
  }

  function readLocal() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      return normalize(JSON.parse(raw));
    } catch (e) { return null; }
  }

  function snapshot() { return JSON.stringify(state); }

  function saveLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function persist() {
    state.updatedAt = Date.now();
    lastSnapshot = snapshot();
    if (mode === 'api') {
      return fetch(API_STATE, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state)
      }).catch(function () { saveLocal(); });
    }
    saveLocal();
    return Promise.resolve();
  }

  function init() {
    var canApi = location.protocol === 'http:' || location.protocol === 'https:';
    var apiTry = canApi
      ? fetch(API_STATE, { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
          .catch(function () { return undefined; })
      : Promise.resolve(undefined);

    return apiTry.then(function (remote) {
      if (remote !== undefined) {
        mode = 'api';
        var st = normalize(remote);
        if (!st) {
          state = seed();
          return persist();           // premier démarrage (ou ancien format) : on enregistre le jeu de démo côté serveur
        }
        state = st;
        lastSnapshot = snapshot();
        return;
      }
      mode = 'local';
      state = readLocal();
      if (!state) { state = seed(); saveLocal(); }
      lastSnapshot = snapshot();
    });
  }

  /* Rafraîchit depuis la source et indique si l'état a changé */
  function refresh() {
    if (mode === 'api') {
      return fetch(API_STATE, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (remote) {
          var st = normalize(remote);
          if (!st) return false;
          var snap = JSON.stringify(st);
          if (snap !== lastSnapshot) { state = st; lastSnapshot = snap; return true; }
          return false;
        })
        .catch(function () { return false; });
    }
    var local = readLocal();
    if (local) {
      var snapL = JSON.stringify(local);
      if (snapL !== lastSnapshot) { state = local; lastSnapshot = snapL; return Promise.resolve(true); }
    }
    return Promise.resolve(false);
  }

  function getState() { return state; }

  function getChurch(slug) {
    var list = state.eglises;
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) return list[i];
    return list[0];
  }
  function churchName(slug) { return getChurch(slug).nom; }

  function statsFor(church, period) {
    if (church.stats && church.stats[period]) return church.stats[period];
    return { total: 0, dons: 0, anonymes: 0, evolution: [], variations: {} };
  }

  function causesFor(church) {
    var base = (window.BARAKA_CAUSES_BASE || []).map(function (c) {
      return { id: c.id, motif: c.motif, titre: c.titre, icone: c.icone, desc: c.desc, kind: 'base' };
    });
    var events = (church.evenements || []).map(function (ev) {
      return {
        id: ev.id, motif: ev.motif || ev.titre, titre: ev.titre, icone: ev.icone || 'megaphone',
        desc: ev.desc || '', kind: 'event', categorie: ev.categorie, dateLimite: ev.dateLimite,
        collecte: ev.collecte, objectif: ev.objectif, sansDate: ev.sansDate
      };
    });
    return base.concat(events);
  }

  /* ---------- Répartition automatique (KkiaPay Marketplace) ---------- */
  function commissionRate() {
    var cfg = (window.BARAKA_CONFIG && window.BARAKA_CONFIG.kkiapay) || {};
    var r = Number(cfg.commissionRate);
    if (r > 0 && r < 0.5) return r;
    if (state && state.platform && Number(state.platform.commissionRate) > 0) return Number(state.platform.commissionRate);
    return DEFAULT_RATE;
  }

  /* commission = 0,75 % du montant DONNÉ, arrondie au FCFA le plus proche ; net église = montant − commission */
  function splitFor(montant) {
    var m = Math.max(0, Math.round(Number(montant) || 0));
    var taux = commissionRate();
    var commission = Math.round(m * taux);
    if (commission > m) commission = m;
    return { taux: taux, montant: m, commission: commission, net: m - commission };
  }

  function bumpStats(church, montant, anonyme) {
    var st = church.stats;
    if (!st) return;
    ['jour', 'semaine', 'mois', 'annee'].forEach(function (p) {
      var s = st[p];
      if (!s) return;
      s.total = (s.total || 0) + montant;
      s.dons = (s.dons || 0) + 1;
      if (anonyme) s.anonymes = (s.anonymes || 0) + 1;
      if (s.evolution && s.evolution.length) {
        var last = s.evolution[s.evolution.length - 1];
        last[1] = (last[1] || 0) + montant;
      }
    });
  }

  function addDonation(p) {
    var church = getChurch(p.eglise);
    var split = splitFor(p.montant);
    var montant = split.montant;
    var cause = null;
    var causes = causesFor(church);
    causes.forEach(function (c) { if (c.id === p.causeId) cause = c; });
    if (!cause) cause = causes[0];

    var now = Date.now();
    state.platform.compteurs.tx = (state.platform.compteurs.tx || 20871) + 1;
    var ref = 'TX-' + state.platform.compteurs.tx;
    var anonyme = !!p.anonyme;
    var nom = anonyme ? 'Donateur anonyme' : (String(p.nom || '').trim() || 'Donateur');
    var moyen = p.moyen || 'MTN MoMo';

    var don = {
      id: 'd-' + now,
      ref: ref,
      eglise: church.slug,
      donateur: nom,
      initiales: anonyme ? '' : (window.Baraka ? window.Baraka.initials(nom) : ''),
      anonyme: anonyme,
      telephone: anonyme ? '' : String(p.telephone || '').trim(),
      motif: cause.motif,
      causeId: cause.id,
      moyen: moyen,
      montant: montant,
      commission: split.commission,
      net: split.net,
      taux: split.taux,
      splitStatut: 'Automatique',
      kkiapayTx: p.kkiapayTx || null,
      paiementMode: p.paiementMode || 'simulation',
      ts: now,
      dateDon: p.dateDon || null,
      intention: String(p.intention || '').trim(),
      statut: 'Réussi'
    };
    state.donations.unshift(don);

    /* écriture comptable (console plateforme) */
    var detail;
    if (cause.kind === 'event') detail = (cause.categorie || 'Appel de fonds') + ' · ' + cause.motif;
    else detail = cause.motif;
    state.transactions.unshift({
      ref: ref, ts: now, type: 'Don', eglise: church.slug, detail: detail,
      moyen: moyen, montant: montant, commission: split.commission, net: split.net, statut: 'Réussi'
    });
    if (split.commission > 0) {
      state.transactions.unshift({
        ref: 'CM-' + state.platform.compteurs.tx, ts: now, type: 'Commission', eglise: church.slug,
        detail: 'Commission Baraka ' + (window.Baraka ? window.Baraka.pct(split.taux) : '0,75 %') + ' · ' + ref,
        moyen: 'Prélèvement auto', montant: split.commission, commission: split.commission, net: 0, statut: 'Automatique'
      });
    }
    state.transactions.unshift({
      ref: 'VA-' + String(state.platform.compteurs.tx).padStart(5, '0'), ts: now, type: 'Versement auto', eglise: church.slug,
      detail: 'Part église ' + (window.Baraka ? window.Baraka.pct(1 - split.taux) : '99,25 %') + ' · ' + ref,
      moyen: 'Virement auto', montant: -split.net, brut: montant, commission: split.commission, net: split.net, statut: 'Automatique'
    });
    if (state.transactions.length > 120) state.transactions.length = 120;

    /* lieu de culte : le net est versé automatiquement, rien n'est retenu */
    church.verseAuto = (church.verseAuto || 0) + split.net;
    church.commissionTotale = (church.commissionTotale || 0) + split.commission;
    church.verseAutoCount = (church.verseAutoCount || 0) + 1;
    church.versementsAuto = church.versementsAuto || [];
    church.versementsAuto.unshift({
      date: window.Baraka ? window.Baraka.dateShort(now) : '',
      ref: ref, libelle: nom + ' · ' + cause.motif, brut: montant, commission: split.commission, net: split.net, statut: 'Versé auto'
    });
    if (church.versementsAuto.length > 40) church.versementsAuto.length = 40;

    /* plateforme : la part église et la commission sont déjà réparties, le compte principal ne retient rien */
    state.platform.donsMois = (state.platform.donsMois || 0) + montant;
    state.platform.txMois = (state.platform.txMois || 0) + 1;
    state.platform.commissionMois = (state.platform.commissionMois || 0) + split.commission;
    state.platform.verseAujourdhui = (state.platform.verseAujourdhui || 0) + split.net;

    /* appel de fonds / événement concerné */
    if (cause.kind === 'event') {
      (church.evenements || []).forEach(function (ev) {
        if (ev.id === cause.id) ev.collecte = (ev.collecte || 0) + montant;
      });
    }
    bumpStats(church, montant, anonyme);

    return persist().then(function () {
      return { don: don, split: split, recu: 'BRK-' + ref.replace(/^TX-/, '') };
    });
  }

  function addEvenement(slug, data) {
    var church = getChurch(slug);
    var ev = {
      id: 'ev-' + Date.now(),
      categorie: data.categorie || 'Appel de fonds',
      motif: data.motif || data.titre,
      titre: data.titre,
      collecte: 0,
      objectif: Math.max(1, Math.round(Number(data.objectif) || 0)),
      dateLimite: data.dateLimite || 'Sans date limite',
      sansDate: !data.dateLimite,
      icone: data.categorie === 'Événement' ? 'calendar' : (data.categorie === 'Solidarité' ? 'heart' : 'megaphone'),
      desc: data.desc || ''
    };
    church.evenements = church.evenements || [];
    church.evenements.push(ev);
    return persist().then(function () { return ev; });
  }

  function reset() {
    if (mode === 'api') {
      return fetch(API_RESET, { method: 'POST' })
        .catch(function () {})
        .then(function () { state = seed(); return persist(); });
    }
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    state = seed();
    saveLocal();
    lastSnapshot = snapshot();
    return Promise.resolve();
  }

  window.BarakaStore = {
    init: init, refresh: refresh, getState: getState, getChurch: getChurch, churchName: churchName,
    statsFor: statsFor, causesFor: causesFor, addDonation: addDonation, addEvenement: addEvenement,
    splitFor: splitFor, commissionRate: commissionRate, reset: reset, mode: function () { return mode; }
  };
})();
