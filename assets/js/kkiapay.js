/* Baraka — adaptateur KkiaPay Marketplace (widget sandbox + vérification serveur)
   - Si les clés KkiaPay sont configurées côté serveur (/config.js) : le widget officiel
     KkiaPay est ouvert, puis la transaction est vérifiée par /api/kkiapay/confirm.
   - Sinon : paiement simulé (mode démonstration), la répartition 99,25 % / 0,75 %
     est tout de même calculée et enregistrée. */
(function () {
  'use strict';

  var widgetPromise = null;

  function cfg() {
    var c = (window.BARAKA_CONFIG && window.BARAKA_CONFIG.kkiapay) || {};
    var rate = Number(c.commissionRate);
    return {
      enabled: !!c.enabled,
      sandbox: c.sandbox !== false,
      publicKey: c.publicKey || '',
      widgetUrl: c.widgetUrl || 'https://cdn.kkiapay.me/k.js',
      commissionRate: (rate > 0 && rate < 0.5) ? rate : 0.0075,
      marketplaceId: c.marketplaceId || 'BARAKA-MARKETPLACE',
      commissionAccount: c.commissionAccount || 'BARAKA-COMMISSION',
      subAccounts: c.subAccounts || {},
      accountsSource: c.accountsSource || 'default',
      splitEndpoint: !!c.splitEndpoint
    };
  }

  /* Le paiement réel n'est possible que si le backend est joignable (http/https) et les clés présentes */
  function isLive() {
    var c = cfg();
    var http = location.protocol === 'http:' || location.protocol === 'https:';
    return !!(http && c.enabled && c.publicKey);
  }

  function loadWidget(url) {
    if (window.openKkiapayWidget) return Promise.resolve();
    if (!widgetPromise) {
      widgetPromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = url;
        s.async = true;
        s.onload = function () {
          if (window.openKkiapayWidget) resolve();
          else { widgetPromise = null; reject(new Error('Widget KkiaPay indisponible')); }
        };
        s.onerror = function () { widgetPromise = null; reject(new Error('Impossible de charger le widget KkiaPay (' + url + ')')); };
        document.head.appendChild(s);
      });
    }
    return widgetPromise;
  }

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok || data.ok === false) {
          var msg = (data && (data.error || data.message)) || ('Erreur serveur (' + r.status + ')');
          throw new Error(msg);
        }
        return data;
      });
    }, function () { throw new Error('Serveur injoignable : vérifiez que server.py est démarré.'); });
  }

  function simulatedRef() {
    var rnd = '';
    var chars = '0123456789ABCDEF';
    for (var i = 0; i < 8; i++) rnd += chars[Math.floor(Math.random() * 16)];
    return 'SIM-' + rnd;
  }

  /* Paiement simulé (aucune clé KkiaPay) : enregistre directement le don via le store partagé */
  function simulate(order) {
    var payload = {};
    Object.keys(order || {}).forEach(function (k) { payload[k] = order[k]; });
    payload.kkiapayTx = simulatedRef();
    payload.paiementMode = 'simulation';
    return window.BarakaStore.addDonation(payload).then(function (res) {
      return {
        don: res.don, recu: res.recu, split: res.split, mode: 'simulation',
        transactionId: payload.kkiapayTx
      };
    });
  }

  /* Paiement réel : init serveur → widget KkiaPay → succès → vérification serveur → enregistrement */
  function payLive(order) {
    var c = cfg();
    var ref = '';
    var split = null;
    return postJson('api/kkiapay/init', order).then(function (init) {
      ref = init.ref;
      split = init.split;
      return loadWidget(c.widgetUrl).then(function () { return init; });
    }).then(function (init) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        function cleanup() {
          try {
            if (window.removeKkiapayListener) {
              window.removeKkiapayListener('success', onSuccess);
              window.removeKkiapayListener('failed', onFailed);
            }
          } catch (e) {}
        }
        function onSuccess(res) { if (settled) return; settled = true; cleanup(); resolve(res || {}); }
        function onFailed() { if (settled) return; settled = true; cleanup(); reject(new Error('Paiement refusé ou annulé. Vous pouvez réessayer.')); }
        window.addKkiapayListener('success', onSuccess);
        window.addKkiapayListener('failed', onFailed);
        try {
          window.openKkiapayWidget({
            amount: init.widget.amount,
            key: init.widget.key,
            sandbox: !!init.widget.sandbox,
            data: init.widget.data,
            partnerId: init.widget.partnerId,
            position: 'center',
            callback: ''
          });
        } catch (e) {
          if (!settled) { settled = true; cleanup(); reject(new Error('Ouverture du widget KkiaPay impossible : ' + (e && e.message ? e.message : e))); }
        }
      });
    }).then(function (res) {
      var txId = res.transactionId || res.transaction_id || res.txId || '';
      if (!txId && res.detail) txId = res.detail.transactionId || res.detail.transaction_id || '';
      if (!txId) throw new Error('Identifiant de transaction KkiaPay manquant.');
      return postJson('api/kkiapay/confirm', { ref: ref, transactionId: String(txId) });
    }).then(function (confirm) {
      var payload = {};
      Object.keys(order || {}).forEach(function (k) { payload[k] = order[k]; });
      payload.kkiapayTx = confirm.transactionId;
      payload.paiementMode = 'kkiapay';
      return window.BarakaStore.addDonation(payload).then(function (rec) {
        return {
          don: rec.don, recu: rec.recu, split: confirm.split || split || rec.split,
          mode: 'kkiapay', sandbox: !!confirm.sandbox, transactionId: confirm.transactionId,
          statutKkiapay: confirm.statut || 'SUCCESS', kkiapayRef: confirm.ref || ref
        };
      });
    });
  }

  function pay(order) {
    return isLive() ? payLive(order) : simulate(order);
  }

  window.BarakaKkiaPay = { cfg: cfg, isLive: isLive, pay: pay };
})();
