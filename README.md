# AgencyCash — Get Paid Faster. Stay in Control.

SaaS de suivi des factures et des relances de paiement pour agences, studios et freelances.
Stack : Next.js 16 · OpenNext · Cloudflare Workers · Cloudflare D1 · Better Auth. Aucune dépendance Python, aucun service payant.

## Installation locale

Prérequis : Node.js 20+ (testé avec 22) et npm.

```bash
npm install
cp .dev.vars.example .dev.vars          # puis remplacer BETTER_AUTH_SECRET par une valeur aléatoire :
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npm run db:migrate:local                 # crée la base D1 locale (.wrangler/state)
npm run cf:preview                       # build + serveur Workers local sur http://localhost:8787
```

Pour le développement avec rechargement à chaud : `npm run dev` (http://localhost:3000, mettre `BETTER_AUTH_URL=http://localhost:3000` dans `.dev.vars`).

## Tests

```bash
npm test                                 # 68 tests (unitaires + intégration sur D1 locale réelle)
npm run typecheck
npm run cf:build && npm run cf:preview   # dans un terminal ; dans un autre :
npm run test:e2e                         # 71 vérifications HTTP de bout en bout (base vierge recommandée)
```
Pour une base vierge : `rm -rf .wrangler/state && npm run db:migrate:local`.

## Déploiement (NE PAS FAIRE sans décision explicite du fondateur)

1. `npx wrangler login` puis `npx wrangler d1 create agencycash` ; coller le `database_id` dans `wrangler.jsonc`.
2. `npm run db:migrate:remote`
3. `npx wrangler secret put BETTER_AUTH_SECRET` et `npx wrangler secret put BETTER_AUTH_URL` (URL publique https).
4. Dans `wrangler.jsonc` : `"APP_ENV": "production"`, `"ENABLE_DEV_OUTBOX": "false"`, `"ALLOW_TEST_PLAN_SWITCH": "false"`.
5. `npm run cf:deploy`

⚠ Lire `docs/STATUS.md` (risques connus) avant de déployer.

## Sauvegardes et migrations
- Code : historique git (`git log`), un commit par jalon.
- Base : migrations SQL versionnées dans `migrations/` (0001 auth, 0002 métier, 0003 limiteur). Ne jamais modifier une migration appliquée : en ajouter une nouvelle.
- Export de la base distante : `npx wrangler d1 export agencycash --remote --output backup.sql` (à planifier régulièrement).
