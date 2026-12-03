# Next.js security update

This project has been updated from Next.js 16.4.2 to Next.js 16.4.6.

- `package.json` now requires `next` `^16.4.6`.
- `package-lock.json` locks `next`, `@next/env`, and all platform SWC packages to 16.4.6.
- `Dockerfile` now copies `package-lock.json` and uses `npm ci` for reproducible installs.
- React and React DOM remain at 19.3.1. Application source files and Supabase schema were not changed.

Before running locally, restore your private `.env.local` file (it is intentionally not included in this archive). Then run:

```bash
npm ci
npm ls next --depth=0
npm run build
```

The expected installed version is `next@16.4.6`. Deploy only after the production build succeeds.
