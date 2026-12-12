# Virtual Closet

An installable web app (PWA) for your clothes. Done so far: the app shell and tabs (Milestones 1–2), clothing templates with bulk add (Milestone 3), and photo upload, one at a time or in batches of up to 10, with AI tag suggestions you check before saving (Milestone 5), and closet backups in the Settings tab. Wireframes and flows: [docs/flows.md](docs/flows.md).

- React + TypeScript + Vite, `vite-plugin-pwa` (offline + installable), Dexie (photos stored on the device in IndexedDB).
- Photos are resized to 1600 px on the phone and re-encoded as JPEG, which strips EXIF/location data.
- AI tagging: the app sends a 768 px copy to the Worker (`worker/index.ts`), which checks a passcode and asks Gemini Flash-Lite for tags. The Gemini key stays on the Worker. Without AI (offline, no passcode, or an error) you fill in the tags yourself, with the color sampled from the middle of the photo. In a batch, photos are tagged 2 at a time while you check the first ones; if Gemini's rate limit is hit, the batch pauses 20 s and tries that photo once more.
- Weather auto-fill: type your city once on the New outfit form (Open-Meteo geocoding; the name and coordinates rounded to about 1 km are saved on the phone). The form then asks Open-Meteo, straight from the browser, for today's feels-like high and low and chance of rain, caches it for an hour, and pre-picks the Weather chip (Rain, Hot, Cold or Mild; rules in `src/weather.ts`). You can still tap another chip. With no city, offline or on an error, nothing is pre-picked. Open-Meteo needs no key and is free for non-commercial use.
- AI outfit picks (experiment): the outfit rules make a shortlist of 12 valid outfits, and the Worker's `/api/outfits` asks Gemini to reorder it for style and your 👍/👎 history. Gemini can only choose among the rules' outfits, and its sentence is dropped if it names a piece the outfit doesn't have. Without AI the deck is the rules' own top 3. A tally under the New outfit form compares AI cards with rule cards.
- Settings has an Enable AI switch (on by default) that covers both photo tags and outfit picks. While it's off, the app never calls `/api/*`.
- Backups (`src/backup.ts`, `src/zip.ts`): Settings exports the closet as one zip: `closet.json` (items, saved outfits, votes, never-pair rules, weather city) plus the photos, unencrypted. The AI passcode and unfinished batch photos are left out. Importing merges: nothing is removed, and if an item is both on the phone and in the backup, the one edited last wins. Importing the same file twice changes nothing, so an interrupted import is finished by running it again. Nothing is uploaded.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173, also on your LAN
npm run build && npm run preview
```

`npm run dev` doesn't run the Worker, so AI tagging falls back to manual tags there. To test AI tagging locally, copy `.dev.vars.example` to `.dev.vars`, fill in your key and a passcode, then:

```bash
npm run dev:worker # http://localhost:8787
```

Needs Node 20.19+ or 22.12+. The `.nvmrc` pins Node 26, so run `nvm use` first.

## Live

https://virtual-closet.elaine13.workers.dev

AI tagging needs two secrets on the Worker, set once (each command asks you to paste the value):

```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put PASSCODE
```

The version at the top of Settings is major.minor from `package.json` plus the number of commits (set in `vite.config.ts`), so every commit raises it. Commit before deploying, or the new build shows the previous number.

Deploy a new version (you must be logged in with `npx wrangler login`):

```bash
nvm use && npm run deploy
```

## Put it on your iPhone

1. Open https://virtual-closet.elaine13.workers.dev in **Safari**.
2. Tap the **Share** button, scroll down, and tap **Add to Home Screen**, then **Add**.
3. Open **Closet** from your Home Screen and add photos there. Photos saved in the Safari tab stay in Safari and do not carry over to the installed app, unless you export a backup in the Safari tab (Settings) and import it in the app.

Updates arrive automatically: after a deploy, open the app, close it, and open it again.
