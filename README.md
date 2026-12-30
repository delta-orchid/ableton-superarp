<div align="center">

# 🎹 SuperArp

**A dual-zone, scale-aware Max for Live MIDI arpeggiator built for Ableton Live 12 and Push 3 Standalone.**

![Ableton Live 12](https://img.shields.io/badge/Ableton_Live-12-black.svg?style=flat-square)
![Push 3 Standalone](https://img.shields.io/badge/Push_3-Standalone-orange.svg?style=flat-square)
![Max for Live MIDI Effect](https://img.shields.io/badge/Max_for_Live-MIDI_Effect-blue.svg?style=flat-square)
![Engine ES5 JS](https://img.shields.io/badge/Engine-ES5_JS-yellow.svg?style=flat-square)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

## Why SuperArp?

Ableton's built-in Arpeggiator treats the whole keyboard as one zone—so holding a slow bass octave and playing fast top-line chords requires duplicating tracks or splitting MIDI racks by hand. **SuperArp** splits incoming notes by octave into **two independent, scale-aware arpeggiator engines** in a single Max for Live device, automatically locked to Live 12 / Push's active scale and mapped cleanly across two Push 3 encoder pages.

## At a Glance

| Capability | Details |
| --- | --- |
| **Target Platform** | Ableton Live 12 & Push 3 Standalone (pure ES5 JS — zero Node for Max or third-party externals) |
| **Scale Sync** | Follows `live_set` (`scale_mode`, `root_note`, `scale_intervals`, `scale_name`); Chromatic when Scale Mode is off |
| **Split Zones** | Low (`< arp split`) and High (`>= arp split`) in Ableton octave convention (`C3` = MIDI 60, range `-2`–`8`, default `3`) |
| **Arp Rates** | `1`, `1/4`, `1/8`, `1/16` (synced to Live transport via `metro 16n @active 1 @quantize 16n`) |
| **Arp Types (10)** | `Up`, `Down`, `Up-Down`, `Down-Up`, `Converge`, `Diverge`, `Random`, `Order`, `Pinky Up`, `Thumb Up` |
| **Chord Stacks** | `Root`, `5th`, `Chord`, `7th` (diatonic in Scale Mode; semitone intervals in Chromatic) |
| **Octaves** | `1`, `2`, `3`, `4` per zone |
| **Push Banking** | Native `patcher.parameters.parameterbanks` — Page 1 (`Arp`), Page 2 (`Split & Feel`) |

```text
MIDI In (notein) ──► [ SuperArp JS Engine (ES5) ] ──► MIDI Out (noteout)
                         ▲        ▲        ▲
Live 12 LOM Observers ───┘        │        └─── Transport Clock (16n)
(scale_mode, root_note,           │
 scale_intervals, scale_name,     └─── Push 3 Banks: Page 1 (Arp) / Page 2 (Split & Feel)
 is_playing, tempo)
```

## Key Features

- **Live 12 / Push Scale Sync:** Automatically snaps incoming notes and builds stacks using Live's active scale (`root_note`, `scale_intervals`, `scale_name`) when Scale Mode is enabled; falls back cleanly to Chromatic when Scale Mode is off.
- **Per-Key Diatonic Stacks (`arp length`):**
  - **Scale Mode On:** `Root` (`[0]`), `5th` (`[0, 4]`), `Chord` (`[0, 2, 4]`), `7th` (`[0, 2, 4, 6]`)
  - **Scale Mode Off (Chromatic):** `Root` (`[0]`), `5th` (`[0, 7]`), `Chord` (`[0, 4, 7]`), `7th` (`[0, 4, 7, 11]`)
- **Dual Independent Engines:** Run a `1/8` bass pattern in the Low zone and a `1/16` lead/chord pattern in the High zone simultaneously, each with its own rate, type, length, octave span, and gate length.
- **Hold Latching & Stuck-Note Protection:** `Hold` latches each zone independently (a new key press after releasing all physical keys starts a fresh latched pool). Gate note-offs are scheduled via Max `Task` objects and flushed cleanly on transport stop, `arp_split` changes, or panic.
- **Velocity Modes:** `Input` (passthrough), `Fixed` (`100`), or `Accent` (`115` on every 4th step, `85` otherwise).
- **Automated Validation:** Pure ES5 core engine covered by 24 zero-dependency Node.js unit tests, plus build-time checks for binary `.amxd` headers, patchcords, `parameterbanks`, and `Hold` toggle labels.

## Push 3 Encoder Layout

### Page 1 — `Arp`

| Encoder | Parameter | Values | Default |
| --- | --- | --- | --- |
| 1 | Low Rate | `1`, `1/4`, `1/8`, `1/16` | `1/8` |
| 2 | Low Type | `Up`, `Down`, `Up-Down`, `Down-Up`, `Converge`, `Diverge`, `Random`, `Order`, `Pinky Up`, `Thumb Up` | `Up` |
| 3 | Low Len | `Root`, `5th`, `Chord`, `7th` | `Chord` |
| 4 | Low Oct | `1`, `2`, `3`, `4` | `1` |
| 5 | High Rate | `1`, `1/4`, `1/8`, `1/16` | `1/16` |
| 6 | High Type | `Up`, `Down`, `Up-Down`, `Down-Up`, `Converge`, `Diverge`, `Random`, `Order`, `Pinky Up`, `Thumb Up` | `Up-Down` |
| 7 | High Len | `Root`, `5th`, `Chord`, `7th` | `Chord` |
| 8 | High Oct | `1`, `2`, `3`, `4` | `2` |

### Page 2 — `Split & Feel`

| Encoder | Parameter | Values | Default |
| --- | --- | --- | --- |
| 1 | Arp Split | `-2` to `8` (Ableton octave; `3` = C3) | `3` |
| 2 | Low Gate | `10%` – `200%` | `80%` |
| 3 | High Gate | `10%` – `200%` | `80%` |
| 4 | Hold | `Off`, `On` | `Off` |
| 5 | Velocity | `Input`, `Fixed`, `Accent` | `Input` |

## Installation

### Ableton Live 12 (Pre-built Device)

Copy both `dist/SuperArp.amxd` and `dist/superarp_engine.js` into your Ableton User Library:

```bash
DEST="$HOME/Music/Ableton/User Library/Presets/MIDI Effects/Max MIDI Effect/SuperArp"
mkdir -p "$DEST" && cp dist/SuperArp.amxd dist/superarp_engine.js "$DEST/"
```

### Push 3 Standalone

1. Drag `SuperArp.amxd` onto a MIDI track in Ableton Live 12.
2. Click the **Edit** icon on the device title bar to open Max.
3. Choose **File → Freeze** and save—this embeds `superarp_engine.js` inside `SuperArp.amxd` so it transfers to Push 3 Standalone as a single self-contained file.

### From Source

Requires **Python 3** (build script) and **Node.js** (unit tests & ES5 syntax check):

```bash
git clone https://github.com/delta-orchid/ableton-superarp.git
cd ableton-superarp

# Run core engine unit tests (24 tests, zero external dependencies)
node --test tests/test_core.js

# Build dist/SuperArp.amxd and dist/superarp_engine.js + run structural checks
python3 scripts/build_amxd.py
```

## Quick Start

1. Load **SuperArp** from **User Library → Presets → MIDI Effects → Max MIDI Effect → SuperArp** before any instrument.
2. Enable **Scale Mode** on Push or in Live 12 (e.g. D Minor) and press Start on the transport.
3. Hold a note below **C3** and a note at or above **C3**—use Push **Page 1 (`Arp`)** to shape both zones independently and **Page 2 (`Split & Feel`)** to move `Arp Split`, adjust gate lengths, or latch notes with `Hold`.

## Project Structure

- `src/superarp_core.js` — Pure ES5 dual-zone arpeggiator engine (runs in both Max and Node.js)
- `src/superarp_max.js` — Max for Live `js` wrapper (`Task` note-off scheduling, Live API handlers)
- `scripts/build_amxd.py` — Bundles JS, builds `.amxd` with native `parameterbanks`, validates schema
- `tests/test_core.js` — Node built-in test suite (24 tests)
- `dist/SuperArp.amxd` & `dist/superarp_engine.js` — Ready-to-use build artifacts

## License

MIT — see [LICENSE](LICENSE).
