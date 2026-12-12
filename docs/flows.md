# Flows and wireframes

The wireframes are on a Claude Design canvas: [Virtual Closet wireframes](https://claude.ai/artifact/BNfCEGWBVDGneUwFXH8ih1). Press Play on any screen to click through it.

## Screens

1. **Welcome and install:** "Add to Home Screen" steps before the first save, then "Try the demo closet" or "Start my own closet". Shown only in Safari.
2. **Closet:** 3-column grid, a Filters button that opens a sheet with every kind of tag: category, color, warmth, occasion and rain. Only tags some item has are listed, with counts. Tags of one kind combine with OR, different kinds with AND (Blue or Red, and Work). Filters stay while you open an item and come back.
3. **Add items:** Templates (shirt, sweater, pants, shorts, skirt, dress, sneakers, boots, jacket, bag: pick several shapes and one color, see what will be saved, add them all) or Photo (square crop guide). Photo takes one photo or a batch of up to 10: AI tags them in the background, 2 at a time, and you check them one at a time ("Photo 3 of 8", Save & next, Skip). An unfinished batch is kept on the phone, and the Add tab offers to continue it or discard it.
4. **Item detail and edit:** name, category, color, warmth, occasions, rain-safe. Fields you change are marked and never overwritten by AI.
5. **Outfits:** "Create new outfit" at the top, then saved outfits.
6. **New outfit:** occasion, weather and an optional color preference, then "Suggest outfit". With a city set, the Weather chip is pre-picked from today's forecast, with a line under it ("Boston today: feels like 38–25°F, 2% rain → Cold"). Tapping another chip wins until you go back to the Outfits list. "Set your city" (later "Boston · Change") opens a search box with up to 5 matching places. Rain is a 50%+ chance of rain with a feels-like high above 45°F; otherwise Hot at 80°F+, Cold at 50°F or less, Mild in between. With no city, offline or on an error, nothing is pre-picked and a quiet note says why.
7. **Suggested outfit:** a collage with top above bottom and jacket, shoes and accessories down the side, plus Shuffle, thumbs up/down, never pair and Save.
8. **Settings:** the app version in small text under the title, then one short list. *Location* sets the weather city (the same one as on the New outfit form). *Enable AI* turns off photo tags and outfit picks together; photos then get manual tags and the outfit rules pick alone. *Export / Import*: Export packs everything into one zip, then *Save file* opens the share sheet (or downloads it). Import shows what the file would add and update before anything is written, then merges it: nothing is removed, the copy edited last wins, and items deleted since the backup come back. The wireframes don't show this screen or the fourth tab yet.

## Navigation

Four tabs: Closet, Add, Outfits and Settings. Routes live in the URL hash (`#/closet`, `#/add`, `#/outfits`, `#/settings`), so the static Worker and the offline cache need no server routes.

## Rules from the design review

- Item names never include the color, since color is its own tag.
- The color picker has a custom color option.
- Accessories (bags, glasses, jewelry) are optional in outfits. Only the bag has a template; the others are added by photo.

## Palette (WCAG AAA)

| Role | Color | Contrast |
|---|---|---|
| Background | `#F3EAF4` lavender mist | — |
| Chips, controls | `#EADDE1` lavender blush | — |
| Text, primary buttons | `#2B322E` | 11:1 |
| Secondary text | `#454E49` | 7.3:1 |
| Accent (white text on it) | `#6B4656` deep mauve | 8:1 |
| Outlines | `#6A766F` dim grey | 3:1+ |
| Decoration only | `#AB8291` dusty mauve, `#E5CEDC` thistle | — |
