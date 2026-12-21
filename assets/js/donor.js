/* Baraka — parcours du donateur : Montant → Cause (+ date) → Coordonnées → Paiement → Reçu */
(function () {
  'use strict';

  var B = window.Baraka, S = window.BarakaStore, K = window.BarakaKkiaPay;
  var esc = B.esc, money = B.money, ic = function (n, c) { return window.BarakaIcons.icon(n, c); };

  var MIN_AMOUNT = 100, MAX_AMOUNT = 10000000;
  var PRESETS = [1000, 2000, 5000, 10000, 25000];

  var shell, mainEl, footEl, progressEl, stepLabelEl;
  var church = null;

  var state = {
    step: 1,
    montant: 5000,
    custom: false,
    customRaw: '',
    causeId: 'offrande',
    date: '',
    anonyme: false,
    nom: '',
    telephone: '',
    intention: '',
    moyen: 'mtn',
    busy: false,
    error: '',
    receipt: null
  };

  /* ---------- utilitaires ---------- */
  function param(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
  }
  function moyenInfo(id) {
    var list = window.BARAKA_MOYENS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }
  function currentAmount() { return Math.max(0, Math.round(Number(state.montant) || 0)); }
  function selectedCause() {
    var list = S.causesFor(church), found = list[0];
    list.forEach(function (c) { if (c.id === state.causeId) found = c; });
    return found;
  }
  function errorHtml() {
    if (!state.error) return '';
    return '<div class="donor-error" role="alert">' + ic('info') + '<span>' + esc(state.error) + '</span></div>';
  }
  function hintText(amount) {
    var s = S.splitFor(amount);
    return 'Sur ' + money(s.montant) + ' : <strong>' + money(s.net) + '</strong> pour ' + esc(church.nom) + ', <strong>' + money(s.commission) + '</strong> de commission Baraka (' + B.pct(s.taux) + ').';
  }
  function dateLabel() {
    if (!state.date) return '';
    return B.formatDateInput(state.date);
  }
  function scrollTop() { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); } }

  /* ---------- en-tête ---------- */
  function renderHead() {
    var isReceipt = state.step === 5;
    progressEl.querySelectorAll('span').forEach(function (el, i) {
      el.classList.toggle('is-on', isReceipt || i < state.step);
    });
    stepLabelEl.textContent = isReceipt ? 'Don confirmé' : ('Étape ' + state.step + ' sur 4');
  }

  /* ---------- étape 1 : montant ---------- */
  function viewStep1() {
    var html = '<h1>Faire un don</h1>' +
      '<p class="donor-lead">Choisissez le montant. Vous verrez ensuite les événements et causes de ' + esc(church.nom) + '.</p>' +
      '<span class="donor-label">Montant (FCFA)</span>' +
      '<div class="amount-grid" role="group" aria-label="Montants rapides">';
    PRESETS.forEach(function (v) {
      var on = !state.custom && currentAmount() === v;
      html += '<button type="button" class="amount-btn' + (on ? ' is-active' : '') + '" data-amount="' + v + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + B.fmt(v) + '</button>';
    });
    html += '<button type="button" class="amount-btn amount-btn--other' + (state.custom ? ' is-active' : '') + '" data-amount="custom" aria-pressed="' + (state.custom ? 'true' : 'false') + '">Autre</button>' +
      '</div>';
    if (state.custom) {
      html += '<div class="custom-amount"><div class="input-wrap">' +
        '<input class="input" id="custom-amount" data-field="custom-amount" type="number" inputmode="numeric" min="' + MIN_AMOUNT + '" max="' + MAX_AMOUNT + '" step="50" placeholder="Montant en FCFA" value="' + esc(state.customRaw) + '" aria-label="Montant personnalisé en FCFA">' +
        '<span class="input-suffix">FCFA</span></div>' +
        '<p class="field-hint" style="margin-top:7px">Entre ' + B.fmt(MIN_AMOUNT) + ' et ' + B.fmt(MAX_AMOUNT) + ' FCFA.</p></div>';
    }
    html += errorHtml();
    html += '<div class="info-card">' +
      '<div class="info-row"><span class="info-ic info-ic--green">' + ic('shield-check') + '</span><div><strong>Paiement sécurisé</strong><p>Collecté par Baraka via KkiaPay et versé instantanément à la paroisse.</p></div></div>' +
      '<div class="info-row"><span class="info-ic info-ic--gold">' + ic('receipt') + '</span><div><strong>Reçu immédiat</strong><p>Confirmation envoyée par SMS après le don.</p></div></div>' +
      '</div>';
    html += '<p class="split-hint" id="step1-hint">' + ic('info') + '<span>' + hintText(currentAmount()) + '</span></p>';
    return html;
  }
  function footStep1() {
    return '<button type="button" class="btn btn-gold" data-action="next">Continuer ' + ic('arrow-right') + '</button>';
  }

  /* ---------- étape 2 : cause + date ---------- */
  function viewStep2() {
    var causes = S.causesFor(church);
    var html = '<h1>Choisir une cause</h1>' +
      '<p class="donor-lead">Soutenez l’offrande, la dîme, la quête ou un appel de fonds de ' + esc(church.nom) + '.</p>' +
      '<div class="cause-list" role="group" aria-label="Causes du don">';
    causes.forEach(function (c) {
      var on = c.id === state.causeId;
      html += '<button type="button" class="cause-opt' + (on ? ' is-active' : '') + '" data-cause="' + esc(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="cause-ic">' + ic(c.icone || 'heart') + '</span>' +
        '<span class="cause-body">' +
          '<span class="cause-title">' + esc(c.titre);
      if (c.kind === 'event') html += '<span class="cause-cat cause-cat--event">' + esc(c.categorie || 'Appel de fonds') + '</span>';
      html += '</span>';
      if (c.desc) html += '<span class="cause-desc">' + esc(c.desc) + '</span>';
      if (c.kind === 'event' && c.objectif) {
        var pctv = Math.min(100, Math.round((c.collecte || 0) / c.objectif * 100));
        html += '<span class="cause-meta"><span class="cause-progress"><i style="width:' + pctv + '%"></i></span><span>' + pctv + '\u00A0%</span><span>·</span><span>' + esc(c.dateLimite || '') + '</span></span>';
      }
      html += '</span><span class="cause-radio">' + ic('check') + '</span></button>';
    });
    html += '</div>';
    html += errorHtml();
    html += '<div class="field date-field">' +
      '<label for="don-date">Date du don <span class="optional-tag">facultatif</span></label>' +
      '<input id="don-date" class="input" type="date" data-field="date" value="' + esc(state.date) + '">' +
      '<span class="field-hint">Pour rattacher ce don à une date particulière (intention, anniversaire…). Laissez vide si vous ne souhaitez pas préciser de date.</span>' +
      '</div>';
    return html;
  }
  function footStep2() {
    return '<button type="button" class="donor-back" data-action="back" aria-label="Étape précédente">' + ic('arrow-left') + '</button>' +
      '<button type="button" class="btn btn-gold" data-action="next">Continuer ' + ic('arrow-right') + '</button>';
  }

  /* ---------- étape 3 : coordonnées / anonymat ---------- */
  function viewStep3() {
    var html = '<h1>Vos coordonnées</h1>' +
      '<p class="donor-lead">Pour vous envoyer un reçu, ou pour rester dans l’anonymat.</p>' +
      '<div class="anon-card' + (state.anonyme ? ' is-on' : '') + '">' +
        '<span class="anon-ic">' + ic('eye-off') + '</span>' +
        '<span class="anon-text"><strong>Don anonyme</strong><span>Votre nom et votre numéro n’apparaîtront jamais dans la liste de l’église.</span></span>' +
        '<label class="switch"><input type="checkbox" data-field="anonyme" ' + (state.anonyme ? 'checked' : '') + ' aria-label="Faire un don anonyme"><span class="switch-track"></span></label>' +
      '</div>';
    html += errorHtml();
    if (state.anonyme) {
      html += '<div class="anon-note">' + ic('lock') + '<span>Don anonyme : aucune coordonnée ne vous sera demandée. Le montant reste compté dans les totaux de la paroisse.</span></div>';
    } else {
      html += '<div class="donor-form">' +
        '<div class="field"><label for="don-nom">Nom complet</label><input id="don-nom" class="input" type="text" data-field="nom" value="' + esc(state.nom) + '" placeholder="Ex. Pascal Houngbo" autocomplete="name" maxlength="80"></div>' +
        '<div class="field"><label for="don-tel">Téléphone <span class="optional-tag">facultatif</span></label><input id="don-tel" class="input" type="tel" data-field="telephone" value="' + esc(state.telephone) + '" placeholder="+229 01 97 00 00 00" autocomplete="tel" inputmode="tel" maxlength="24"><span class="field-hint">Pour recevoir votre reçu par SMS.</span></div>' +
        '</div>';
    }
    html += '<div class="donor-form">' +
      '<div class="field"><label for="don-intention">Intention ou message <span class="optional-tag">facultatif</span></label>' +
      '<textarea id="don-intention" class="textarea" data-field="intention" maxlength="240" placeholder="Ex. Pour ma famille, en action de grâce…">' + esc(state.intention) + '</textarea></div>' +
      '</div>';
    return html;
  }
  function footStep3() {
    return '<button type="button" class="donor-back" data-action="back" aria-label="Étape précédente">' + ic('arrow-left') + '</button>' +
      '<button type="button" class="btn btn-gold" data-action="next">Continuer ' + ic('arrow-right') + '</button>';
  }

  /* ---------- étape 4 : paiement ---------- */
  function viewStep4() {
    var amount = currentAmount();
    var split = S.splitFor(amount);
    var cause = selectedCause();
    var cfg = K.cfg();
    var live = K.isLive();

    var html = '<h1>Paiement</h1>' +
      '<p class="donor-lead">Vérifiez votre don, puis réglez en toute sécurité.</p>' +
      '<div class="recap" style="margin-top:20px">' +
        '<div class="recap-row"><span>Église</span><strong>' + esc(church.nom) + '<small>' + esc(church.confession + ' · ' + church.ville) + '</small></strong></div>' +
        '<div class="recap-row"><span>Cause</span><strong>' + esc(cause.titre) + '</strong></div>' +
        '<div class="recap-row"><span>Montant</span><strong>' + money(amount) + '</strong></div>' +
        '<div class="recap-row"><span>Donateur</span><strong>' + (state.anonyme ? 'Don anonyme' : esc(state.nom.trim() || '—')) + '</strong></div>' +
        (state.date ? '<div class="recap-row"><span>Date du don</span><strong>' + esc(dateLabel()) + '</strong></div>' : '') +
      '</div>';

    html += '<span class="donor-label">Moyen de paiement</span><div class="pay-methods" role="group" aria-label="Moyen de paiement">';
    (window.BARAKA_MOYENS || []).forEach(function (m) {
      var on = m.id === state.moyen;
      html += '<button type="button" class="pay-opt' + (on ? ' is-active' : '') + '" data-moyen="' + esc(m.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + ic(m.icone) + '<span>' + esc(m.nom) + '</span></button>';
    });
    html += '</div>';

    html += '<div class="split-card">' +
      '<div class="split-card-head"><strong>' + ic('repeat') + ' Répartition automatique</strong><span class="badge badge-gold">KkiaPay Marketplace</span></div>' +
      '<div class="split-row"><span>Donateur</span><b>' + money(split.montant) + '</b></div>' +
      '<div class="split-row"><span>Commission Baraka (' + B.pct(split.taux) + ')</span><b>−' + money(split.commission) + '</b></div>' +
      '<div class="split-row split-row--net"><span>Versé instantanément à la paroisse</span><b>' + money(split.net) + '</b></div>' +
      '<p class="split-foot">Le partage est exécuté par KkiaPay au moment du paiement : le net part sur le sous-compte de ' + esc(church.nom) + ', la commission sur le sous-compte Baraka. Aucun reversement manuel.</p>' +
      '</div>';

    if (live) {
      html += '<p class="pay-mode pay-mode--live">' + ic('shield-check') + '<span>Paiement sécurisé par KkiaPay (' + (cfg.sandbox ? 'sandbox' : 'production') + '). Le widget sécurisé s’ouvre pour valider ' + money(amount) + ' par Mobile Money ou carte bancaire.</span></p>';
    } else {
      html += '<p class="pay-mode">' + ic('info') + '<span>Mode démonstration : paiement simulé, aucun débit réel. Renseignez vos clés sandbox KkiaPay dans <code>.env</code> puis redémarrez le serveur pour activer le widget.</span></p>';
    }
    html += errorHtml();
    return html;
  }
  function footStep4() {
    var amount = currentAmount();
    var label = state.busy ? '<span class="spinner"></span> Traitement…' : (ic('lock') + ' Payer ' + money(amount));
    return '<button type="button" class="donor-back" data-action="back" aria-label="Étape précédente"' + (state.busy ? ' disabled' : '') + '>' + ic('arrow-left') + '</button>' +
      '<button type="button" class="btn btn-gold" data-action="pay"' + (state.busy ? ' disabled' : '') + '>' + label + '</button>';
  }

  /* ---------- reçu ---------- */
  function greeting() {
    var don = state.receipt && state.receipt.don;
    if (!don || don.anonyme || !don.donateur || don.donateur === 'Donateur') return 'Merci pour votre don\u00A0!';
    var first = String(don.donateur).trim().split(/\s+/)[0];
    return 'Merci, ' + esc(first) + '\u00A0!';
  }
  function viewReceipt() {
    var r = state.receipt, don = r.don, split = r.split || S.splitFor(don.montant);
    var live = r.mode === 'kkiapay';
    var dateTxt = don.dateDon ? B.formatDateInput(don.dateDon) : B.dateLong(new Date(don.ts));
    var html = '<div class="receipt-hero">' +
      '<div class="receipt-check">' + ic('check') + '</div>' +
      '<h1>' + greeting() + '</h1>' +
      '<p>Votre don a bien été reçu' + (live ? ' et confirmé par KkiaPay' : '') + '. Il a été réparti automatiquement au moment du paiement.</p>' +
      '</div>';
    html += '<div class="receipt-card">' +
      '<div class="receipt-top"><span>Reçu de don</span><span class="receipt-ref">' + esc(r.recu) + '</span></div>' +
      '<div class="receipt-amount"><span>Montant donné</span><strong>' + B.fmt(don.montant) + '<small>FCFA</small></strong></div>' +
      '<div class="receipt-rows">' +
        '<div class="recap-row"><span>Lieu de culte</span><strong>' + esc(church.nom) + '</strong></div>' +
        '<div class="recap-row"><span>Cause</span><strong>' + esc(don.motif) + '</strong></div>' +
        '<div class="recap-row"><span>Donateur</span><strong>' + (don.anonyme ? 'Don anonyme' : esc(don.donateur)) + '</strong></div>' +
        '<div class="recap-row"><span>Date</span><strong>' + esc(dateTxt) + '</strong></div>' +
        '<div class="recap-row"><span>Moyen</span><strong>' + esc(don.moyen) + '</strong></div>' +
        (r.transactionId ? '<div class="recap-row"><span>Transaction KkiaPay</span><strong>' + esc(r.transactionId) + '</strong></div>' : '') +
      '</div>' +
      '<div class="receipt-net"><span>Net versé à la paroisse<small>Commission Baraka ' + B.pct(split.taux) + ' : −' + money(split.commission) + '</small></span><b>' + money(split.net) + '</b></div>' +
      '<div class="receipt-status">' + ic('check-circle') + (live ? 'Versé automatiquement via KkiaPay Marketplace' : 'Répartition enregistrée (démonstration)') + '</div>' +
      '</div>';
    if (!don.anonyme && don.telephone) {
      html += '<p class="pay-mode">' + ic('message') + '<span>Un reçu SMS est envoyé au ' + esc(don.telephone) + ' (démonstration).</span></p>';
    }
    html += '<div class="receipt-links">' +
      '<a href="dashboard.html?eglise=' + encodeURIComponent(church.slug) + '">Voir le tableau de bord de la paroisse</a>' +
      '<span class="sep" aria-hidden="true">·</span>' +
      '<a href="index.html">Retour à l’accueil</a>' +
      '</div>';
    return html;
  }
  function footReceipt() {
    return '<button type="button" class="btn btn-outline" data-action="download-receipt">' + ic('download') + ' Télécharger le reçu</button>' +
      '<button type="button" class="btn btn-gold" data-action="restart">' + ic('heart') + ' Faire un autre don</button>';
  }

  /* ---------- rendu ---------- */
  function render() {
    renderHead();
    var view, foot, stack = false;
    if (state.step === 1) { view = viewStep1(); foot = footStep1(); }
    else if (state.step === 2) { view = viewStep2(); foot = footStep2(); }
    else if (state.step === 3) { view = viewStep3(); foot = footStep3(); }
    else if (state.step === 4) { view = viewStep4(); foot = footStep4(); }
    else { view = viewReceipt(); foot = footReceipt(); stack = true; }
    mainEl.innerHTML = view;
    mainEl.style.animation = 'none';
    void mainEl.offsetWidth;
    mainEl.style.animation = '';
    footEl.innerHTML = foot;
    footEl.classList.toggle('donor-foot--stack', stack);
    document.title = state.step === 5 ? 'Reçu de don — Baraka' : ('Faire un don — ' + church.nom + ' — Baraka');
  }

  /* ---------- validation ---------- */
  function validate(step) {
    state.error = '';
    if (step === 1) {
      var a = currentAmount();
      if (state.custom && (state.customRaw === '' || isNaN(Number(state.customRaw)))) {
        state.error = 'Indiquez le montant de votre don en FCFA.';
        return false;
      }
      if (a < MIN_AMOUNT) { state.error = 'Le montant minimum est de ' + money(MIN_AMOUNT) + '.'; return false; }
      if (a > MAX_AMOUNT) { state.error = 'Le montant maximum est de ' + money(MAX_AMOUNT) + '.'; return false; }
      return true;
    }
    if (step === 2) {
      return true;   // une cause est toujours sélectionnée (offrande par défaut)
    }
    if (step === 3) {
      if (!state.anonyme) {
        if (state.nom.trim().length < 2) { state.error = 'Indiquez votre nom, ou activez « Don anonyme ».'; return false; }
        if (state.telephone.trim() && !/^[+0-9 ().-]{8,24}$/.test(state.telephone.trim())) {
          state.error = 'Le numéro de téléphone semble incomplet.'; return false;
        }
      }
      return true;
    }
    return true;
  }

  /* ---------- commande envoyée à KkiaPay / au store ---------- */
  function orderPayload() {
    return {
      eglise: church.slug,
      montant: currentAmount(),
      causeId: selectedCause().id,
      dateDon: state.date || null,
      anonyme: !!state.anonyme,
      nom: state.anonyme ? '' : state.nom.trim(),
      telephone: state.anonyme ? '' : state.telephone.trim(),
      intention: state.intention.trim(),
      moyen: moyenInfo(state.moyen).court
    };
  }

  function downloadReceipt() {
    var r = state.receipt;
    if (!r) return;
    var don = r.don, split = r.split || S.splitFor(don.montant);
    var live = r.mode === 'kkiapay';
    var lines = [
      'BARAKA — REÇU DE DON',
      '========================================',
      'Reçu n°              : ' + r.recu,
      'Date                 : ' + B.dateLong(new Date(don.ts)),
      'Lieu de culte        : ' + church.nom + ' (' + church.confession + ' · ' + church.ville + ')',
      'Cause                : ' + don.motif,
      'Donateur             : ' + (don.anonyme ? 'Don anonyme' : don.donateur),
      'Moyen de paiement    : ' + don.moyen,
      'Date du don          : ' + (don.dateDon ? B.formatDateInput(don.dateDon) : 'Non précisée'),
      '----------------------------------------',
      'Montant donné        : ' + money(don.montant),
      'Commission Baraka ' + B.pct(split.taux) + ' : -' + money(split.commission),
      'Net versé à la paroisse : ' + money(split.net),
      '----------------------------------------',
      live
        ? 'Paiement vérifié par KkiaPay (' + (r.sandbox ? 'sandbox' : 'production') + ') — transaction ' + r.transactionId
        : 'Paiement simulé (mode démonstration) — aucun débit réel',
      live ? 'Répartition automatique : ' + B.pct(1 - split.taux) + ' vers le sous-compte KkiaPay de la paroisse, ' + B.pct(split.taux) + ' vers le sous-compte de commission Baraka.'
        : 'Répartition simulée : ' + B.pct(1 - split.taux) + ' pour la paroisse, ' + B.pct(split.taux) + ' de commission Baraka.',
      '',
      'Merci pour votre générosité.',
      'Baraka — plateforme de dons pour les lieux de culte'
    ];
    B.downloadFile('recu-' + r.recu + '.txt', lines.join('\r\n'), 'text/plain;charset=utf-8');
    B.toast('Reçu téléchargé');
  }

  /* ---------- actions ---------- */
  function goNext() {
    if (!validate(state.step)) { render(); return; }
    state.step = Math.min(4, state.step + 1);
    state.error = '';
    render();
    scrollTop();
  }
  function goBack() {
    if (state.busy) return;
    state.step = Math.max(1, state.step - 1);
    state.error = '';
    render();
    scrollTop();
  }
  function doPay() {
    if (state.busy) return;
    if (!validate(4)) { render(); return; }
    state.busy = true;
    state.error = '';
    render();
    scrollTop();
    K.pay(orderPayload()).then(function (res) {
      state.busy = false;
      state.receipt = res;
      state.step = 5;
      render();
      scrollTop();
    }).catch(function (err) {
      state.busy = false;
      state.error = (err && err.message) ? err.message : 'Le paiement n’a pas abouti. Réessayez.';
      render();
    });
  }
  function restart() {
    state.receipt = null;
    state.step = 1;
    state.busy = false;
    state.error = '';
    state.custom = false;
    state.customRaw = '';
    state.montant = 5000;
    state.causeId = 'offrande';
    state.date = '';
    state.anonyme = false;
    state.nom = '';
    state.telephone = '';
    state.intention = '';
    state.moyen = 'mtn';
    render();
    scrollTop();
  }

  /* ---------- événements ---------- */
  function onClick(e) {
    var t = e.target.closest('[data-amount], [data-cause], [data-moyen], [data-action]');
    if (!t || !shell.contains(t)) return;
    if (t.hasAttribute('data-amount')) {
      var v = t.getAttribute('data-amount');
      if (v === 'custom') {
        state.custom = true;
        state.error = '';
        render();
        var inp = document.getElementById('custom-amount');
        if (inp) inp.focus();
      } else {
        state.custom = false;
        state.montant = Number(v) || 0;
        state.error = '';
        render();
      }
      return;
    }
    if (t.hasAttribute('data-cause')) {
      state.causeId = t.getAttribute('data-cause');
      state.error = '';
      render();
      return;
    }
    if (t.hasAttribute('data-moyen')) {
      state.moyen = t.getAttribute('data-moyen');
      render();
      return;
    }
    var action = t.getAttribute('data-action');
    if (action === 'next') goNext();
    else if (action === 'back') goBack();
    else if (action === 'pay') doPay();
    else if (action === 'restart') restart();
    else if (action === 'download-receipt') downloadReceipt();
  }

  function onField(e) {
    var t = e.target;
    var field = t && t.getAttribute && t.getAttribute('data-field');
    if (!field) return;
    if (field === 'custom-amount') {
      state.customRaw = t.value;
      state.montant = Math.max(0, Math.round(Number(t.value) || 0));
      var hint = document.getElementById('step1-hint');
      if (hint) hint.innerHTML = ic('info') + '<span>' + hintText(currentAmount()) + '</span>';
    } else if (field === 'date') {
      state.date = t.value || '';
      if (state.error) { state.error = ''; }
    } else if (field === 'anonyme') {
      state.anonyme = !!t.checked;
      state.error = '';
      render();
    } else if (field === 'nom') {
      state.nom = t.value;
    } else if (field === 'telephone') {
      state.telephone = t.value;
    } else if (field === 'intention') {
      state.intention = t.value;
    }
  }

  /* ---------- démarrage ---------- */
  function boot() {
    shell = document.getElementById('donor-shell');
    mainEl = document.getElementById('don-main');
    footEl = document.getElementById('donor-foot');
    progressEl = document.getElementById('donor-progress');
    stepLabelEl = document.getElementById('donor-step-label');
    shell.addEventListener('click', onClick);
    shell.addEventListener('input', onField);
    shell.addEventListener('change', onField);

    S.init().then(function () {
      var slug = param('eglise');
      church = S.getChurch(slug || 'saint-michel');
      document.getElementById('church-name').textContent = church.nom;
      var meta = document.getElementById('church-meta');
      meta.innerHTML = esc(church.confession + ' · ' + church.ville) + (church.verifie ? ' · <span class="v">' + ic('shield-check') + ' Vérifié</span>' : '');
      var useEl = document.querySelector('#church-ic use');
      if (useEl) useEl.setAttribute('href', '#i-' + (church.icone || 'church'));
      var causes = S.causesFor(church);
      var ok = false;
      causes.forEach(function (c) { if (c.id === state.causeId) ok = true; });
      if (!ok) state.causeId = causes[0].id;
      render();
    }).catch(function (err) {
      mainEl.innerHTML = '<h1>Une erreur est survenue</h1><p class="donor-lead">Impossible de charger la page de don. Rechargez la page ou réessayez plus tard.</p>' +
        '<div class="donor-error" role="alert">' + ic('info') + '<span>' + esc(err && err.message ? err.message : String(err)) + '</span></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
