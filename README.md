# Baraka — plateforme de dons pour les lieux de culte

Baraka permet aux églises, paroisses et mosquées de recevoir les dons de leurs fidèles par un simple code QR (Mobile Money ou carte bancaire), avec **répartition automatique à l'instant du paiement** via **KkiaPay Marketplace** :

- **99,25 %** du montant donné sont versés directement sur le **sous-compte KkiaPay du lieu de culte** ;
- **0,75 %** de commission Baraka sont déduits du montant donné et crédités sur le **sous-compte commission** ;
- **aucun reversement manuel** : le compte principal du marketplace (Baraka) ne retient rien en dehors de sa commission.

Exemple : un don de **5 000 FCFA** → **4 962 FCFA** pour le lieu de culte, **38 FCFA** de commission Baraka.

> Interface inspirée de la maquette « Plateforme de dons pour lieux de culte » (4 écrans : vitrine, parcours donateur, tableau de bord église, console plateforme).

---

## 1. Démarrage rapide

Prérequis : **Python 3.8+** (bibliothèque standard uniquement, aucune dépendance à installer pour le serveur) et un navigateur récent. Node.js n'est pas nécessaire.

```bash
cd baraka
python server.py            # http://localhost:8080
# ou
python server.py --port 9000
python server.py --public-url https://dons.mon-eglise.org/
```

Au démarrage, le serveur affiche :

- l'adresse locale `http://localhost:8080/` ;
- l'adresse à utiliser depuis un téléphone du même réseau Wi-Fi (ex. `http://192.168.1.20:8080/`) ;
- l'URL encodée dans les QR codes (par défaut `http://<IP locale>:<port>/`, surchargée par `--public-url` ou `publicBaseUrl` dans `config.js`).

**Sans fichier `.env`, le site fonctionne en mode démonstration** : le paiement est simulé (aucun débit réel) et la répartition 99,25 % / 0,75 % est calculée et enregistrée dans l'état partagé `data/state.json` (ou `localStorage` si le site est ouvert sans serveur).

### Pages

| Page | URL | Rôle |
|---|---|---|
| Vitrine | `/index.html` | Présentation, QR code réel de démonstration, schéma de répartition automatique |
| Parcours donateur | `/don.html?eglise=saint-michel` (ou `/eglise/saint-michel`) | 4 étapes : montant → cause (+ date facultative) → coordonnées ou anonymat → paiement, puis reçu téléchargeable |
| Tableau de bord église | `/dashboard.html?eglise=saint-michel` | KPIs par période, graphique, QR code réel + affiche PNG, appels de fonds, versements automatiques, liste des dons (filtres, recherche, export CSV) |
| Console plateforme | `/console.html` | Compte marketplace, sous-comptes KkiaPay, schéma de répartition, transactions, état de la connexion KkiaPay |

Les QR codes (vitrine et tableau de bord) sont générés localement avec `assets/js/qrcode.js` et encodent l'URL réelle de la page de don du lieu de culte. Le menu « Paramètres » du tableau de bord permet de changer de lieu de culte ; les dons arrivent en direct (sondage toutes les 5 s).

---

## 2. Activer KkiaPay Marketplace (sandbox)

1. Copiez `.env.example` en `.env` à la racine et renseignez vos identifiants sandbox KkiaPay :

```ini
KKIAPAY_PUBLIC_KEY=pk_sandbox_...
KKIAPAY_PRIVATE_KEY=prv_sandbox_...
KKIAPAY_SECRET_KEY=sk_sandbox_...
KKIAPAY_SANDBOX=true

KKIAPAY_MARKETPLACE_ID=<identifiant du compte principal marketplace Baraka>
KKIAPAY_COMMISSION_ACCOUNT=<identifiant du sous-compte commission>
KKIAPAY_SUBACCOUNTS={"saint-michel":"<id sous-compte>","mosquee-centrale":"<id>","bethel":"<id>","sainte-cecile":"<id>","oshoffa":"<id>"}

BARAKA_COMMISSION_RATE=0.0075
# Facultatif : endpoint de split de l'API Marketplace, s'il vous est communiqué
KKIAPAY_SPLIT_ENDPOINT=
```

2. Redémarrez `python server.py`. La console affiche `KkiaPay : SANDBOX — compte principal …, commission …` et le tableau de bord passe en « KkiaPay connecté ».

`.env`, `data/state.json` et `data/subaccounts.json` sont ignorés par git : **aucune clé n'est poussée dans le dépôt**. Le fichier `config.js` statique servi en repli ne contient jamais de clé privée ou secrète.

### Variables d'environnement

| Variable | Défaut | Description |
|---|---|---|
| `KKIAPAY_PUBLIC_KEY` | — | Clé publique (widget). L'API live est activée si les 3 clés sont présentes |
| `KKIAPAY_PRIVATE_KEY` | — | Clé privée (en-tête `X-PRIVATE-KEY`, jamais exposée au navigateur) |
| `KKIAPAY_SECRET_KEY` | — | Clé secrète (en-tête `X-SECRET-KEY`, jamais exposée) |
| `KKIAPAY_SANDBOX` | `true` | `true` → `https://api-sandbox.kkiapay.me`, `false` → production |
| `KKIAPAY_MARKETPLACE_ID` | `BARAKA-MARKETPLACE` | Compte principal du marketplace (Baraka) |
| `KKIAPAY_COMMISSION_ACCOUNT` | `BARAKA-COMMISSION` | Sous-compte qui reçoit la commission Baraka |
| `KKIAPAY_SUBACCOUNTS` | — | JSON `{ "slug": "id-sous-compte" }` des lieux de culte |
| `BARAKA_COMMISSION_RATE` | `0.0075` | Taux de commission (0,75 %), déduit du montant donné |
| `KKIAPAY_SPLIT_ENDPOINT` | — | Endpoint de split marketplace appelé après vérification (facultatif) |
| `KKIAPAY_API_BASE` | selon `SANDBOX` | Surcharge technique de l'URL d'API |
| `KKIAPAY_WIDGET_URL` | `https://cdn.kkiapay.me/k.js` | Surcharge technique de l'URL du widget |

Alternative à `KKIAPAY_SUBACCOUNTS` : copiez `data/subaccounts.example.json` en `data/subaccounts.json` et renseignez les vrais identifiants. Les identifiants par défaut (`BARAKA-SUB-SAINT-MICHEL`, …) sont **logiques** (démonstration) et doivent être remplacés par vos identifiants KkiaPay réels.

### Déroulement d'un paiement live

1. **`POST /api/kkiapay/init`** `{ eglise, montant, … }` — le serveur valide le slug et le montant (100 à 10 000 000 FCFA), calcule la répartition, mémorise un paiement en attente `BRK-XXXXXXXX` (durée de vie 45 min) et renvoie la configuration du widget : `amount`, `key` (clé publique), `sandbox`, `partnerId` (compte marketplace) et `data` (référence, église, et part `church` / `commission` avec comptes et montants).
2. **Widget KkiaPay** — `openKkiapayWidget(...)` est ouvert ; l'événement `success` fournit l'identifiant de transaction.
3. **`POST /api/kkiapay/confirm`** `{ ref, transactionId }` — le serveur vérifie la transaction auprès de `POST /api/v1/transactions/status` (en-têtes `X-SECRET-KEY`, `X-API-KEY`, `X-PRIVATE-KEY`), contrôle le statut `SUCCESS` et le montant, puis :
   - si `KKIAPAY_SPLIT_ENDPOINT` est renseigné, appelle cet endpoint avec `{ marketplaceId, reference, transactionId, amount, currency: "XOF", splits: [{ accountId, role: "church", amount: net }, { accountId, role: "commission", amount }] }` ;
   - sinon, la répartition s'appuie sur le compte marketplace, les sous-comptes configurés et les métadonnées `data` du widget.
4. **Enregistrement** — le don est ajouté à l'état partagé : lignes « Don », « Commission » et « Versement auto », mise à jour du net versé au lieu de culte, des compteurs de la plateforme et de l'appel de fonds concerné. Le reçu affiche la transaction KkiaPay.

### Endpoints du serveur

| Méthode | Route | Rôle |
|---|---|---|
| `GET` | `/config.js` | Configuration publique générée depuis `.env` (`publicBaseUrl`, clé publique, comptes marketplace, taux). Aucun secret |
| `GET` | `/api/kkiapay/config` | Même configuration au format JSON (sans les clés privée/secrète) |
| `GET` | `/api/state` | État partagé (ou `null` au premier démarrage) |
| `POST` | `/api/state` | Enregistre l'état partagé (`data/state.json`) |
| `POST` | `/api/reset` | Réinitialise les données de démonstration et les paiements en attente |
| `POST` | `/api/kkiapay/init` | Initialise un paiement marketplace (erreur 400 documentée si KkiaPay n'est pas configuré) |
| `POST` | `/api/kkiapay/confirm` | Vérifie la transaction et finalise la répartition |
| `GET` | `/eglise/<slug>` | Redirection courte vers `/don.html?eglise=<slug>` |

---

## 3. Point d'attention : API Marketplace KkiaPay

À la date de rédaction, l'API **Marketplace / sous-comptes / split** de KkiaPay n'est pas documentée publiquement (la documentation développeur et les SDK officiels ne décrivent que le widget, `POST /api/v1/transactions/status`, `revert` et les payouts). L'intégration a donc été bâtie pour être **immédiatement fonctionnelle avec les éléments publics** et **prête à recevoir l'endpoint de split réel** :

- le widget officiel `https://cdn.kkiapay.me/k.js` (`openKkiapayWidget`, `addKkiapayListener`) est utilisé tel quel ;
- la vérification serveur utilise l'endpoint documenté `/api/v1/transactions/status` avec les en-têtes officiels ;
- la répartition est portée par les métadonnées `data` du widget (référence, église, comptes et montants `church` / `commission`) et par `partnerId` = compte principal du marketplace ;
- si KkiaPay vous communique un endpoint de split (ou des identifiants de sous-comptes avec une convention différente), renseignez `KKIAPAY_SPLIT_ENDPOINT` : le serveur l'appellera automatiquement avec le payload décrit ci-dessus. Le format de ce payload est centralisé dans `_kkiapay_confirm()` (`server.py`) pour être adapté facilement.

**Ce qui a été testé** : le parcours complet en mode démonstration, ainsi que le parcours « live » (init → widget → succès → confirm → vérification → appel de split → reçu) contre un **mock local** de l'API KkiaPay. Aucun appel réel n'a été effectué vers le sandbox KkiaPay faute de clés et d'identifiants de sous-comptes réels. Dès que vous fournissez les clés sandbox et les identifiants, il suffit de renseigner `.env` et de relancer le serveur.

---

## 4. Structure du projet

```
baraka/
├── index.html                  # Vitrine
├── don.html                    # Parcours donateur
├── dashboard.html              # Tableau de bord église
├── console.html                # Console plateforme
├── server.py                   # Serveur HTTP + API état + endpoints KkiaPay (stdlib only)
├── config.js                   # Configuration publique de repli (statique)
├── .env.example                # Modèle de configuration KkiaPay sandbox
├── .gitignore                  # Exclut .env, data/state.json, data/subaccounts.json…
├── assets/
│   ├── css/                    # base.css, landing.css, donor.css, app.css
│   ├── fonts/                  # Plus Jakarta Sans (woff2 local)
│   └── js/
│       ├── common.js           # Formatage, QR, affiche PNG, toasts, modales
│       ├── data.js             # Données de démonstration + répartition
│       ├── store.js            # État partagé, splitFor(), addDonation(), reset()
│       ├── kkiapay.js          # Adaptateur widget KkiaPay / simulation
│       ├── donor.js            # Parcours donateur
│       ├── dashboard.js        # Tableau de bord
│       ├── console.js          # Console plateforme
│       ├── icons.js            # Sprite SVG
│       ├── landing.js          # Vitrine
│       └── qrcode.js           # Générateur de QR codes (vendorisé)
└── data/
    └── subaccounts.example.json
```

### Modèle de données (état v2)

- `eglises[]` : `slug`, `nom`, `confession`, `ville`, `evenements[]`, `stats` (jour/semaine/mois/année), `versementsAuto[]`, `verseAuto` (net total versé), `commissionTotale`, `verseAutoCount`.
- `donations[]` : chaque don porte `montant`, `commission`, `net`, `taux`, `splitStatut: "Automatique"`, `kkiapayTx`, `paiementMode` (`simulation` ou `kkiapay`), `anonyme`, `dateDon`, `intention`…
- `transactions[]` : lignes `Don`, `Commission`, `Versement auto` (montant négatif côté console), `statut` (`Réussi`, `Automatique`, `Échoué`…).
- `platform` : `commissionRate`, `donsMois`, `commissionMois`, `verseAujourdhui`, `txMois`, `compteurs`.

La commission est calculée en FCFA entiers avec un arrondi demi-valeur vers le haut, identique côté JavaScript (`Math.round`) et côté Python (`math.floor(x + 0.5)`) : `commission = arrondi(montant × 0,0075)`, `net = montant − commission`.

### Données de démonstration

Les noms, montants et transactions sont fictifs. Le bouton « Réinitialiser » (tableau de bord ou console) ou `POST /api/reset` restaure le jeu de démonstration. `data/state.json` est créé au premier lancement et n'est pas versionné.

---

## 5. Limites connues et pistes de production

Ce projet est une démonstration fonctionnelle (sandbox / hackathon), pas une plateforme certifiée :

- **Pas d'authentification** : le tableau de bord et la console sont ouverts sans compte ni mot de passe ; l'état est un simple fichier JSON local.
- **Pas de webhook KkiaPay** : la confirmation passe par l'appel `success` du widget puis vérification serveur ; en production, ajoutez un webhook signé et une base de données pour éviter toute dépendance au navigateur.
- **Sécurité** : à déployer derrière HTTPS, avec sessions, rôles, limitation de débit et journalisation ; ne mettez jamais les clés privée/secrète dans `config.js` ou dans le dépôt.
- **Hébergement statique** (GitHub Pages, Netlify sans fonctions) : les pages s'affichent mais il n'y a ni `/api/state` partagé ni `/api/kkiapay/*` ; le site bascule en `localStorage` + paiement simulé. Pour le live, hébergez `server.py` (VPS, conteneur, etc.) ou transposez les deux endpoints dans votre backend.
- **Périmètre fonctionnel** : pas de compte donateur, pas de remboursement, pas de SMS réel (les mentions SMS sont indicatives).

---

## 6. Dépôt

Code poussé sur GitHub : `https://github.com/DuDuEZN/Baraka` (branche `main`).
