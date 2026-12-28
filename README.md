# Carty G

Cartography & Geography: a tap-the-globe geography study and party game.

Play: https://dipkilla.github.io/globe-tap-trainer/

## How this repo is laid out

- `index.html` and `assets/` are the built site that GitHub Pages serves.
- `source/` is the app: React, Tailwind CSS, Lucide icons and Recharts, built with Vite.
  - `src/game.js` is the globe engine, scoring and session logic.
  - `src/App.jsx`, `Home.jsx`, `Game.jsx` and `ui.jsx` are the screens.
  - `tests/suite.py` is the pass/fail browser suite, run twice per browser type before each release.
- To rebuild: `cd source && npm install && npm run build`.
- `app.js`, `data.js`, `world*.json` and `terrain.jpg` in the root are the pre-React version 8, kept for phones that still have the old page cached. They can be deleted later.

Design follows the mobile-app-ui-design playbook by ceorkm (MIT).
