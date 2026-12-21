/* Baraka — données de démonstration (fictives)
   Modèle « marketplace » : chaque don est réparti au moment du paiement.
   - 99,25 % du montant donné partent sur le sous-compte KkiaPay du lieu de culte
   - 0,75 % de commission Baraka sont prélevés sur le montant donné
   Aucun reversement manuel : le solde de l'église est versé automatiquement. */
(function () {
  var RATE = 0.0075;

  function todayAt(h, m) {
    var d = new Date();
    d.setHours(h, m || 0, 0, 0);
    return d.getTime();
  }
  function daysAgoAt(days, h, m) {
    var d = new Date();
    d.setDate(d.getDate() - days);
    d.setHours(h, m || 0, 0, 0);
    return d.getTime();
  }
  function split(montant) {
    var commission = Math.round(montant * RATE);
    return { commission: commission, net: montant - commission };
  }

  var BASE_CAUSES = [
    { id: 'offrande', motif: 'Offrande', titre: 'Offrande', icone: 'heart', desc: 'Un don libre pour soutenir la vie de la paroisse.' },
    { id: 'dime', motif: 'Dîme', titre: 'Dîme', icone: 'coins', desc: 'Votre contribution régulière à la communauté.' },
    { id: 'quete', motif: 'Quête', titre: 'Quête', icone: 'hand-coins', desc: 'La collecte du culte, en présentiel ou à distance.' }
  ];

  function genericStats(pending, dons) {
    var sem = Math.round(pending * 1.48);
    return {
      jour: {
        total: Math.round(pending * 0.32), dons: Math.max(1, Math.round(dons * 0.2)), anonymes: Math.max(0, Math.round(dons * 0.06)),
        evolution: [['10 h', Math.round(pending * 0.04)], ['12 h', Math.round(pending * 0.09)], ['14 h', Math.round(pending * 0.07)], ['16 h', Math.round(pending * 0.05)], ['18 h', Math.round(pending * 0.04)], ['20 h', Math.round(pending * 0.03)]],
        variations: { total: '+5 %', dons: '+2 %', moyen: '+3 %', anonymes: 'stable' }
      },
      semaine: {
        total: sem, dons: dons, anonymes: Math.round(dons * 0.28),
        evolution: [['lun.', Math.round(sem * 0.11)], ['mar.', Math.round(sem * 0.09)], ['mer.', Math.round(sem * 0.1)], ['jeu.', Math.round(sem * 0.07)], ['ven.', Math.round(sem * 0.12)], ['sam.', Math.round(sem * 0.15)], ['dim.', Math.round(sem * 0.36)]],
        variations: { total: '+9 %', dons: '+6 %', moyen: '+3 %', anonymes: 'stable' }
      },
      mois: {
        total: Math.round(sem * 3.7), dons: Math.round(dons * 3.6), anonymes: Math.round(dons * 1.05),
        evolution: [['S1', Math.round(sem * 0.86)], ['S2', Math.round(sem * 0.92)], ['S3', Math.round(sem * 0.95)], ['S4', Math.round(sem * 0.97)]],
        variations: { total: '+11 %', dons: '+7 %', moyen: '+4 %', anonymes: 'stable' }
      },
      annee: {
        total: Math.round(sem * 34), dons: Math.round(dons * 33), anonymes: Math.round(dons * 9.8),
        evolution: [['T1', Math.round(sem * 7.6)], ['T2', Math.round(sem * 8.1)], ['T3', Math.round(sem * 8.6)], ['T4', Math.round(sem * 9.7)]],
        variations: { total: '+16 %', dons: '+12 %', moyen: '+4 %', anonymes: 'stable' }
      }
    };
  }

  /* Versement automatique reconstitué à partir du net reçu par le lieu de culte */
  function autoPayout(date, ref, libelle, net) {
    var brut = Math.round(net / (1 - RATE));
    return { date: date, ref: ref, libelle: libelle, brut: brut, commission: brut - net, net: net, statut: 'Versé auto' };
  }

  function churchPayouts(slug, nom, list) {
    var versements = list.map(function (p) { return autoPayout(p[0], p[1], p[2], p[3]); });
    var totalNet = 0, totalComm = 0;
    versements.forEach(function (v) { totalNet += v.net; totalComm += v.commission; });
    return {
      slug: slug,
      nom: nom,
      versementsAuto: versements,
      verseAuto: totalNet,
      commissionTotale: totalComm,
      verseAutoCount: versements.length
    };
  }

  function donation(d, nom, initiales, anonyme, church, motif, causeId, moyen, montant) {
    var s = split(montant);
    return {
      id: d.id, ref: d.ref, eglise: church, donateur: nom, initiales: initiales, anonyme: anonyme,
      motif: motif, causeId: causeId, moyen: moyen, montant: montant,
      commission: s.commission, net: s.net, taux: RATE, splitStatut: 'Automatique',
      kkiapayTx: null, paiementMode: 'sandbox',
      ts: d.ts, dateDon: null, intention: '', statut: 'Réussi'
    };
  }

  function tx(row) {
    var s = split(row.montant || 0);
    if (row.type === 'Don') {
      row.commission = s.commission; row.net = s.net;
    } else if (row.type === 'Commission') {
      row.commission = row.montant; row.net = 0;
    }
    if (row.type === 'Don' && row.statut === 'Échoué') { row.commission = 0; row.net = 0; }
    return row;
  }

  window.BARAKA_COMMISSION_RATE = RATE;
  window.BARAKA_CAUSES_BASE = BASE_CAUSES;
  window.BARAKA_MOYENS = [
    { id: 'mtn', nom: 'MTN MoMo', icone: 'smartphone', type: 'mobile', hint: 'Numéro MTN MoMo', placeholder: '+229 01 97 00 00 00', court: 'MTN MoMo' },
    { id: 'moov', nom: 'Moov Money', icone: 'smartphone', type: 'mobile', hint: 'Numéro Moov Money', placeholder: '+229 01 96 00 00 00', court: 'Moov Money' },
    { id: 'celtiis', nom: 'Celtiis Cash', icone: 'smartphone', type: 'mobile', hint: 'Numéro Celtiis Cash', placeholder: '+229 01 95 00 00 00', court: 'Celtiis Cash' },
    { id: 'carte', nom: 'Carte bancaire', icone: 'credit-card', type: 'card', hint: 'Numéro de carte', placeholder: '4242 4242 4242 4242', court: 'Carte bancaire' }
  ];

  window.BARAKA_SEED = function () {
    var dons = [
      donation({ id: 'd-1001', ref: 'TX-20871', ts: todayAt(20, 35) }, 'Pascal Houngbo', 'PH', false, 'saint-michel', 'Offrande', 'offrande', 'Moov Money', 10000),
      donation({ id: 'd-1002', ref: 'TX-20870', ts: todayAt(18, 30) }, 'Romuald Alladaye', 'RA', false, 'saint-michel', 'Offrande', 'offrande', 'Moov Money', 2000),
      donation({ id: 'd-1003', ref: 'TX-20869', ts: todayAt(17, 34) }, 'Donateur anonyme', '', true, 'saint-michel', 'Dîme', 'dime', 'Carte bancaire', 25000),
      donation({ id: 'd-1004', ref: 'TX-20868', ts: todayAt(16, 47) }, 'Césaire Ahouandjinou', 'CA', false, 'saint-michel', 'Offrande', 'offrande', 'Celtiis Cash', 1000),
      donation({ id: 'd-1005', ref: 'TX-20867', ts: todayAt(16, 43) }, 'Pascal Houngbo', 'PH', false, 'saint-michel', 'Offrande', 'offrande', 'MTN MoMo', 10000),
      donation({ id: 'd-1006', ref: 'TX-20866', ts: todayAt(14, 2) }, 'Césaire Ahouandjinou', 'CA', false, 'saint-michel', 'Construction', 'ev-construction', 'MTN MoMo', 2000),
      donation({ id: 'd-1007', ref: 'TX-20605', ts: todayAt(13, 30) }, 'Ibrahim Orou', 'IO', false, 'saint-michel', 'Dîme', 'dime', 'Celtiis Cash', 50000),
      donation({ id: 'd-1008', ref: 'TX-20604', ts: todayAt(13, 26) }, 'Donateur anonyme', '', true, 'saint-michel', 'Quête', 'quete', 'MTN MoMo', 1000)
    ];

    var transactions = [
      { ref: 'TX-20871', ts: todayAt(10, 42), type: 'Don', eglise: 'saint-michel', detail: 'Appel de fonds · Salle paroissiale', moyen: 'MTN MoMo', montant: 25000, statut: 'Réussi' },
      { ref: 'TX-20870', ts: todayAt(10, 31), type: 'Don', eglise: 'mosquee-centrale', detail: 'Aide sociale', moyen: 'Moov Money', montant: 10000, statut: 'Réussi' },
      { ref: 'TX-20869', ts: todayAt(10, 12), type: 'Don', eglise: 'bethel', detail: 'Dîme', moyen: 'Carte bancaire', montant: 50000, statut: 'En attente' },
      { ref: 'CM-20871', ts: todayAt(10, 0), type: 'Commission', eglise: 'saint-michel', detail: 'Commission Baraka 0,75 % · TX-20871', moyen: 'Prélèvement auto', montant: 188, statut: 'Automatique' },
      { ref: 'VA-00412', ts: todayAt(9, 0), type: 'Versement auto', eglise: 'saint-michel', detail: 'Part église 99,25 % · Dons du 02/12', moyen: 'Virement auto', montant: -485000, statut: 'Automatique' },
      { ref: 'TX-20868', ts: todayAt(8, 55), type: 'Don', eglise: 'oshoffa', detail: 'Quête', moyen: 'Celtiis Cash', montant: 2000, statut: 'Échoué' },
      { ref: 'CM-20870', ts: todayAt(8, 50), type: 'Commission', eglise: 'mosquee-centrale', detail: 'Commission Baraka 0,75 % · TX-20870', moyen: 'Prélèvement auto', montant: 75, statut: 'Automatique' },
      { ref: 'TX-20867', ts: todayAt(8, 20), type: 'Don', eglise: 'sainte-cecile', detail: 'Aide pour les enfants', moyen: 'MTN MoMo', montant: 5000, statut: 'Réussi' },
      { ref: 'VA-00411', ts: daysAgoAt(1, 17, 5), type: 'Versement auto', eglise: 'mosquee-centrale', detail: 'Part église 99,25 % · Dons du 01/12', moyen: 'Virement auto', montant: -310500, statut: 'Automatique' },
      { ref: 'TX-20866', ts: daysAgoAt(1, 16, 48), type: 'Don', eglise: 'saint-michel', detail: 'Fête de Noël', moyen: 'Moov Money', montant: 10000, statut: 'Réussi' }
    ].map(tx);

    /* Chiffres de la plateforme : calculés à partir des églises pour rester cohérents */
    var platform = {
      version: 2,
      commissionRate: RATE,
      verseAujourdhui: 0,
      donsMois: 0,
      commissionMois: 0,
      txMois: 0,
      compteurs: { tx: 20871, rv: 412 }
    };

    var state = {
      version: 2,
      updatedAt: Date.now(),
      platform: platform,
      eglises: [
        {
          slug: 'saint-michel', nom: 'Paroisse Saint-Michel', confession: 'Catholique', ville: 'Cotonou', verifie: true, icone: 'church',
          evenements: [
            { id: 'ev-construction', categorie: 'Appel de fonds', motif: 'Construction', titre: 'Construction de la salle paroissiale', collecte: 3720000, objectif: 6000000, dateLimite: "Jusqu'au 20 déc. 2026", sansDate: false, icone: 'megaphone', desc: "Participons ensemble à la construction d'une salle paroissiale pour accueillir les fidèles." },
            { id: 'ev-noel', categorie: 'Événement', motif: 'Fête de Noël', titre: 'Fête de Noël de la paroisse', collecte: 860000, objectif: 1500000, dateLimite: 'Le 24 déc. 2026', sansDate: false, icone: 'calendar', desc: 'Préparons la fête de Noël et les paniers solidaires des familles.' },
            { id: 'ev-enfants', categorie: 'Solidarité', motif: 'Aide pour les enfants', titre: 'Aide pour les enfants', collecte: 410000, objectif: 800000, dateLimite: 'Sans date limite', sansDate: true, icone: 'heart', desc: 'Soutien scolaire, cantine et soins pour les enfants de la paroisse.' }
          ],
          stats: {
            jour: {
              total: 100000, dons: 8, anonymes: 2,
              evolution: [['08 h', 0], ['10 h', 2000], ['12 h', 62000], ['14 h', 2000], ['16 h', 11000], ['18 h', 2000], ['20 h', 21000]],
              variations: { total: '+4 %', dons: 'stable', moyen: '+2 %', anonymes: 'stable' }
            },
            semaine: {
              total: 462000, dons: 39, anonymes: 12,
              evolution: [['ven.', 56000], ['sam.', 1000], ['dim.', 81000], ['lun.', 37000], ['mar.', 24000], ['mer.', 44000], ['jeu.', 220000]],
              variations: { total: '+12 %', dons: '+8 %', moyen: '+3 %', anonymes: 'stable' }
            },
            mois: {
              total: 1648000, dons: 142, anonymes: 41,
              evolution: [['S1', 380000], ['S2', 402000], ['S3', 418000], ['S4', 448000]],
              variations: { total: '+9 %', dons: '+6 %', moyen: '+2 %', anonymes: 'stable' }
            },
            annee: {
              total: 15540000, dons: 1318, anonymes: 388,
              evolution: [['T1', 3320000], ['T2', 3640000], ['T3', 3900000], ['T4', 4680000]],
              variations: { total: '+18 %', dons: '+14 %', moyen: '+4 %', anonymes: 'stable' }
            }
          }
        },
        {
          slug: 'mosquee-centrale', nom: 'Mosquée Centrale', confession: 'Musulmane', ville: 'Porto-Novo', verifie: true, icone: 'landmark',
          evenements: [
            { id: 'ev-renovation', categorie: 'Appel de fonds', motif: 'Rénovation', titre: 'Rénovation de la salle de prière', collecte: 1840000, objectif: 3000000, dateLimite: "Jusqu'au 31 déc. 2026", sansDate: false, icone: 'megaphone', desc: 'Rénovons ensemble la salle de prière et les ablutions.' },
            { id: 'ev-social', categorie: 'Solidarité', motif: 'Aide sociale', titre: 'Aide sociale', collecte: 640000, objectif: 1000000, dateLimite: 'Sans date limite', sansDate: true, icone: 'heart', desc: 'Paniers alimentaires et soutien aux familles dans le besoin.' }
          ],
          stats: genericStats(268000, 58)
        },
        {
          slug: 'bethel', nom: 'Église Évangélique Bethel', confession: 'Évangélique', ville: 'Abomey-Calavi', verifie: true, icone: 'church',
          evenements: [
            { id: 'ev-temple', categorie: 'Appel de fonds', motif: 'Nouveau temple', titre: 'Nouveau temple Bethel', collecte: 5200000, objectif: 12000000, dateLimite: "Jusqu'au 30 juin 2027", sansDate: false, icone: 'megaphone', desc: 'Un lieu plus grand pour accueillir la communauté.' },
            { id: 'ev-jeunes', categorie: 'Événement', motif: 'Camp de jeunes', titre: 'Camp de jeunes 2027', collecte: 310000, objectif: 900000, dateLimite: 'Le 15 janv. 2027', sansDate: false, icone: 'calendar', desc: 'Une semaine de retraite et de formation pour les jeunes.' }
          ],
          stats: genericStats(187000, 33)
        },
        {
          slug: 'sainte-cecile', nom: 'Paroisse Sainte-Cécile', confession: 'Catholique', ville: 'Parakou', verifie: true, icone: 'church',
          evenements: [
            { id: 'ev-toiture', categorie: 'Appel de fonds', motif: 'Réfection de la toiture', titre: 'Réfection de la toiture', collecte: 1250000, objectif: 2500000, dateLimite: "Jusqu'au 28 févr. 2027", sansDate: false, icone: 'megaphone', desc: 'La toiture de l’église a besoin d’être entièrement reprise.' },
            { id: 'ev-patronale', categorie: 'Événement', motif: 'Fête patronale', titre: 'Fête patronale', collecte: 420000, objectif: 750000, dateLimite: 'Le 22 nov. 2026', sansDate: false, icone: 'calendar', desc: 'Célébrons ensemble Sainte-Cécile.' }
          ],
          stats: genericStats(143000, 27)
        },
        {
          slug: 'oshoffa', nom: 'Christianisme Céleste Oshoffa', confession: 'Céleste', ville: 'Porto-Novo', verifie: true, icone: 'church',
          evenements: [
            { id: 'ev-enfants-oshoffa', categorie: 'Solidarité', motif: 'Aide pour les enfants', titre: 'Aide pour les enfants', collecte: 380000, objectif: 800000, dateLimite: 'Sans date limite', sansDate: true, icone: 'heart', desc: 'Soutien aux enfants de la communauté.' }
          ],
          stats: genericStats(94500, 19)
        }
      ],
      donations: dons,
      transactions: transactions
    };

    /* Versements automatiques déjà exécutés (démonstration) */
    var payouts = {
      'saint-michel': [['02/12/2026', 'VA-00412', 'Dons du 02/12', 485000], ['01/12/2026', 'VA-00410', 'Dons du 01/12', 220500], ['30/11/2026', 'VA-00408', 'Dons du 30/11', 760000]],
      'mosquee-centrale': [['02/12/2026', 'VA-00409', 'Dons du 02/12', 412000], ['01/12/2026', 'VA-00409', 'Dons du 01/12', 392000]],
      'bethel': [['02/12/2026', 'VA-00407', 'Dons du 02/12', 300000], ['01/12/2026', 'VA-00407', 'Dons du 01/12', 261000]],
      'sainte-cecile': [['02/12/2026', 'VA-00406', 'Dons du 02/12', 250000], ['30/11/2026', 'VA-00406', 'Dons du 30/11', 179000]],
      'oshoffa': [['02/12/2026', 'VA-00405', 'Dons du 02/12', 160000], ['01/12/2026', 'VA-00405', 'Dons du 01/12', 123500]]
    };
    state.eglises.forEach(function (c) {
      var extra = churchPayouts(c.slug, c.nom, payouts[c.slug] || []);
      c.versementsAuto = extra.versementsAuto;
      c.verseAuto = extra.verseAuto;
      c.commissionTotale = extra.commissionTotale;
      c.verseAutoCount = extra.verseAutoCount;

      var m = (c.stats && c.stats.mois) || { total: 0, dons: 0 };
      var j = (c.stats && c.stats.jour) || { total: 0 };
      platform.donsMois += m.total || 0;
      platform.commissionMois += Math.round((m.total || 0) * RATE);
      platform.txMois += m.dons || 0;
      platform.verseAujourdhui += (j.total || 0) - Math.round((j.total || 0) * RATE);
    });
    platform.compteurs.rv = state.transactions.filter(function (t) { return t.type === 'Versement auto'; }).length + 400;

    return state;
  };
})();
