# MarketBVI

Order from every Tortola vendor in one cart. v1 scope: `docs/SCOPE.md`. Rules for AI and humans: `CLAUDE.md`. Status: `docs/PROGRESS.md`.

```bash
npm install
npm run dev        # http://localhost:3000 — pick a property or a vendor
npm test           # money + planner tests
npm run typecheck && npm run build
```

Runs on dummy data in the browser (no keys needed). Supabase is wired in after flows 1–5 work; see `.env.example` and `supabase/migrations/`.
