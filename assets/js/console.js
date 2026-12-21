/* Baraka — console de la plateforme (marketplace KkiaPay, sous-comptes, commission 0,75 %) */
(function () {
  'use strict';

  var B = window.Baraka, S = window.BarakaStore, K = window.BarakaKkiaPay, I = window.BarakaIcons;
  var esc = B.esc, money = B.money, fmt = B.fmt;
  var ic = function (n, c) { return I.icon(n, c); };

  var content;
  var state = { txFilter: 'tous' };
  var TX_TABS = [['tous', 'Tous'], ['dons', 'Dons'], ['commissions', 'Commissions'], ['versements', 'Versements auto'], ['echecs', 'Échoués']];

  function statusBadge(statut) {
    var s = String(statut || '');
    if (s === 'Réussi') return '<span class="badge badge-green">' + ic('check') + 'Réussi</span>';
    if (s === 'En attente') return '<span class="badge badge-amber">' + ic('clock') + 'En attente</span>';
    if (s === 'Échoué') return '<span class="badge badge-red">' + ic('x') + 'Échoué</span>';
    if (s === 'Automatique') return '<span class="badge badge-gold">' + ic('repeat') + 'Automatique</span>';
    return '<span class="badge badge-beige">' + esc(s) + '</span>';
  }
  function typeTag(type) {
    var cls = type === 'Commission' ? ' type-dot--commission' : ((type === 'Versement auto' || type === 'Reversement') ? ' type-dot--auto' : '');
    var label = type === 'Reversement' ? 'Versement auto' : type;
    return '<span class="type-tag"><i class="type-dot' + cls + '"></i>' + esc(label) + '</span>';
  }
  function txMatch(t, f) {
    if (f === 'tous') return true;
    if (f === 'dons') return t.type === 'Don' && t.statut !== 'Échoué';
    if (f === 'commissions') return t.type === 'Commission';
    if (f === 'versements') return t.type === 'Versement auto' || t.type === 'Reversement';
    if (f === 'echecs') return t.statut === 'Échoué';
    return true;
  }
  function txAmount(t) {
    if (t.type === 'Don') {
      var s = S.splitFor(t.montant);
      var comm = t.commission != null ? t.commission : s.commission;
      var net = t.net != null ? t.net : s.net;
      if (t.statut === 'Échoué') return '<td class="amount-cell amount-muted">' + money(t.montant) + '<small>aucun mouvement</small></td>';
      return '<td class="amount-cell amount-pos">+ ' + fmt(t.montant) + '<small>net église ' + fmt(net) + ' · comm. ' + fmt(comm) + '</small></td>';
    }
    if (t.type === 'Commission') {
      return '<td class="amount-cell amount-pos">+ ' + fmt(t.montant) + '<small>sous-compte commission</small></td>';
    }
    return '<td class="amount-cell amount-neg">− ' + fmt(Math.abs(t.montant)) + '<small>versé au lieu de culte</small></td>';
  }

  function render() {
    var st = S.getState(), plat = st.platform || {};
    var cfg = K.cfg(), live = K.isLive();
    var rate = S.commissionRate();
    var eglises = st.eglises || [];
    var sourceLabel = cfg.accountsSource === 'env' ? 'KKIAPAY_SUBACCOUNTS (.env)' : (cfg.accountsSource === 'file' ? 'data/subaccounts.json' : 'identifiants logiques de démonstration');

    var html = '';

    /* en-tête */
    html += '<div class="page-head">' +
      '<div><h1>Console de la plateforme</h1><p>Compte marketplace, sous-comptes des lieux de culte et répartition automatique à chaque don.</p></div>' +
      '<span class="pill-date">' + ic('calendar') + esc(B.dateLong(new Date())) + '</span>' +
      '</div>';

    /* KPI */
    html += '<div class="kpis">' +
      '<article class="kpi kpi--dark"><div class="kpi-top"><span class="kpi-ic">' + ic('coins') + '</span><span class="badge badge-gold">' + B.pct(rate) + '</span></div>' +
        '<div class="kpi-label">Commission Baraka ce mois</div>' +
        '<div class="kpi-value">' + fmt(plat.commissionMois || 0) + '<small>FCFA</small></div>' +
        '<div class="kpi-sub">Déduite de chaque don · sous-compte ' + esc(cfg.commissionAccount) + '</div></article>' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('trend-up') + '</span><span class="kpi-badge kpi-badge--up">' + ic('trend-up') + 'Ce mois</span></div>' +
        '<div class="kpi-label">Dons répartis ce mois</div>' +
        '<div class="kpi-value">' + fmt(plat.donsMois || 0) + '<small>FCFA</small></div>' +
        '<div class="kpi-sub">' + fmt(plat.txMois || 0) + ' dons · compte principal ' + esc(cfg.marketplaceId) + '</div></article>' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('check-circle') + '</span><span class="kpi-badge kpi-badge--up">' + ic('repeat') + 'Auto</span></div>' +
        '<div class="kpi-label">Versé aux lieux de culte aujourd’hui</div>' +
        '<div class="kpi-value">' + fmt(plat.verseAujourdhui || 0) + '<small>FCFA</small></div>' +
        '<div class="kpi-sub">À l’instant du don · sans reversement manuel</div></article>' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('landmark') + '</span><span class="kpi-badge kpi-badge--up">' + ic('check') + 'Actifs</span></div>' +
        '<div class="kpi-label">Sous-comptes KkiaPay</div>' +
        '<div class="kpi-value">' + fmt(eglises.length) + '<small>lieux de culte</small></div>' +
        '<div class="kpi-sub">1 compte principal + 1 sous-compte commission + ' + eglises.length + ' sous-comptes églises</div></article>' +
      '</div>';

    /* sous-comptes & répartition automatique */
    var rows = eglises.map(function (c) {
      var m = S.statsFor(c, 'mois');
      var brut = m.total || 0;
      var comm = Math.round(brut * rate);
      var net = brut - comm;
      var sub = (cfg.subAccounts && cfg.subAccounts[c.slug]) || '—';
      return '<tr>' +
        '<td><a class="cell-name" href="dashboard.html?eglise=' + encodeURIComponent(c.slug) + '" title="Ouvrir le tableau de bord">' + esc(c.nom) + ic('external') + '</a>' +
          '<span class="cell-sub">' + esc(c.confession + ' · ' + c.ville) + '</span></td>' +
        '<td><code class="code-chip">' + esc(sub) + '</code></td>' +
        '<td>' + fmt(m.dons || 0) + ' dons</td>' +
        '<td class="amount-cell">' + money(brut) + '</td>' +
        '<td class="amount-cell">' + money(comm) + '</td>' +
        '<td class="amount-cell" style="color:var(--green)">' + money(net) + '</td>' +
        '<td>' + statusBadge('Automatique') + '</td>' +
        '</tr>';
    }).join('');
    var totalBrut = 0, totalComm = 0, totalNet = 0, totalDons = 0;
    eglises.forEach(function (c) {
      var m = S.statsFor(c, 'mois'); var b = m.total || 0, cm = Math.round(b * rate);
      totalBrut += b; totalComm += cm; totalNet += b - cm; totalDons += (m.dons || 0);
    });

    html += '<section class="card" id="sous-comptes"><div class="card-head">' +
      '<div><div class="card-title"><span class="tile">' + ic('landmark') + '</span>Sous-comptes KkiaPay &amp; répartition automatique</div>' +
      '<div class="card-sub">À chaque don, KkiaPay Marketplace verse ' + B.pct(1 - rate) + ' sur le sous-compte du lieu de culte et ' + B.pct(rate) + ' sur le sous-compte de commission Baraka. Aucun reversement manuel n’est déclenché depuis la console.</div></div>' +
      '<span class="badge badge-green">' + ic('check-circle') + 'Répartition activée</span>' +
      '</div>' +
      '<div class="mp-strip">' +
        '<span class="mp-chip">' + ic('landmark') + '<span>Compte principal</span><code>' + esc(cfg.marketplaceId) + '</code></span>' +
        '<span class="mp-chip">' + ic('coins') + '<span>Commission</span><code>' + esc(cfg.commissionAccount) + '</code><span>· ' + B.pct(rate) + '</span></span>' +
        '<span class="mp-chip">' + ic('repeat') + '<span>Part lieu de culte</span><b>' + B.pct(1 - rate) + '</b></span>' +
        '<span class="mp-chip">' + (live ? ic('shield-check') + '<span>KkiaPay</span><b>' + (cfg.sandbox ? 'Sandbox' : 'Production') + '</b>' : ic('info') + '<span>Mode</span><b>Démonstration</b>') + '</span>' +
      '</div>' +
      '<div class="table-wrap"><table class="table table--wide" style="min-width:900px"><thead><tr>' +
      '<th>Lieu de culte</th><th>Sous-compte KkiaPay</th><th>Dons du mois</th><th class="ta-right">Brut collecté</th><th class="ta-right">Commission ' + B.pct(rate) + '</th><th class="ta-right">Net versé auto</th><th>Statut</th>' +
      '</tr></thead><tbody>' + rows +
      '<tr><td><strong>Total · ' + eglises.length + ' lieux de culte</strong><span class="cell-sub">Mois en cours</span></td><td></td>' +
        '<td><strong>' + fmt(totalDons) + ' dons</strong></td>' +
        '<td class="amount-cell"><strong>' + money(totalBrut) + '</strong></td>' +
        '<td class="amount-cell"><strong>' + money(totalComm) + '</strong></td>' +
        '<td class="amount-cell" style="color:var(--green)"><strong>' + money(totalNet) + '</strong></td><td></td></tr>' +
      '</tbody></table></div>' +
      '<p class="chart-foot" style="margin-top:12px">Chaque ligne reflète les dons du mois en cours et leur part automatiquement virée sur le compte KkiaPay du lieu de culte. Aucun solde n’est retenu par Baraka en dehors de sa commission.</p>' +
      '</section>';

    /* schéma de répartition + paramètres marketplace */
    var ex = S.splitFor(5000);
    html += '<div class="grid-2 grid-2--even">' +
      '<section class="card" id="repartition"><div class="card-head">' +
        '<div><div class="card-title"><span class="tile">' + ic('repeat') + '</span>Schéma de répartition</div>' +
        '<div class="card-sub">Un paiement, deux sous-comptes crédités au même instant.</div></div>' +
        '<span class="badge badge-gold">0,75 %</span></div>' +
        '<div class="flow-mini">' +
          '<div class="flow-mini-box flow-mini-box--dark"><span class="tile">' + ic('landmark') + '</span><div><strong>Compte principal</strong><span>Baraka · KkiaPay Marketplace</span></div></div>' +
          '<div class="flow-mini-arrow">' + ic('arrow-right') + '</div>' +
          '<div class="flow-mini-split">' +
            '<div class="flow-mini-box flow-mini-box--gold"><span class="tile">' + ic('church') + '</span><div><strong>Sous-compte du lieu de culte</strong><span>' + B.pct(1 - rate) + ' du don · versé à l’instant</span></div><b>+' + fmt(ex.net) + ' F</b></div>' +
            '<div class="flow-mini-box"><span class="tile">' + ic('coins') + '</span><div><strong>Sous-compte commission Baraka</strong><span>' + B.pct(rate) + ' du don · déduit du montant versé</span></div><b>+' + fmt(ex.commission) + ' F</b></div>' +
          '</div>' +
        '</div>' +
        '<p class="chart-foot" style="margin-top:12px">Exemple pour un don de ' + money(ex.montant) + ' : ' + money(ex.net) + ' crédités au lieu de culte, ' + money(ex.commission) + ' de commission Baraka. Le donateur règle toujours le montant choisi ; la commission est déduite de la somme versée.</p>' +
      '</section>' +

      '<section class="card" id="parametres"><div class="card-head">' +
        '<div><div class="card-title"><span class="tile">' + ic('settings') + '</span>Connexion KkiaPay Marketplace</div>' +
        '<div class="card-sub">Paramètres lus par <code>server.py</code> depuis <code>.env</code> (jamais exposés au navigateur).</div></div>' +
        '<span class="badge ' + (live ? 'badge-green' : 'badge-amber') + '">' + (live ? 'KkiaPay connecté' : 'Mode démo') + '</span></div>' +
        '<div class="settings-grid">' +
          '<div class="setting"><div><strong>Encaissement</strong><span>' + (live
            ? 'Widget KkiaPay actif · API ' + (cfg.sandbox ? 'sandbox' : 'production') + '. Les transactions sont vérifiées côté serveur avant enregistrement.'
            : 'Aucune clé KkiaPay détectée : le paiement est simulé. Copiez <code>.env.example</code> en <code>.env</code>, renseignez vos clés sandbox puis redémarrez le serveur.') + '</span></div></div>' +
          '<div class="setting"><div><strong>Compte principal du marketplace</strong><span>Compte Baraka qui porte l’encaissement et la répartition</span></div><code>' + esc(cfg.marketplaceId) + '</code></div>' +
          '<div class="setting"><div><strong>Sous-compte de commission</strong><span>Taux : ' + B.pct(rate) + ' du montant donné (variable <code>BARAKA_COMMISSION_RATE</code>)</span></div><code>' + esc(cfg.commissionAccount) + '</code></div>' +
          '<div class="setting"><div><strong>Sous-comptes des lieux de culte</strong><span>Source : ' + esc(sourceLabel) + '. Définis par <code>KKIAPAY_SUBACCOUNTS</code> ou <code>data/subaccounts.json</code>.</span></div><span class="badge badge-beige">' + eglises.length + ' comptes</span></div>' +
          '<div class="setting"><div><strong>Appel de split marketplace</strong><span>' + (cfg.splitEndpoint
            ? 'Un endpoint de split est configuré : le serveur l’appelle après vérification du paiement (99,25 % / 0,75 %).'
            : 'Non renseigné : la répartition s’appuie sur le compte marketplace, les sous-comptes et les métadonnées du widget (<code>data</code>). Renseignez <code>KKIAPAY_SPLIT_ENDPOINT</code> si votre compte sandbox expose un endpoint de split.') + '</span></div>' +
            '<span class="badge ' + (cfg.splitEndpoint ? 'badge-green' : 'badge-beige') + '">' + (cfg.splitEndpoint ? 'Configuré' : 'Marketplace') + '</span></div>' +
          '<div class="setting"><div><strong>Données de démonstration</strong><span>Réinitialise les dons, les églises et les transactions</span></div>' +
            '<button type="button" class="btn btn-outline btn-sm" data-action="reset">' + ic('refresh') + ' Réinitialiser</button></div>' +
        '</div>' +
      '</section></div>';

    /* transactions */
    var all = st.transactions || [];
    var list = all.filter(function (t) { return txMatch(t, state.txFilter); }).slice(0, 40);
    var tabs = TX_TABS.map(function (t) {
      var n = all.filter(function (x) { return txMatch(x, t[0]); }).length;
      return '<button type="button" class="tab' + (state.txFilter === t[0] ? ' is-active' : '') + '" data-txf="' + t[0] + '">' + t[1] + ' (' + n + ')</button>';
    }).join('');
    var txRows = list.length ? list.map(function (t) {
      var church = S.getChurch(t.eglise);
      var dateTxt = B.relativeDate(t.ts);
      if (t.type === 'Versement auto' || t.type === 'Reversement') dateTxt = B.dateShort(t.ts) + ' · ' + new Date(t.ts).toTimeString().slice(0, 5);
      return '<tr>' +
        '<td style="white-space:nowrap;font-weight:800">' + esc(t.ref) + '</td>' +
        '<td style="white-space:nowrap">' + esc(dateTxt) + '</td>' +
        '<td>' + typeTag(t.type) + '</td>' +
        '<td><span class="cell-name" style="font-weight:700">' + esc(church.nom) + '</span><span class="cell-sub">' + esc(t.detail || '') + '</span></td>' +
        '<td>' + esc(t.moyen) + '</td>' +
        txAmount(t) +
        '<td>' + statusBadge(t.statut) + '</td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="7"><div class="empty">' + ic('receipt') + 'Aucune transaction pour ce filtre.</div></td></tr>';

    html += '<section class="card" id="transactions"><div class="card-head">' +
      '<div><div class="card-title"><span class="tile">' + ic('receipt') + '</span>Mouvements et transactions</div>' +
      '<div class="card-sub">Dons entrants, commissions Baraka et versements automatiques vers les lieux de culte.</div></div>' +
      '<div class="tabs" role="group" aria-label="Filtrer les transactions">' + tabs + '</div></div>' +
      '<div class="table-wrap"><table class="table" style="min-width:860px"><thead><tr>' +
      '<th>Référence</th><th>Date</th><th>Type</th><th>Lieu de culte · cause</th><th>Moyen</th><th class="ta-right">Montant</th><th>Statut</th>' +
      '</tr></thead><tbody>' + txRows + '</tbody></table></div>' +
      '</section>';

    html += '<p class="foot-note">Démonstration Baraka — toutes les données affichées sont fictives. La répartition est portée par KkiaPay Marketplace à chaque paiement : la plateforme n’effectue aucun reversement manuel. Configuration : <a href=".env.example" target="_blank" rel="noopener">.env.example</a> · <a href="README.md" target="_blank" rel="noopener">README.md</a>.</p>';

    content.innerHTML = html;
  }

  function bind() {
    content.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-txf]');
      if (tab) { state.txFilter = tab.getAttribute('data-txf'); render(); return; }
      var act = e.target.closest('[data-action="reset"]');
      if (act) {
        S.reset().then(function () { B.toast('Données de démonstration réinitialisées'); state.txFilter = 'tous'; render(); });
      }
    });
    var nav = document.getElementById('side-nav');
    if (nav) nav.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-nav]');
      if (!a) return;
      nav.querySelectorAll('a').forEach(function (el) { el.classList.toggle('is-active', el === a); });
    });
  }

  function boot() {
    content = document.getElementById('app-content');
    bind();
    S.init().then(function () {
      render();
      setInterval(function () {
        S.refresh().then(function (changed) { if (changed) render(); });
      }, 5000);
    }).catch(function (err) {
      content.innerHTML = '<div class="card"><div class="empty">' + ic('info') + 'Impossible de charger la console : ' + esc(err && err.message ? err.message : String(err)) + '</div></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
