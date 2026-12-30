<div align="center">

<img src="public/favicon.svg" width="96" alt="AK980v2 Web logo" />

# AK980v2 Web

**Configure your AJAZZ AK980 V2 directly in the browser — zero installs, zero bloat, 100% private.**

<p>
  <a href="https://ak980v2web.mrrifat.workers.dev"><img src="https://img.shields.io/badge/Launch_App-ffb85a?style=for-the-badge&logo=googlechrome&logoColor=141c1e&labelColor=141c1e" alt="Launch AK980v2 Web" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-5be8ae?style=for-the-badge&labelColor=141c1e" alt="GPL-3.0 License" /></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Runtime_Deps-0-4cc9f0?style=for-the-badge&labelColor=141c1e" alt="Zero Runtime Dependencies" /></a>
  <a href="public/manifest.webmanifest"><img src="https://img.shields.io/badge/PWA-Offline_Ready-b57edc?style=for-the-badge&labelColor=141c1e" alt="Offline-Ready PWA" /></a>
</p>

<p>
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-supported-connections">Connections</a> •
  <a href="#-features">Features</a> •
  <a href="#-safety-first">Safety</a> •
  <a href="#-development--testing">Development</a>
</p>

</div>

---

**AK980v2 Web** is a lightweight, browser-only WebHID configurator for the **AJAZZ AK980 V2 / AK980 V2 PRO** (97-key layout with 1.14" TFT screen & rotary knob). Everything runs locally in desktop **Chrome**, **Edge**, or **Brave** — no installer, no account, no cloud sync, and zero telemetry.

> [!TIP]
> **Install it like a desktop app:** Open [AK980v2 Web](https://ak980v2web.mrrifat.workers.dev) in Chrome or Edge and click the **Install** icon in the address bar to use it offline anytime.

---

## ✨ Why AK980v2 Web?

- ⚡ **Instant & Lightweight** — Zero runtime dependencies, ~25 kB gzipped, opens straight in a browser tab.
- 🎨 **Live 97-Key Studio Preview** — Real-time RGB underglow, interactive 1.14" TFT display, rotary knob, and 4 keycap colorways.
- 🔒 **Local & Private** — Profiles, macros, and backups stay strictly inside your browser's `localStorage`.
- 🛡️ **Safety-Locked by Design** — Connects read-only, blocks firmware-update/bootloader and factory reset commands, and snapshots a backup before every apply.

---

## 🚀 Quick Start

1. **Close the official AJAZZ app** (including its system tray icon — it polls the keyboard continuously and interrupts WebHID writes).
2. Open **[ak980v2web.mrrifat.workers.dev](https://ak980v2web.mrrifat.workers.dev)** in desktop Chrome, Edge, or Brave.
3. Click **Connect** and select your AK980 V2. *(Starts in **read-only mode**.)*
4. Customize lighting, keymaps, per-key RGB, macros, or TFT screen cards in the live preview.
5. Click **Review Changes** to inspect the exact before/after diff.
6. Click **Unlock Writes** → **Apply Changes** to save to your keyboard.

---

## 🔌 Supported Connections

| Connection Mode | USB VID:PID | Command Channel | Screen Channel | Supported Features |
| :--- | :---: | :---: | :---: | :--- |
| **USB-C (Standard)** | `0C45:8009` | `MI_03` (`0xFF13`, 64 B feature) | `MI_02` (`0xFF68`, 4 KB output) | Lighting, Per-Key RGB, Base + FN Keymap, Macros, System, Live Stream (`04 20`), Clock & TFT Screen |
| **USB-C (FW 769 / 770)** | `0C45:8039` | `MI_02` (`0xFF68`, 64 B `AA`/`55`) | `MI_03` (`0xFF67`, 4104 B output) | Lighting (+ read-back), Per-Key RGB, Base + FN Keymap (+ read-back), Macros, System, Live Stream (`0x32`), Clock & TFT Screen |
| **2.4 GHz Dongle** | `0C45:FEFE` | `MI_03` (`0xFF60`, 32 B `sum8`) | — | Lighting, Per-Key RGB, Base + FN Keymap, Macros, System, Clock & 19-Bar Music Rhythm (`0B 1C 00`) |

> [!NOTE]
> Bluetooth mode does not expose a configuration HID channel in the official AJAZZ firmware.

---

## 🎛️ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>💡 Lighting</h3>
      All <strong>19 verified built-in effects</strong> plus Per-Key RGB (<code>0x80</code>), brightness (0–5), speed (0–5), direction, solid color picker, quick swatches, and colorful rainbow mode.
    </td>
    <td width="50%" valign="top">
      <h3>⌨️ Keymap (Base & FN)</h3>
      Remap keys with <strong>Modifier combos</strong> (<code>Ctrl</code>/<code>Shift</code>/<code>Alt</code>/<code>Win</code>), Media, Mouse, Windows Shortcuts, <strong>Multi-Key sequences</strong> (<code>0x07</code>), Disable, and <strong>Macros with repeat modes</strong> (<em>Once, Repeat N, Toggle, Hold</em>). Toggle <strong>Default / Remapped</strong> legends right on the keycaps.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🖌️ Per-Key RGB</h3>
      Click or drag across the 97 keys to paint, erase, or eyedrop colors. Includes <strong>Paint by Typing</strong> and quick groups (<strong>WASD</strong>, <strong>Arrows</strong>, <strong>F1–F12</strong>, <strong>Numpad</strong>, <strong>Fill All</strong>, <strong>Clear</strong>).
    </td>
    <td width="50%" valign="top">
      <h3>🌊 Live & Music Rhythm</h3>
      Stream RAM-only effects (<em>Rainbow Wave, Audio Spectrum, Aurora, Fire, Ocean, Matrix Rain, Pulse</em>) over USB-C at ~18 fps with zero flash wear, or drive the <strong>2.4 GHz 19-bar equalizer</strong> from <strong>Microphone</strong>, <strong>Tab / System Audio</strong>, or <strong>Demo Wave</strong>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Macros</h3>
      Build up to <strong>100 macros</strong> with key recording, <strong>text-to-keystrokes</strong> generator, mouse clicks, inline delay editing, step reorder/duplicate/delete, live preview playback on the stage, and a live <strong>2700-byte</strong> memory meter.
    </td>
    <td width="50%" valign="top">
      <h3>🖥️ 1.14" TFT Screen Studio</h3>
      Decode static PNG/JPG or <strong>animated GIF/WebP</strong> (up to 140 frames with filmstrip preview & delay control), render 4 templates (<em>Clock, Cyber, Minimal, Banner</em>), sync the clock, and upload over USB-C with live ETA and <strong>Cancel</strong> support.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <h3>⚙️ Performance, Profiles & Extras</h3>
      Wireless sleep timer • Key response level (1–5) • <code>FN</code> Momentary / Toggle • Interactive <strong>Key Tester</strong> • FW 769/770 hardware read-back • Unlimited <strong>Profile Manager</strong> (duplicate, delete, JSON import/export) • <strong>Backup Vault</strong> with one-click restore • <strong>Review Changes</strong> diff modal • <strong>Undo / Redo</strong> (<code>Ctrl+Z</code> / <code>Ctrl+Y</code>) • 4 keycap colorways (<em>Studio, Obsidian, Cream, Glacier</em>) • Synthetic <strong>Mechanical Switch Sound</strong> preview (<em>Thock, Tactile, Clicky</em>).
    </td>
  </tr>
</table>

---

## 🛡️ Safety First

All hardware writes are gated by [`src/protocol/transport-policy.ts`](src/protocol/transport-policy.ts):

- Writes **always start locked** on connect and lock again automatically on disconnect.
- Every outgoing packet is validated against a strict per-transport **command allowlist**.
- Known Sonix **ISP / bootloader / firmware-update** sequences are permanently blocked.
- Factory reset (`0x0F` on FW 769/770) is permanently blocked.
- The `FN` key is protected so you can never lock yourself out of the FN layer.
- A local browser backup is captured automatically before every **Apply**.

---

## 📂 Project Structure

```text
├── index.html                   # App shell, strict CSP, Review Changes modal
├── public/
│   ├── favicon.svg              # 98% keyboard + TFT screen icon
│   ├── manifest.webmanifest     # PWA manifest
│   └── sw.js                    # Offline-first service worker
├── src/
│   ├── protocol/
│   │   ├── constants.ts         # 97-key geometry, 19 effects, RT_SLOTS, actions
│   │   ├── codecs.ts            # Pure byte codecs (lighting, keymap, macros, TFT RGB565)
│   │   └── transport-policy.ts  # Command allowlists & bootloader safety guard
│   ├── hardware/
│   │   ├── webhid.ts            # USB-C (8009), FW 769/770 (8039), 2.4G (FEFE) client
│   │   └── lighting-engine.ts   # 60fps effect + audio-reactive preview engine
│   ├── ui/
│   │   ├── audio.ts             # Web Audio FFT MusicAnalyzer (19 bars, 0–6)
│   │   ├── switch-audio.ts      # Synthetic mechanical switch sound generator
│   │   ├── screen-studio.ts     # Multi-frame GIF decoder & card templates
│   │   ├── profile-diff.ts      # Before/after diff engine for Review modal
│   │   ├── storage.ts           # Local profile & backup vault persistence
│   │   └── el.ts                # Safe DOM builder (no innerHTML, no eval)
│   ├── style.css                # 4 colorways, keyboard stage, modal & sliders
│   └── main.ts                  # UI controller & 60fps animation loop
└── test/
    ├── protocol.test.mjs        # Layout, codecs, framing & safety policy tests
    └── features.test.mjs        # Diff, repeat modes, audio & ETA tests
```

---

## 🛠️ Development & Testing

Requires **Node.js 22+**.

```sh
npm install
npm run dev      # Start local dev server at http://127.0.0.1:5173
npm test         # Run protocol, safety, diff & feature unit tests
npm run build    # Strict TypeScript check + Vite production build
```

---

## 🙏 Credits & License

- UI architecture and safety philosophy inspired by **[WebMK75](https://github.com/mehashonhold/webmk75)** (GPL-3.0).
- AJAZZ AK980 V2 / PRO HID protocol notes from **[AK980-Manager](https://github.com/j0p3s/AK980-Manager)** (GPL-3.0).
- Licensed under **[GPL-3.0](LICENSE)**. Not affiliated with or endorsed by AJAZZ. Use at your own risk.

<div align="center">
  <sub>Built with pure TypeScript, Vite, and WebHID — no runtime dependencies.</sub>
</div>
