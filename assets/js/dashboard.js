/* Baraka — tableau de bord de l'espace église */
(function () {
  'use strict';

  var B = window.Baraka, S = window.BarakaStore, K = window.BarakaKkiaPay, I = window.BarakaIcons;
  var esc = B.esc, money = B.money, fmt = B.fmt;
  var ic = function (n, c) { return I.icon(n, c); };

  var content, church;
  var state = { period: 'semaine', filter: 'tous', search: '' };
  var PERIODS = [['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois'], ['annee', 'Année']];
  var PERIOD_LABEL = { jour: "aujourd'hui", semaine: '7 derniers jours', mois: 'ce mois', annee: 'cette année' };

  function param(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
  }
  function shortName(c) {
    return c.nom.replace(/^Paroisse\s+|^Église Évangélique\s+|^Mosquée\s+|^Christianisme Céleste\s+/, '');
  }
  function churchInitials(c) {
    return c.slug.split('-').filter(Boolean).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join('');
  }
  function varBadge(v) {
    if (!v) return '';
    if (String(v).charAt(0) === '+') return '<span class="kpi-badge kpi-badge--up">' + ic('trend-up') + esc(v) + '</span>';
    return '<span class="kpi-badge kpi-badge--flat">' + esc(v) + '</span>';
  }
  function barChart(evo) {
    if (!evo || !evo.length) return '<div class="empty">' + ic('chart') + 'Aucune donnée sur cette période.</div>';
    var max = 1;
    evo.forEach(function (d) { max = Math.max(max, Number(d[1]) || 0); });
    var bars = evo.map(function (d) {
      var v = Number(d[1]) || 0;
      var pct = Math.max(2, Math.round(v / max * 84));
      var lab = v >= 1000 ? Math.round(v / 1000) + ' k' : fmt(v);
      return '<div class="bar-col" title="' + esc(d[0] + ' : ' + money(v)) + '">' +
        '<span class="bar-val">' + esc(lab) + '</span>' +
        '<span class="bar-fill" style="height:' + (v > 0 ? pct : 2) + '%"></span></div>';
    }).join('');
    var labels = evo.map(function (d) { return '<span>' + esc(d[0]) + '</span>'; }).join('');
    return '<div class="chart-bars" role="img" aria-label="Évolution des dons">' + bars + '</div><div class="chart-labels">' + labels + '</div>';
  }

  /* ---------- dons de l'église ---------- */
  function churchDonations() {
    return (S.getState().donations || []).filter(function (d) { return d.eglise === church.slug; });
  }
  function filteredDonations() {
    var q = state.search.trim().toLowerCase();
    return churchDonations().filter(function (d) {
      if (state.filter === 'nominatifs' && d.anonyme) return false;
      if (state.filter === 'anonymes' && !d.anonyme) return false;
      if (!q) return true;
      var hay = [d.donateur, d.motif, d.moyen, d.ref, d.intention].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function donationsInner() {
    var stats = S.statsFor(church, state.period);
    var list = filteredDonations();
    var tabs = [['tous', 'Tous les dons'], ['nominatifs', 'Nominatifs'], ['anonymes', 'Anonymes']].map(function (t) {
      return '<button type="button" class="tab' + (state.filter === t[0] ? ' is-active' : '') + '" data-filter="' + t[0] + '">' + t[1] + '</button>';
    }).join('');

    var head = '<div class="card-head">' +
      '<div><div class="card-title"><span class="tile">' + ic('list') + '</span>Liste des dons</div>' +
      '<div class="card-sub">' + list.length + (list.length > 1 ? ' dons affichés' : ' don affiché') + ' sur ' + fmt(stats.dons || 0) + ' · ' + esc(PERIOD_LABEL[state.period]) + (state.search ? ' · recherche « ' + esc(state.search.trim()) + ' »' : '') + '</div></div>' +
      '<div class="tabs" role="group" aria-label="Filtrer les dons">' + tabs + '</div></div>';

    var note = '<div class="table-note">' + ic('lock') + '<span>Quand un donateur choisit l’anonymat, ni son nom ni son numéro ne s’affichent ici. Son don reste compté dans les totaux et versé au lieu de culte.</span></div>';

    var rows = list.length ? list.map(function (d) {
      var avatar = d.anonyme
        ? '<span class="avatar avatar--anon">' + ic('lock') + '</span>'
        : '<span class="avatar">' + esc(d.initiales || B.initials(d.donateur)) + '</span>';
      var cause = d.motif + (d.dateDon ? ' · ' + B.formatDateInput(d.dateDon) : '');
      return '<tr>' +
        '<td><div class="cell-user">' + avatar + '<div><b>' + esc(d.anonyme ? 'Donateur anonyme' : d.donateur) + '</b>' + (d.ref ? '<small>' + esc(d.ref) + '</small>' : '') + '</div></div></td>' +
        '<td>' + esc(cause) + '</td>' +
        '<td>' + esc(d.moyen) + '</td>' +
        '<td style="white-space:nowrap">' + esc(B.relativeDate(d.ts)) + '</td>' +
        '<td class="amount-cell">' + money(d.montant) + '</td>' +
        '<td class="amount-cell" style="color:var(--green)">' + money(d.net != null ? d.net : S.splitFor(d.montant).net) + '<small style="color:var(--muted-2)">comm. ' + fmt(d.commission != null ? d.commission : S.splitFor(d.montant).commission) + ' FCFA</small></td>' +
        '</tr>';
    }).join('')
      : '<tr><td colspan="6"><div class="empty">' + ic('receipt') + (churchDonations().length
          ? 'Aucun don ne correspond à ce filtre. Essayez « Tous les dons » ou effacez la recherche.'
          : 'Aucun don enregistré pour ' + esc(church.nom) + ' pour le moment. Les dons effectués via le QR code apparaîtront ici instantanément.') + '</div></td></tr>';

    return head + note +
      '<div class="table-wrap"><table class="table"><thead><tr>' +
      '<th>Donateur</th><th>Motif</th><th>Paiement</th><th>Date</th><th class="ta-right">Montant</th><th class="ta-right">Net versé à la paroisse</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function renderDonations() {
    var el = document.getElementById('dons');
    if (el) el.innerHTML = donationsInner();
  }

  /* ---------- export CSV ---------- */
  function exportCsv() {
    var list = filteredDonations();
    var lines = [['Référence', 'Date', 'Donateur', 'Anonyme', 'Motif', 'Paiement', 'Date du don', 'Montant FCFA', 'Commission Baraka FCFA', 'Net paroisse FCFA', 'Statut'].join(';')];
    list.forEach(function (d) {
      var s = S.splitFor(d.montant);
      var comm = d.commission != null ? d.commission : s.commission;
      var net = d.net != null ? d.net : s.net;
      lines.push([
        d.ref || '', new Date(d.ts).toLocaleString('fr-FR'), d.anonyme ? 'Donateur anonyme' : d.donateur,
        d.anonyme ? 'Oui' : 'Non', d.motif, d.moyen, d.dateDon ? B.formatDateInput(d.dateDon) : '',
        d.montant, comm, net, d.statut || 'Réussi'
      ].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'));
    });
    B.downloadFile('baraka-dons-' + church.slug + '-' + state.period + '.csv', '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
    B.toast(list.length + ' don' + (list.length > 1 ? 's' : '') + ' exporté' + (list.length > 1 ? 's' : '') + ' en CSV');
  }

  /* ---------- rendu complet ---------- */
  function render() {
    if (!church) return;
    var st = S.getState(), plat = st.platform || {};
    var cfg = K.cfg(), live = K.isLive();
    var rate = S.commissionRate();
    var stats = S.statsFor(church, state.period);
    var total = stats.total || 0, dons = stats.dons || 0, anon = stats.anonymes || 0;
    var moyen = dons ? Math.round(total / dons) : 0;
    var anonPct = dons ? Math.round(anon / dons * 100) : 0;
    var v = stats.variations || {};
    var donUrl = B.getDonUrl(church.slug);
    var html = '';

    /* en-tête de page */
    html += '<div class="page-head">' +
      '<div><h1>Tableau de bord</h1><p>Le point des dons de <strong>' + esc(church.nom) + '</strong></p></div>' +
      '<div class="page-tools">' +
        '<div class="seg" role="group" aria-label="Période">' + PERIODS.map(function (p) {
          return '<button type="button" class="' + (state.period === p[0] ? 'is-active' : '') + '" data-period="' + p[0] + '" aria-pressed="' + (state.period === p[0] ? 'true' : 'false') + '">' + p[1] + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="btn btn-gold btn-sm" data-action="export">' + ic('download') + ' Exporter le rapport</button>' +
      '</div></div>';

    /* KPI */
    html += '<div class="kpis">' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('wallet') + '</span>' + varBadge(v.total) + '</div>' +
        '<div class="kpi-label">Total reçu · ' + esc(PERIOD_LABEL[state.period]) + '</div>' +
        '<div class="kpi-value">' + fmt(total) + '<small>FCFA</small></div>' +
        '<div class="kpi-sub">Dons confirmés, anonymes inclus</div></article>' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('receipt') + '</span>' + varBadge(v.dons) + '</div>' +
        '<div class="kpi-label">Nombre de dons</div>' +
        '<div class="kpi-value">' + fmt(dons) + '</div>' +
        '<div class="kpi-sub">sur la période</div></article>' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('trend-up') + '</span>' + varBadge(v.moyen) + '</div>' +
        '<div class="kpi-label">Don moyen</div>' +
        '<div class="kpi-value">' + fmt(moyen) + '<small>FCFA</small></div>' +
        '<div class="kpi-sub">par don</div></article>' +
      '<article class="kpi"><div class="kpi-top"><span class="kpi-ic">' + ic('eye-off') + '</span>' + varBadge(v.anonymes || 'stable') + '</div>' +
        '<div class="kpi-label">Dons anonymes</div>' +
        '<div class="kpi-value">' + anonPct + '\u00A0%</div>' +
        '<div class="kpi-sub">' + fmt(anon) + ' dons · inclus dans le total</div></article>' +
      '</div>';

    /* évolution + QR */
    html += '<div class="grid-2">' +
      '<section class="card"><div class="card-head">' +
        '<div><div class="card-title"><span class="tile">' + ic('chart') + '</span>Évolution des dons</div>' +
        '<div class="card-sub">Montants reçus · ' + esc(PERIOD_LABEL[state.period]) + (dons ? ' · net déjà versé à la paroisse : ' + money(total - Math.round(total * rate)) : '') + '</div></div>' +
        '<span class="badge badge-beige">' + ic('calendar') + esc(PERIOD_LABEL[state.period]) + '</span>' +
      '</div>' + barChart(stats.evolution || []) +
      '<p class="chart-foot">Chaque don est réparti par KkiaPay au moment du paiement : ' + B.pct(1 - rate) + ' pour la paroisse, ' + B.pct(rate) + ' de commission Baraka.</p></section>' +

      '<section class="card qr-panel" id="qr"><div class="card-head" style="margin-bottom:8px">' +
        '<div class="card-title"><span class="tile">' + ic('qr') + '</span>Votre code QR</div>' +
      '</div>' +
        '<div class="qr-frame" id="dash-qr"></div>' +
        '<div class="qr-name">' + esc(church.nom) + '</div>' +
        '<div class="qr-url">' + esc(B.displayUrl(donUrl)) + '</div>' +
        '<div class="qr-actions">' +
          '<a class="btn btn-gold btn-sm" href="don.html?eglise=' + encodeURIComponent(church.slug) + '" target="_blank" rel="noopener">Tester le don ' + ic('external') + '</a>' +
          '<button type="button" class="btn btn-outline btn-sm" data-action="poster">' + ic('download') + ' Télécharger l’affiche</button>' +
        '</div>' +
        '<div class="qr-copy"><button type="button" class="link-btn" data-action="copy-link">' + ic('link') + ' Copier le lien de don</button></div>' +
      '</section></div>';

    /* événements + versements automatiques */
    var events = church.evenements || [];
    var eventsHtml = events.length ? events.map(function (ev) {
      var pct = ev.objectif ? Math.min(100, Math.round((ev.collecte || 0) / ev.objectif * 100)) : 0;
      return '<article class="event-item">' +
        '<div class="event-top"><span class="event-ic">' + ic(ev.icone || 'megaphone') + '</span>' +
        '<span class="event-cat">' + esc(ev.categorie || 'Appel de fonds') + '</span>' +
        '<span class="event-title">' + esc(ev.titre) + '</span>' +
        '<span class="event-date">' + esc(ev.dateLimite || 'Sans date limite') + '</span></div>' +
        (ev.desc ? '<p class="event-desc">' + esc(ev.desc) + '</p>' : '') +
        '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
        '<div class="event-foot"><span>' + money(ev.collecte || 0) + ' collectés</span><span>Objectif ' + money(ev.objectif) + ' · ' + pct + '\u00A0%</span></div>' +
        '</article>';
    }).join('') : '<div class="event-empty">Aucun appel de fonds pour le moment. Créez-en un pour mobiliser les fidèles.</div>';

    var versements = (church.versementsAuto || []).slice(0, 4);
    var versHtml = versements.length ? versements.map(function (vv) {
      return '<div class="pay-row"><div class="pay-row-main"><strong>' + esc(vv.libelle) + '</strong>' +
        '<span>' + esc(vv.date) + ' · brut ' + money(vv.brut) + ' · commission ' + money(vv.commission) + '</span></div>' +
        '<div class="pay-amt">' + money(vv.net) + '<small>' + ic('check-circle') + 'Versé auto</small></div></div>';
    }).join('') : '<div class="event-empty">Les versements automatiques apparaîtront ici dès le premier don.</div>';

    html += '<div class="grid-2">' +
      '<section class="card" id="evenements"><div class="card-head">' +
        '<div><div class="card-title"><span class="tile">' + ic('megaphone') + '</span>Événements et appels de fonds</div>' +
        '<div class="card-sub">Visibles par les donateurs après le scan du QR. Quête et dîme sont toujours ouvertes.</div></div>' +
        '<button type="button" class="btn btn-gold btn-sm" data-action="new-event">' + ic('plus') + ' Nouvel appel de fonds</button>' +
      '</div><div class="event-list">' + eventsHtml + '</div></section>' +

      '<section class="card" id="versements"><div class="card-head">' +
        '<div><div class="card-title"><span class="tile">' + ic('landmark') + '</span>Versements automatiques</div>' +
        '<div class="card-sub">Aucun reversement manuel : KkiaPay verse à chaque don.</div></div>' +
        '<span class="badge ' + (live ? 'badge-green' : 'badge-gold') + '">' + (live ? 'KkiaPay ' + (cfg.sandbox ? 'sandbox' : 'live') : 'Mode démo') + '</span>' +
      '</div>' +
        '<div class="auto-box"><div class="auto-box-label">' + ic('repeat') + ' Répartition à l’instant du don</div>' +
        '<strong>Versé sur le compte de la paroisse</strong>' +
        '<p>KkiaPay Marketplace partage chaque don dès l’encaissement : ' + B.pct(1 - rate) + ' sur le sous-compte de ' + esc(church.nom) + ', ' + B.pct(rate) + ' de commission Baraka.</p></div>' +
        '<div class="auto-stats">' +
          '<div class="auto-stat"><span>Net versé à la paroisse</span><b>' + money(church.verseAuto || 0) + '</b></div>' +
          '<div class="auto-stat"><span>Commission Baraka (' + B.pct(rate) + ')</span><b>' + money(church.commissionTotale || 0) + '</b></div>' +
        '</div>' +
        '<div class="pay-list">' + versHtml + '</div>' +
      '</section></div>';

    /* liste des dons */
    html += '<section class="card" id="dons">' + donationsInner() + '</section>';

    /* paramètres */
    var options = (st.eglises || []).map(function (c) {
      return '<option value="' + esc(c.slug) + '"' + (c.slug === church.slug ? ' selected' : '') + '>' + esc(c.nom) + '</option>';
    }).join('');
    html += '<section class="card" id="parametres"><div class="card-head">' +
      '<div><div class="card-title"><span class="tile">' + ic('settings') + '</span>Paramètres</div>' +
      '<div class="card-sub">Lieu de culte affiché, encaissement KkiaPay et commission Baraka.</div></div></div>' +
      '<div class="settings-grid">' +
        '<div class="setting"><div><strong>Lieu de culte</strong><span>Changer d’espace pour la démonstration</span></div>' +
          '<select class="select select-sm" id="church-select" aria-label="Choisir le lieu de culte">' + options + '</select></div>' +
        '<div class="setting"><div><strong>Commission Baraka</strong><span>Déduite du montant donné : ' + B.pct(rate) + ' · net paroisse ' + B.pct(1 - rate) + ' (ex. 5 000 FCFA → ' + money(S.splitFor(5000).net) + ' versés)</span></div>' +
          '<span class="badge badge-gold">' + B.pct(rate) + '</span></div>' +
        '<div class="setting"><div><strong>Encaissement</strong><span>' + (live
          ? 'Widget KkiaPay actif (' + (cfg.sandbox ? 'sandbox' : 'production') + ') — compte principal ' + esc(cfg.marketplaceId)
          : 'Mode démonstration : paiement simulé. Renseignez vos clés sandbox dans .env puis redémarrez server.py.') + '</span></div>' +
          '<span class="badge ' + (live ? 'badge-green' : 'badge-amber') + '">' + (live ? 'KkiaPay connecté' : 'Simulation') + '</span></div>' +
        '<div class="setting"><div><strong>Données de démonstration</strong><span>Réinitialise les dons, les églises et les versements</span></div>' +
          '<button type="button" class="btn btn-outline btn-sm" data-action="reset">' + ic('refresh') + ' Réinitialiser</button></div>' +
      '</div></section>';

    html += '<p class="foot-note">Démonstration Baraka — les noms, montants et transactions affichés sont fictifs. ' +
      'Page de don publique : <a href="don.html?eglise=' + encodeURIComponent(church.slug) + '" target="_blank" rel="noopener">don.html?eglise=' + esc(church.slug) + '</a></p>';

    content.innerHTML = html;

    /* QR code réel */
    var qrEl = document.getElementById('dash-qr');
    if (qrEl) B.renderQR(qrEl, donUrl, { margin: 1.4, radius: 0.3, ec: 'M', label: 'Code QR — ' + church.nom });

    /* topbar */
    var avatar = document.getElementById('user-avatar');
    if (avatar) avatar.textContent = churchInitials(church);
    var uc = document.getElementById('user-church');
    if (uc) uc.textContent = shortName(church);
    var su = document.getElementById('side-user');
    if (su) su.textContent = church.nom;
    document.title = 'Tableau de bord — ' + church.nom + ' — Baraka';
  }

  /* ---------- changement de lieu de culte ---------- */
  function setChurch(slug, push) {
    church = S.getChurch(slug);
    state.filter = 'tous';
    state.search = '';
    var searchEl = document.getElementById('global-search');
    if (searchEl) searchEl.value = '';
    try { localStorage.setItem('baraka_dash_church', church.slug); } catch (e) {}
    if (push && window.history && history.replaceState) {
      try { history.replaceState(null, '', '?eglise=' + encodeURIComponent(church.slug)); } catch (e) {}
    }
    render();
  }

  /* ---------- modale événement ---------- */
  function openEventModal() {
    var form = document.getElementById('event-form');
    if (form) form.reset();
    var err = document.getElementById('event-form-error');
    if (err) { err.hidden = true; err.textContent = ''; }
    B.openModal('modal-event');
  }
  function submitEvent(e) {
    e.preventDefault();
    var form = e.target;
    var err = document.getElementById('event-form-error');
    var titre = form.titre.value.trim();
    var objectif = Math.round(Number(form.objectif.value) || 0);
    function fail(msg) { if (err) { err.textContent = msg; err.hidden = false; } }
    if (titre.length < 3) return fail('Donnez un titre à l’appel de fonds (3 caractères minimum).');
    if (objectif < 1000) return fail('Indiquez un objectif réaliste, en FCFA (1 000 minimum).');
    var dateVal = form.dateLimite.value || '';
    var data = {
      categorie: form.categorie.value,
      titre: titre,
      motif: titre,
      objectif: objectif,
      dateLimite: dateVal ? "Jusqu'au " + B.formatDateInput(dateVal) : '',
      desc: form.desc.value.trim()
    };
    S.addEvenement(church.slug, data).then(function () {
      B.closeModal('modal-event');
      B.toast('« ' + titre + ' » est publié : les donateurs le verront sur la page de don.');
      render();
    });
  }

  /* ---------- événements ---------- */
  function bind() {
    content.addEventListener('click', function (e) {
      var t = e.target.closest('[data-period], [data-filter], [data-action]');
      if (!t) return;
      if (t.hasAttribute('data-period')) {
        state.period = t.getAttribute('data-period');
        render();
        return;
      }
      if (t.hasAttribute('data-filter')) {
        state.filter = t.getAttribute('data-filter');
        renderDonations();
        return;
      }
      var action = t.getAttribute('data-action');
      if (action === 'export') exportCsv();
      else if (action === 'poster') { B.downloadPoster(church); B.toast('Préparation de l’affiche PNG avec le vrai QR code…'); }
      else if (action === 'copy-link') {
        B.copyText(B.getDonUrl(church.slug)).then(function () { B.toast('Lien de don copié'); }, function () { B.toast('Copie impossible — sélectionnez le lien manuellement', 'error'); });
      } else if (action === 'new-event') openEventModal();
      else if (action === 'reset') {
        S.reset().then(function () { B.toast('Données de démonstration réinitialisées'); church = S.getChurch(church.slug); render(); });
      }
    });
    content.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'church-select') setChurch(e.target.value, true);
    });
    var searchEl = document.getElementById('global-search');
    if (searchEl) searchEl.addEventListener('input', B.debounce(function () {
      state.search = searchEl.value || '';
      renderDonations();
    }, 120));
    var form = document.getElementById('event-form');
    if (form) form.addEventListener('submit', submitEvent);

    /* navigation latérale : état actif */
    var nav = document.getElementById('side-nav');
    if (nav) nav.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-nav]');
      if (!a) return;
      nav.querySelectorAll('a').forEach(function (el) { el.classList.toggle('is-active', el === a); });
    });
  }

  function boot() {
    content = document.getElementById('app-content');
    B.bindModals();
    bind();
    S.init().then(function () {
      var slug = param('eglise');
      if (!slug) { try { slug = localStorage.getItem('baraka_dash_church') || ''; } catch (e) {} }
      church = S.getChurch(slug || 'saint-michel');
      render();
      /* suivi en direct : les dons faits sur un téléphone apparaissent sans recharger */
      setInterval(function () {
        S.refresh().then(function (changed) { if (changed) render(); });
      }, 5000);
    }).catch(function (err) {
      content.innerHTML = '<div class="card"><div class="empty">' + ic('info') + 'Impossible de charger le tableau de bord : ' + esc(err && err.message ? err.message : String(err)) + '</div></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
