# Virtual Closet

An installable web app (PWA) for your clothes. Done so far: add a photo and see it in your closet (Milestone 1), and three tabs, Closet, Add and Outfits, in the new lavender palette (Milestone 2). Wireframes and flows: [docs/flows.md](docs/flows.md).

- React + TypeScript + Vite, `vite-plugin-pwa` (offline + installable), Dexie (photos stored on the device in IndexedDB).
- Photos are resized to 1600 px on the phone and re-encoded as JPEG, which strips EXIF/location data.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173, also on your LAN
npm run build && npm run preview
```

Needs Node 20.19+ or 22.12+. The `.nvmrc` pins Node 26, so run `nvm use` first.

## Live

https://virtual-closet.elaine13.workers.dev

Deploy a new version (you must be logged in with `npx wrangler login`):

```bash
nvm use && npm run deploy
```

## Put it on your iPhone

1. Open https://virtual-closet.elaine13.workers.dev in **Safari**.
2. Tap the **Share** button, scroll down, and tap **Add to Home Screen**, then **Add**.
3. Open **Closet** from your Home Screen and add photos there. Photos saved in the Safari tab stay in Safari and do not carry over to the installed app.

Updates arrive automatically: after a deploy, open the app, close it, and open it again.
