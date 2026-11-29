# HelpPilot

An IT help desk: people file support tickets, and support staff triage, assign, resolve and document them, with AI help for triage, replies and knowledge articles.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **Requester**: anyone who signs up. Files tickets and only sees their own tickets, replies, ratings and notifications, plus published knowledge articles.
- **Agent**: sees and works all tickets, writes internal notes and knowledge articles, sees the team and SLA dashboards, uses the AI tools.
- **Team Lead**: same access as an Agent today; escalations can be routed to Team Leads.
- **Admin**: everything, plus categories, tags, SLA policies, the audit log and Admin > Team (who is staff).

Sign-up is open: a new account is a Requester. Staff roles are only granted by an Admin in Admin > Team. If the help desk is internal only, restrict sign-ups in Clerk (for example to your email domain).

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex env set OPENROUTER_API_KEY <your-key> --prod
   npx convex env set OPENROUTER_MODEL <model-id> --prod   # optional; defaults to the free Nemotron model
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   npx convex run users:activateAdmin '{"email":"you@example.org"}' --prod
   ```
   After that, manage everyone else from the app.

To load starter categories, SLA policies and tags into a fresh deployment, run `npx convex run seed:seedDatabase --prod` once.
