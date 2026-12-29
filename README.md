<div align="center">

<img src="public/favicon.svg" width="88" alt="WebAK980v2 logo">

# WebAK980v2

**A fast, safe, browser-only WebHID configurator for the AJAZZ AK980 V2 / AK980 V2 PRO keyboard.**

[![Live App](https://img.shields.io/badge/Open_App-ffb85a?style=for-the-badge&labelColor=141c1e)](https://ak980v2web.mrrifat.workers.dev)
[![License GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-5be8ae?style=for-the-badge&labelColor=141c1e)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Runtime_Deps-0-4cc9f0?style=for-the-badge&labelColor=141c1e)](package.json)
[![PWA Ready](https://img.shields.io/badge/PWA-Offline_Ready-b57edc?style=for-the-badge&labelColor=141c1e)](public/manifest.webmanifest)

</div>

WebAK980v2 replaces the official AJAZZ Windows software with a single, zero-install web app that runs directly in desktop **Chrome**, **Edge**, or **Brave**. All profiles, macros, and backups stay strictly inside your browser — no account, no cloud sync, no telemetry.

---

## Quick Start

1. **Close the official AJAZZ app** (including its tray icon — it polls the keyboard continuously and breaks WebHID writes).
2. Open **[ak980v2web.mrrifat.workers.dev](https://ak980v2web.mrrifat.workers.dev)** in desktop Chrome, Edge, or Brave.
3. Click **Connect** and select your AK980 V2. The app connects in **read-only mode** first.
4. Edit lighting, keymaps, per-key RGB, macros, or TFT screen cards in the live preview.
5. Click **Review Changes** to inspect the exact diff before applying.
6. Click **Unlock Writes** → **Apply Changes** to write to your keyboard (an automatic backup is saved first).

---

## Supported Connections

| Mode | USB VID:PID | Command Channel | Screen Channel | Capabilities |
|---|---|---|---|---|
| **USB-C (Standard)** | `0C45:8009` | `MI_03` (`0xFF13`, 64 B feature) | `MI_02` (`0xFF68`, 4 KB output) | Lighting, Per-Key RGB, Base + FN Keymap, Macros, System, Live Stream (`04 20`), Clock & TFT Screen |
| **USB-C (FW 769 / 770)** | `0C45:8039` | `MI_02` (`0xFF68`, 64 B `AA`/`55`) | `MI_03` (`0xFF67`, 4104 B output) | Lighting (+ read-back), Per-Key RGB, Base + FN Keymap (+ read-back), Macros, System, Live Stream (`0x32`), Clock & TFT Screen |
| **2.4 GHz Dongle** | `0C45:FEFE` | `MI_03` (`0xFF60`, 32 B `sum8`) | — | Lighting, Per-Key RGB, Base + FN Keymap, Macros, System, Clock & 19-Bar Music Rhythm (`0B 1C 00`) |

> **Note:** Bluetooth does not expose a configuration channel in the official AJAZZ driver.

---

## Feature Overview

| Tab | What You Can Do |
|---|---|
| **Lighting** | All **19 verified built-in effects** + Per-Key RGB (`0x80`), brightness (0–5), speed (0–5), direction, solid color picker & swatches, and colorful rainbow mode. |
| **Keymap** | Full **97-key Base & FN layers** with Keys, **Modifier combos** (`Ctrl`/`Shift`/`Alt`/`Win` + key), Media, Mouse, Windows Shortcuts, **Multi-Key sequences** (`0x07`), Disable, and **Macros with repeat mode** (*Once*, *Repeat N*, *Toggle*, *Hold*). Toggle **Legends: Default / Remapped** right on the keycaps. The `FN` key stays protected. |
| **Per-Key RGB** | Click or drag across the 97 keys to paint, erase, or eyedrop colors. Includes **Paint by Typing** and quick groups (**WASD**, **Arrows**, **F1–F12**, **Numpad**, **Fill All**, **Clear**). |
| **Live** | Stream RAM-only effects (**Rainbow Wave**, **Audio Spectrum**, **Aurora**, **Fire**, **Ocean**, **Matrix Rain**, **Pulse**) over USB-C (~18 fps, zero flash wear), or drive the **2.4 GHz Music Rhythm** 19-bar equalizer with **Microphone**, **Tab / System Audio**, or **Demo Wave**. |
| **Macros** | Create up to **100 macros** with key recording, **type-text → keystrokes** generator, mouse clicks, inline **delay editing**, step **reorder / duplicate / delete**, live preview playback on the keyboard stage, and stock **2700-byte** memory meter. |
| **TFT Screen** | **1.14" (`240×135`) RGB565 LE** studio: decode static PNG/JPG or **multi-frame GIF/WebP** (up to 140 frames with filmstrip preview & delay slider), render 4 built-in templates (**Clock**, **Cyber**, **Minimal**, **Banner**) with custom title/subtitle, sync keyboard clock, and upload over USB-C with ETA + **Cancel** button. |
| **Performance** | Wireless sleep timer, key response level (1–5), `FN` Momentary/Toggle mode, interactive **Key Tester**, FW 769/770 hardware read-back, **unlimited Profile Manager** (duplicate / delete / JSON import & export), **Backup Vault** with one-click restore, and live **HID Diagnostics** log. |

### Extras
- **4 Keycap Colorways**: *Studio*, *Obsidian*, *Cream*, and *Glacier*.
- **Mechanical Switch Sound Preview**: Optional Web Audio synth (`Off`, `Thock`, `Tactile`, `Clicky`) — zero external audio files.
- **Interactive Rotary Knob**: Click to switch Volume / Brightness preview and scroll to adjust.
- **Review Changes Modal**: Inspect every lighting, per-key, keymap, macro, and system diff before clicking Apply.
- **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y`) and **Offline-Ready PWA** (installable from Chrome/Edge).

---

## Safety Rules

WebAK980v2 is built around strict hardware safety guards inside [`src/protocol/transport-policy.ts`](src/protocol/transport-policy.ts):

- Writes **always start locked** when you connect and lock again on disconnect.
- Every outgoing packet is checked against a strict per-transport **command allowlist**.
- Known Sonix **ISP / firmware-update / bootloader** sequences are permanently blocked.
- Factory reset (`0x0F` on FW 769/770) is permanently blocked.
- The `FN` key is protected so you can't lock yourself out of the FN layer.
- A local browser backup is created automatically before every **Apply**.

---

## Project Structure

```text
├── index.html                  # App shell, strict CSP, Review Changes modal
├── public/
│   ├── favicon.svg             # 98% keyboard + TFT screen icon
│   ├── manifest.webmanifest    # PWA manifest
│   └── sw.js                   # Offline-first service worker
├── src/
│   ├── protocol/
│   │   ├── constants.ts        # 97-key geometry, 19 effects, RT_SLOTS, actions
│   │   ├── codecs.ts           # Pure byte codecs (lighting, keymap, macros, TFT RGB565)
│   │   └── transport-policy.ts # Command allowlists & bootloader safety guard
│   ├── hardware/
│   │   ├── webhid.ts           # USB-C (8009), FW 769/770 (8039), 2.4G (FEFE) client
│   │   └── lighting-engine.ts  # 60fps effect + audio-reactive preview engine
│   ├── ui/
│   │   ├── audio.ts            # Web Audio FFT MusicAnalyzer (19 bars, 0–6)
│   │   ├── switch-audio.ts     # Synthetic mechanical switch sound generator
│   │   ├── screen-studio.ts    # Multi-frame GIF decoder & card templates
│   │   ├── profile-diff.ts     # Before/after diff engine for Review modal
│   │   ├── storage.ts          # Local profile & backup vault persistence
│   │   └── el.ts               # Safe DOM builder (no innerHTML, no eval)
│   ├── style.css               # 4 colorways, keyboard stage, modal & sliders
│   └── main.ts                 # UI controller & 60fps animation loop
├── test/
│   ├── protocol.test.mjs       # Layout, codecs, framing & safety policy tests
│   └── features.test.mjs       # Diff, repeat modes, audio & ETA tests
├── .github/workflows/deploy.yml # CI test/build + Cloudflare Workers auto-deploy
└── wrangler.jsonc              # Cloudflare Workers static assets config
```

---

## Development & Testing

Requires **Node.js 22+**.

```sh
npm install
npm run dev      # Local dev server at http://127.0.0.1:5173
npm test         # Run protocol, safety, diff & feature unit tests
npm run build    # Strict TypeScript check + Vite production build
```

---

## Deployment (Cloudflare Workers)

Configured via [`wrangler.jsonc`](wrangler.jsonc) for **`ak980v2web.mrrifat.workers.dev`**.

### Automatic (GitHub Actions)
1. Go to your GitHub repo **Settings → Secrets and variables → Actions**.
2. Add a secret named `CLOUDFLARE_API_TOKEN` (with Cloudflare Workers Scripts Edit permission).
3. Every push to `main` automatically runs `npm test`, `npm run build`, and `wrangler deploy`.

### Manual
```sh
export CLOUDFLARE_API_TOKEN="<your-token>"
npm run deploy
```

> Never commit API tokens or `.env` files to the repository.

---

## Credits & License

- UI architecture and safety philosophy inspired by **[WebMK75](https://github.com/mehashonhold/webmk75)** (GPL-3.0).
- AJAZZ AK980 V2 / PRO HID protocol notes from **[AK980-Manager](https://github.com/j0p3s/AK980-Manager)** (GPL-3.0).
- Licensed under **[GPL-3.0](LICENSE)**. Not affiliated with or endorsed by AJAZZ. Use at your own risk.
