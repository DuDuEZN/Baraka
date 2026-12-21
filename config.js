/* ==========================================================================
   Baraka — configuration publique (fichier statique)
   --------------------------------------------------------------------------
   ATTENTION : quand le site est servi par `python server.py`, c'est la version
   GÉNÉRÉE par le serveur (/config.js) qui est utilisée : elle lit les variables
   d'environnement / le fichier .env (clés sandbox KkiaPay, compte marketplace,
   sous-comptes des églises, sous-compte de commission).

   Ce fichier statique sert de repli pour un hébergement purement statique
   (GitHub Pages, etc.). N'y mettez JAMAIS de clé privée ni de clé secrète :
   seules la clé PUBLIQUE KkiaPay (utilisée par le widget) et les identifiants
   de comptes marketplace sont exposés.

   publicBaseUrl : adresse publique utilisée pour construire le lien des QR codes
   (ex. "https://dons.mon-eglise.org/"). Vide = détection automatique.
   ========================================================================== */
window.BARAKA_CONFIG = {
  publicBaseUrl: "",
  kkiapay: {
    /* Passez enabled à true et renseignez publicKey pour activer le widget KkiaPay
       sur un hébergement statique. Sans backend, la vérification serveur et la
       répartition marketplace ne sont pas exécutées : préférez `python server.py`. */
    enabled: false,
    sandbox: true,
    publicKey: "",
    commissionRate: 0.0075,
    widgetUrl: "https://cdn.kkiapay.me/k.js",
    marketplaceId: "BARAKA-MARKETPLACE",
    commissionAccount: "BARAKA-COMMISSION",
    subAccounts: {
      "saint-michel": "BARAKA-SUB-SAINT-MICHEL",
      "mosquee-centrale": "BARAKA-SUB-MOSQUEE-CENTRALE",
      "bethel": "BARAKA-SUB-BETHEL",
      "sainte-cecile": "BARAKA-SUB-SAINTE-CECILE",
      "oshoffa": "BARAKA-SUB-OSHOFFA"
    },
    accountsSource: "default",
    splitEndpoint: false
  }
};
