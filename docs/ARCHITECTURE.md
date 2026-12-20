# Architecture

## Vue d'ensemble
Navigateur → Cloudflare Worker (Next.js via OpenNext) → D1 (SQLite). Pas d'autre service.

| Couche | Choix | Raison |
|---|---|---|
| UI | Next.js App Router, composants serveur, CSS maison (thèmes clair/sombre), polices IBM Plex auto-hébergées | Aucune dépendance CDN, CSP stricte |
| Auth | **Better Auth** 1.7 + `kysely-d1` | Bibliothèque éprouvée plutôt que code maison ; sessions en base, cookies HttpOnly/SameSite=Lax |
| Données | D1, requêtes SQL **paramétrées** uniquement, couche `src/services/*` | Pas d'ORM : moins de poids, SQL lisible et testé |
| Validation | zod 4, côté serveur, à l'entrée de chaque service | Les actions et l'import CSV passent par les mêmes règles |

## Sécurité
- **Autorisation côté serveur** : `requireUser()` en tête de chaque page/action ; chaque requête SQL filtre sur `user_id` ; une ressource d'un autre utilisateur renvoie « introuvable » (404). Testé à 3 niveaux (services, HTTP, API CSV).
- **Injections SQL** : aucune concaténation de valeurs utilisateur ; jokers `LIKE` échappés (testé avec `'; DROP TABLE`).
- **XSS** : React échappe tout ; CSP `default-src 'self'` + `frame-ancestors 'none'` ; `X-Frame-Options`, `nosniff`, `Referrer-Policy`. Limite connue : `script-src 'unsafe-inline'` (script d'amorçage du thème et scripts Next).
- **CSRF** : cookies SameSite=Lax + vérification Origin des Server Actions par Next.js.
- **Injection de formules CSV** : cellules débutant par `= + - @` neutralisées à l'export.
- **Mots de passe** : PBKDF2-SHA-256, 100 000 itérations, sel aléatoire, comparaison en temps constant. *Compromis* : Cloudflare plafonne PBKDF2 à 100 000 itérations (OWASP recommande 600 000) ; le hachage par défaut de Better Auth (scrypt JS) dépasserait la limite CPU du plan gratuit.
- **Force brute** : limiteur atomique D1 (`app_rate_limit`) sur connexion, inscription et réinitialisation (par IP et par e-mail) + limiteur Better Auth sur ses routes HTTP. Conséquence assumée : 5 échecs/minute sur une adresse la verrouillent 1 minute (déni de service temporaire possible).
- **Énumération de comptes** : la connexion et la réinitialisation répondent identiquement ; l'inscription révèle qu'une adresse existe (compromis d'ergonomie classique).
- **Secrets** : `BETTER_AUTH_SECRET` via `wrangler secret` ; `.dev.vars` ignoré par git.
- **PDF** : non implémentés (décision : saisie manuelle + CSV pour le MVP) donc aucune surface d'attaque fichier, sauf le CSV (300 Ko max, 300 lignes, type non exécuté).

## Modèle de données (`migrations/`)
`user/session/account/verification/rateLimit` (Better Auth) · `profiles` · `subscriptions` · `clients` · `invoices` · `payments` · `reminders` · `dev_outbox` · `app_rate_limit`.
Montants en **centimes entiers** (jamais de flottants) ; devise par facture ; totaux jamais mélangés entre devises. Suppression d'un client = cascade (factures, paiements, relances).

## Statuts et ancienneté (calculés, jamais saisis)
`paid` · `overdue` (échéance < aujourd'hui, solde > 0) · `partial` · `open` · `void`. Retard dès J+1. Tranches : non échu, 1–30, 31–60, 61–90, 90+. Dates comparées en **UTC**. Le filtre SQL et la fonction TypeScript sont vérifiés équivalents par test.

## Abonnements
`src/lib/plans.ts` = source unique (prix du brief, quotas **proposés** modifiables). Contrôles serveur : nb de clients/factures, import CSV, export CSV, détail des rapports, sauvegarde des relances. Abonnement annulé → limites FREE ; les données sont conservées. **Aucun paiement** : `BILLING_LIVE=false` ; un interrupteur « mode test » (variable `ALLOW_TEST_PLAN_SWITCH`) permet d'essayer les paliers en développement et est refusé en production.

## Assistant de relances
`ReminderGenerator` (interface) + `templateGenerator` (modèles à règles, 5 étapes, tutoiement évité, montants/dates/jours de retard injectés). Aucune IA connectée. Un futur générateur LLM n'a qu'à implémenter l'interface côté serveur. Analyse de retards : « surveillance des mauvais payeurs » = moyenne des jours de retard historiques par client (règle SQL), pas du machine learning.
