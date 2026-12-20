# Encaisser les abonnements depuis l'Algérie — recherche (non intégré)

Recherche web du 20 déc. 2026. À RE-VÉRIFIER avant toute décision : les conditions changent et des sources se contredisent.

## Constats
- **Stripe Payments** : pas disponible pour une société enregistrée en Algérie (source secondaire, mise à jour avril 2026 : https://thecondia.com/stripe-africa-payments-tax-2025/). Contournement habituel : Stripe Atlas (société américaine) → **payant et engageant (juridique/fiscal)** : hors budget 0 DA, non recommandé sans votre accord.
- **Stripe Global Payouts / Connect Express** accepte l'Algérie comme pays *destinataire* de virements (DZD, virement bancaire) : https://docs.stripe.com/global-payouts/recipient-countries. C'est un produit de *versement*, pas d'encaissement.
- **Merchant of Record Polar.sh** : liste l'Algérie parmi les pays où l'on peut recevoir des versements (via Stripe Connect Express) ; les clients paient Polar, donc Stripe Payments n'a pas besoin d'exister en Algérie : https://polar.sh/docs/merchant-of-record/supported-countries
  - Frais officiels : 4 % + 0,40 $ par transaction (https://docs.polar.sh/documentation/polar-as-merchant-of-record/fees), + frais de versement Stripe 0,25 % + 0,25 $ (https://polar.sh/docs/merchant-of-record/payouts) ; délai 4 à 7 jours ouvrés. **Contradiction** : un comparatif tiers (fungies.io) affirme une hausse en mai 2026 (5 % + 0,50 $ « Starter »). À confirmer sur la page officielle.
  - Un MoR gère aussi la TVA/taxes internationales (avantage majeur pour US/UK/CA/UE).
- Un article tiers (turbostarter.dev) indique que Lemon Squeezy cesserait le traitement le 31 mars 2027 : **non vérifié** ; ne pas le choisir sans confirmation officielle.
- Non étudiés : Paddle, Payoneer, Wise, Creem (disponibilité Algérie non vérifiée) ; **réglementation algérienne des changes et fiscalité** (à confirmer avec un comptable/juriste local).

## Piste proposée (aucune action sans votre accord)
1. Vérifier sur polar.sh, avec un compte gratuit, que votre profil (personne physique ou entreprise) est accepté et que le versement vers votre banque algérienne ou un compte en devise fonctionne.
2. Si oui : intégration via webhook (Cloudflare Worker) qui met à jour la table `subscriptions` (colonnes `provider*` déjà prévues) ; basculer `BILLING_LIVE` à `true` seulement après test en mode bac à sable.
