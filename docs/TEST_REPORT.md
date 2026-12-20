# Rapport de tests (exécutés, pas supposés)

Environnement : Ubuntu 24.04, Node 22, Next 16.5.3, wrangler/workerd 4.176, D1 locale (SQLite). 20 déc. 2026.

| Suite | Fichier | Résultat |
|---|---|---|
| Unitaires (argent, dates, statuts, tranches, CSV, mot de passe, relances, plans) | `tests/unit.test.ts` | 34 / 34 |
| Intégration sur D1 réelle (CRUD, paiements, isolation, limites, import/export, relances, rapports) | `tests/services.test.ts` | 22 / 22 |
| Authentification Better Auth sur D1 | `tests/auth.test.ts` | 9 / 9 |
| Limiteur de débit | `tests/ratelimit.test.ts` | 3 / 3 |
| **Bout en bout HTTP sur le vrai worker** (formulaires réels, cookies, redirections) | `tests/e2e.mjs` | 71 / 71 |
| Typecheck TypeScript strict | `npm run typecheck` | 0 erreur |
| Build Next.js + OpenNext | `npm run cf:build` | OK, 27 routes |
| Taille du worker | `wrangler deploy --dry-run` | 7 670 Kio / **1 547 Kio gzip** (limite gratuite documentée : 3 Mo) |

## Défauts trouvés PAR les tests et corrigés
1. `parseMoneyToCents("12.345")` renvoyait 12 345,00 au lieu de refuser (facteur ×1000 silencieux). Règles de regroupement strictes ajoutées.
2. **Brute-force non limité** : le limiteur de Better Auth ne couvre pas les appels directs depuis les actions serveur. Limiteur applicatif atomique ajouté (migration 0003), testé en concurrence (12 appels parallèles → exactement 5 passent).
3. Trois attentes de test erronées (règle croisée zod, recherche `%`, marqueurs `<!-- -->` de React) : corrigées côté test, comportement de l'application confirmé correct.

## Ce qui prouve l'isolation entre utilisateurs
Tentatives croisées sur 16 chemins (lecture, modification, suppression, rattachement d'une facture au client d'autrui, paiements, relances, listes, tableau de bord, exports) : toutes refusées ; données de A intactes ; 404 HTTP sur 5 URLs ; exports CSV sans fuite.

## NON testé (à ne pas considérer comme validé)
- **Limite CPU de 10 ms du plan gratuit** : non reproductible en local. Risque réel (voir STATUS.md).
- Rendu visuel sur navigateurs/mobiles réels, accessibilité au lecteur d'écran, thème sombre à l'œil : le HTML/CSS est produit mais **aucune capture n'a été examinée**.
- Comportement sur D1 distante (latence, limites de requêtes par invocation), charge, concurrence réelle multi-isolats.
- Livraison d'e-mails (non implémentée), paiements (non implémentés).
- Les sessions sur HTTPS (cookie `Secure`) : testé en HTTP local uniquement.
