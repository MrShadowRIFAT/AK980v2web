<div align="center">

<img src="public/favicon.svg" width="84" alt="">

# WebAK980v2

**Configure your AJAZZ AK980 V2 keyboard directly from the browser.**

[![Live App](https://img.shields.io/badge/Open_the_app-ffb85a?style=for-the-badge)](https://ak980v2web.mrrifat.workers.dev)
[![License GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-5be8ae?style=for-the-badge&labelColor=1e282a)](LICENSE)

</div>

WebAK980v2 is a zero-install, browser-only (WebHID) configurator for the **AJAZZ AK980 V2 / AK980 V2 PRO** (97-key layout with 1.14" TFT screen and metal rotary knob), inspired by [WebMK75](https://github.com/mehashonhold/webmk75).

All profiles, macros, and backups stay in your browser. Nothing is uploaded anywhere.

## Supported Connections

| Mode | USB VID:PID | Notes |
|---|---|---|
| **USB-C (Standard)** | `0C45:8009` | Lighting, per-key RGB, keymaps (Base + FN), macros, system settings, live stream, clock & TFT screen (`MI_02`) |
| **USB-C (FW 769 / 770)** | `0C45:8039` | Lighting, per-key RGB, keymaps (Base + FN), macros, system settings, live stream, clock & TFT screen (`MI_03`) |
| **2.4 GHz Dongle** | `0C45:FEFE` | Lighting, per-key RGB, keymaps, macros, system settings, clock & Music Rhythm equalizer |

> **Tip:** Close the official AJAZZ Windows app before connecting — it polls the keyboard continuously and interrupts WebHID writes.

## Features

- **Lighting**: All 19 verified built-in effects + Per-Key RGB mode (`0x80`), brightness (0–5), speed (0–5), direction, solid/colorful color picker.
- **Keymap**: Interactive 97-key Base & FN layers with Keys, Modifiers, Media, Mouse, Windows Shortcuts, Macros, and Disable. The `FN` key stays protected.
- **Per-Key RGB**: Click/drag painting, erase, eyedropper, quick groups (WASD, Arrows, F1–F12, Numpad), and Paint by Typing.
- **Live Effects**: RAM real-time lighting stream (`04 20`) over USB-C (~18 fps, no flash wear) and Music Rhythm equalizer over 2.4 GHz.
- **Macros**: Up to 100 macros with key/mouse recording and live stock memory meter (`2700` bytes).
- **TFT Screen**: Preview and upload `240×135` RGB565 images over USB-C and sync the keyboard clock.
- **Performance & Safety**: Wireless sleep, key response level (1–5), FN Momentary/Toggle, Key Tester, local backups, JSON export, strict command allowlist, writes locked on connect, and ISP/bootloader + factory reset commands permanently blocked.

## Run Locally

```sh
npm install
npm run dev
```

Run tests and production build:

```sh
npm test
npm run build
```

## Deploy to Cloudflare Workers

This repository includes [`wrangler.jsonc`](wrangler.jsonc) configured for static assets deployment to **`ak980v2web.mrrifat.workers.dev`**:

```sh
export CLOUDFLARE_API_TOKEN="<your-token>"
npm run deploy
```

## Credits & License

- UI architecture and safety philosophy inspired by [WebMK75](https://github.com/mehashonhold/webmk75) (GPL-3.0).
- AJAZZ AK980 V2 / PRO protocol reference from [AK980-Manager](https://github.com/j0p3s/AK980-Manager) (GPL-3.0).
- Licensed under [GPL-3.0](LICENSE). Not affiliated with AJAZZ. Use at your own risk.
