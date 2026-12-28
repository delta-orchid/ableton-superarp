# SuperArp

A dual-zone, scale-aware Max for Live MIDI arpeggiator built for **Ableton Live 12** and **Push 3 Standalone**.

## Features
- **Live 12 / Push Scale Sync**: Follows `live_set` scale settings (`root_note`, `scale_intervals`, `scale_name`) when Scale Mode is enabled; automatically treats input as Chromatic when Scale Mode is off.
- **Octave Split**: Splits incoming MIDI notes using Ableton's octave convention (`C3` = MIDI 60, range `-2` to `8`, default `3`):
  - **Low Arp**: notes `< arp split`
  - **High Arp**: notes `>= arp split`
- **Two Independent Arp Engines**: Play a bass pattern in the Low zone and a chord/lead pattern in the High zone simultaneously at different rates, types, lengths, and octaves.
- **Per-Key Diatonic Stacks (`arp length`)**:
  - Scale Mode On: `Root` (`[0]`), `5th` (`[0, 4]`), `Chord` (`[0, 2, 4]`), `7th` (`[0, 2, 4, 6]`)
  - Scale Mode Off (Chromatic): `Root` (`[0]`), `5th` (`[0, 7]`), `Chord` (`[0, 4, 7]`), `7th` (`[0, 4, 7, 11]`)
- **10 Arp Types**: `Up`, `Down`, `Up-Down`, `Down-Up`, `Converge`, `Diverge`, `Random`, `Order`, `Pinky Up`, `Thumb Up`
- **Transport-Synced Rates**: `1`, `1/4`, `1/8`, `1/16`
- **Pure ES5 / Push 3 Standalone Ready**: Zero Node for Max or third-party externals.

## Push 3 Encoder Layout

### Page 1 — `Arp`
| Encoder | Parameter | Values | Default |
|---|---|---|---|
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
|---|---|---|---|
| 1 | Arp Split | `-2` to `8` (Ableton octave; `3` = C3) | `3` |
| 2 | Low Gate | `10%` – `200%` | `80%` |
| 3 | High Gate | `10%` – `200%` | `80%` |
| 4 | Hold | `Off`, `On` | `Off` |
| 5 | Velocity | `Input`, `Fixed`, `Accent` | `Input` |

## Build & Test

```bash
# Run core engine unit tests (Node built-in test runner, zero deps)
node --test tests/test_core.js

# Build dist/SuperArp.amxd and dist/superarp_engine.js + validate
python3 scripts/build_amxd.py
```

## Installing in Ableton Live 12 & Push 3 Standalone

1. Copy **both** `dist/SuperArp.amxd` and `dist/superarp_engine.js` into a folder in your Ableton User Library:
   `~/Music/Ableton/User Library/Presets/MIDI Effects/Max MIDI Effect/SuperArp/`
2. Drag `SuperArp.amxd` onto a MIDI track before any instrument in Ableton Live 12.
3. For **Push 3 Standalone**: click the **Edit** icon on the device title bar to open Max, choose **File → Freeze**, and save. This embeds `superarp_engine.js` inside `SuperArp.amxd` so you can transfer it directly to Push 3 Standalone as a single file.
