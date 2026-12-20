# État du projet — 20 décembre 2026

## Terminé ET testé
- Inscription, connexion, déconnexion, protection des pages (redirections), sessions HttpOnly, limitation des tentatives.
- Récupération de mot de passe : **flux complet fonctionnel mais l'e-mail n'est PAS envoyé** (lien dans la boîte simulée `/dev/outbox`, désactivée en production). L'interface le dit clairement.
- Clients : ajout, modification, suppression (cascade), recherche, coordonnées, historique des factures, solde restant par devise.
- Factures : création/modification, numéro auto-suggéré et unique par utilisateur, dates, montant exact, 6 devises, annulation/restauration, suppression, statuts automatiques, filtres, pagination.
- Import CSV (atomique, rapport d'erreurs par ligne, 300 lignes max) et export CSV (anti-injection de formules).
- Paiements complets et partiels, soldes automatiques, refus du sur-paiement (atomique), historique global et par facture, suppression.
- Relances : 5 étapes générées par modèles, étape suggérée selon le retard, modification, copie, sauvegarde, « marquer comme envoyé », file des factures à relancer.
- Rapports : aging 0 / 1–30 / 31–60 / 61–90 / 90+, par devise, détail par facture, export CSV.
- Tableau de bord : impayés, retards, à échoir 30 j, encaissé (mois / 30 j / 6 mois), bande d'ancienneté, « surveillance des mauvais payeurs ».
- Offres FREE / SOLO 19 $ / AGENCY 39 $ / STUDIO 79 $ : quotas et fonctionnalités appliqués côté serveur, page d'usage, rétrogradation sans perte de données.
- Thèmes clair/sombre (mémorisé), responsive (CSS), en-têtes de sécurité, pages 404/erreur.

## Volontairement NON fait
- **Paiement des abonnements** (aucun faux système ; voir `PAYMENTS_ALGERIA.md`).
- **Envoi d'e-mails** (relances et récupération de mot de passe) : l'utilisateur copie/colle.
- **Import/stockage PDF** (décision du fondateur : stockage PDF plus tard).
- IA générative (modèles à règles uniquement).

## Restant / à valider avant de vendre
1. **Risque n°1 — plan Workers gratuit** : la limite documentée est 10 ms de CPU par requête ; Cloudflare indique que le rendu côté serveur avec authentification consomme typiquement 10 à 20 ms. Non mesurable en local. Test indispensable après un déploiement de préproduction (avec votre accord) : si des erreurs 1102 apparaissent, options = plan Workers Paid (5 $/mois, hors budget 0 DA) ou réduire le rendu serveur (pages statiques + API JSON).
2. Prestataire de paiement et retrait depuis l'Algérie (voir `PAYMENTS_ALGERIA.md`) ; aspects juridiques/changes algériens non étudiés.
3. Fournisseur d'e-mail transactionnel à palier gratuit (à choisir avec vous).
4. Revue visuelle sur vrais écrans (aucune capture examinée), tests d'accessibilité.
5. Conditions d'utilisation, politique de confidentialité, RGPD (suppression/export du compte), page de suppression de compte.
6. Quotas des offres : propositions à valider (FREE 3 clients/10 factures ; SOLO 25/150 ; AGENCY 100/1000 ; STUDIO illimité).
7. Fuseau horaire : échéances en UTC ; option par utilisateur à ajouter.
8. Langues et formats régionaux (anglais seulement, comme demandé).
9. Quota D1/Workers gratuits (100 000 requêtes/jour, 50 sous-requêtes externes et 1 000 vers services Cloudflare par invocation) : suffisant pour démarrer ; surveiller.
