#!/usr/bin/env python3
"""
Build script for SuperArp Max for Live MIDI Effect (.amxd).

Produces:
  - dist/superarp_engine.js  (bundled ES5 script for Max's `js` object)
  - dist/SuperArp.amxd       (valid Ableton Max MIDI Effect binary container)

Also validates the generated patcher JSON, bank mappings, patchcords, and ES5 JS.
"""

from __future__ import annotations

import json
import re
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
DIST = ROOT / "dist"

RATES = ["1", "1/4", "1/8", "1/16"]
ARP_TYPES = [
    "Up",
    "Down",
    "Up-Down",
    "Down-Up",
    "Converge",
    "Diverge",
    "Random",
    "Order",
    "Pinky Up",
    "Thumb Up",
]
LENGTH_MODES = ["Root", "5th", "Chord", "7th"]
OCTAVE_MODES = ["1", "2", "3", "4"]
VELOCITY_MODES = ["Input", "Fixed", "Accent"]


class PatchBuilder:
    def __init__(self) -> None:
        self.boxes: list[dict] = []
        self.lines: list[dict] = []
        self._id_counter = 0

    def next_id(self, prefix: str = "obj") -> str:
        self._id_counter += 1
        return f"{prefix}-{self._id_counter}"

    def add_box(
        self,
        maxclass: str,
        rect: list[int],
        obj_id: str | None = None,
        text: str | None = None,
        numinlets: int = 1,
        numoutlets: int = 1,
        outlettype: list[str] | None = None,
        extra: dict | None = None,
    ) -> str:
        bid = obj_id or self.next_id()
        box: dict = {
            "id": bid,
            "maxclass": maxclass,
            "numinlets": numinlets,
            "numoutlets": numoutlets,
            "patching_rect": rect,
        }
        if outlettype is not None:
            box["outlettype"] = outlettype
        if text is not None:
            box["text"] = text
        if extra:
            box.update(extra)
        self.boxes.append({"box": box})
        return bid

    def connect(self, src_id: str, src_outlet: int, dst_id: str, dst_inlet: int) -> None:
        self.lines.append(
            {
                "patchline": {
                    "source": [src_id, src_outlet],
                    "destination": [dst_id, dst_inlet],
                }
            }
        )

    def add_comment(
        self,
        text: str,
        patch_rect: list[int],
        pres_rect: list[int],
        fontsize: float = 10.0,
        fontface: int = 0,
        textcolor: list[float] | None = None,
        obj_id: str | None = None,
    ) -> str:
        extra: dict = {
            "presentation": 1,
            "presentation_rect": pres_rect,
            "fontsize": fontsize,
            "fontface": fontface,
        }
        if textcolor is not None:
            extra["textcolor"] = textcolor
        return self.add_box(
            "live.comment",
            patch_rect,
            obj_id=obj_id,
            text=text,
            numinlets=1,
            numoutlets=0,
            outlettype=[],
            extra=extra,
        )

    def add_menu(
        self,
        varname: str,
        longname: str,
        shortname: str,
        enum_items: list[str],
        initial: int,
        patch_rect: list[int],
        pres_rect: list[int],
    ) -> str:
        return self.add_box(
            "live.menu",
            patch_rect,
            obj_id=varname,
            numinlets=1,
            numoutlets=3,
            outlettype=["", "", "float"],
            extra={
                "varname": varname,
                "parameter_enable": 1,
                "presentation": 1,
                "presentation_rect": pres_rect,
                "saved_attribute_attributes": {
                    "valueof": {
                        "parameter_longname": longname,
                        "parameter_shortname": shortname,
                        "parameter_type": 2,  # Enum
                        "parameter_enum": enum_items,
                        "parameter_initial_enable": 1,
                        "parameter_initial": [initial],
                    }
                },
            },
        )

    def add_dial(
        self,
        varname: str,
        longname: str,
        shortname: str,
        min_val: float,
        max_val: float,
        initial: float,
        unitstyle: int,
        param_type: int,
        patch_rect: list[int],
        pres_rect: list[int],
    ) -> str:
        return self.add_box(
            "live.dial",
            patch_rect,
            obj_id=varname,
            numinlets=1,
            numoutlets=2,
            outlettype=["", "float"],
            extra={
                "varname": varname,
                "parameter_enable": 1,
                "presentation": 1,
                "presentation_rect": pres_rect,
                "saved_attribute_attributes": {
                    "valueof": {
                        "parameter_longname": longname,
                        "parameter_shortname": shortname,
                        "parameter_type": param_type,  # 0=float, 1=int
                        "parameter_mmin": min_val,
                        "parameter_mmax": max_val,
                        "parameter_initial_enable": 1,
                        "parameter_initial": [initial],
                        "parameter_unitstyle": unitstyle,
                    }
                },
            },
        )

    def add_toggle(
        self,
        varname: str,
        longname: str,
        shortname: str,
        initial: int,
        patch_rect: list[int],
        pres_rect: list[int],
    ) -> str:
        return self.add_box(
            "live.text",
            patch_rect,
            obj_id=varname,
            numinlets=1,
            numoutlets=2,
            outlettype=["", ""],
            extra={
                "varname": varname,
                "parameter_enable": 1,
                "presentation": 1,
                "presentation_rect": pres_rect,
                "text": "Hold",
                "texton": "Hold",
                "automation": "Off",
                "automationon": "On",
                "mode": 1,
                "saved_attribute_attributes": {
                    "valueof": {
                        "parameter_longname": longname,
                        "parameter_shortname": shortname,
                        "parameter_type": 2,
                        "parameter_enum": ["Off", "On"],
                        "parameter_mmax": 1,
                        "parameter_initial_enable": 1,
                        "parameter_initial": [initial],
                    }
                },
            },
        )


def build_patcher() -> dict:
    pb = PatchBuilder()

    # Title & live scale readout
    pb.add_comment(
        "SUPERARP",
        [20, 20, 120, 20],
        [12, 8, 120, 20],
        fontsize=12.0,
        fontface=1,
        textcolor=[0.96, 0.72, 0.25, 1.0],
    )
    scale_readout_id = pb.add_comment(
        "Scale: Chromatic (Off)",
        [160, 20, 220, 20],
        [140, 10, 260, 18],
        fontsize=10.0,
        fontface=0,
        textcolor=[0.78, 0.85, 0.92, 1.0],
        obj_id="scale_readout",
    )

    # Section labels
    pb.add_comment(
        "LOW ARP (< Split)",
        [20, 50, 160, 18],
        [12, 34, 180, 16],
        fontsize=9.5,
        fontface=1,
        textcolor=[0.45, 0.80, 0.95, 1.0],
    )
    pb.add_comment(
        "HIGH ARP (>= Split)",
        [20, 130, 160, 18],
        [12, 92, 180, 16],
        fontsize=9.5,
        fontface=1,
        textcolor=[0.98, 0.58, 0.42, 1.0],
    )
    pb.add_comment(
        "SPLIT & FEEL (Page 2)",
        [430, 50, 150, 18],
        [362, 34, 185, 16],
        fontsize=9.5,
        fontface=1,
        textcolor=[0.72, 0.88, 0.55, 1.0],
    )

    # --- Core JS Engine ---
    js_id = pb.add_box(
        "newobj",
        [320, 340, 180, 22],
        obj_id="js_engine",
        text="js superarp_engine.js",
        numinlets=1,
        numoutlets=2,
        outlettype=["", ""],
    )

    # --- Page 1: Low Arp controls ---
    low_rate = pb.add_menu("low_rate", "Low Rate", "Low Rate", RATES, 2, [20, 75, 75, 18], [12, 54, 72, 18])
    low_type = pb.add_menu("low_type", "Low Type", "Low Type", ARP_TYPES, 0, [105, 75, 95, 18], [92, 54, 96, 18])
    low_len = pb.add_menu("low_len", "Low Length", "Low Len", LENGTH_MODES, 2, [210, 75, 75, 18], [196, 54, 72, 18])
    low_oct = pb.add_dial("low_oct", "Low Octaves", "Low Oct", 1, 4, 1, 0, 1, [295, 65, 50, 48], [278, 46, 50, 44])

    # --- Page 1: High Arp controls ---
    high_rate = pb.add_menu("high_rate", "High Rate", "High Rate", RATES, 3, [20, 155, 75, 18], [12, 112, 72, 18])
    high_type = pb.add_menu("high_type", "High Type", "High Type", ARP_TYPES, 2, [105, 155, 95, 18], [92, 112, 96, 18])
    high_len = pb.add_menu("high_len", "High Length", "High Len", LENGTH_MODES, 2, [210, 155, 75, 18], [196, 112, 72, 18])
    high_oct = pb.add_dial("high_oct", "High Octaves", "High Oct", 1, 4, 2, 0, 1, [295, 145, 50, 48], [278, 104, 50, 44])

    # --- Page 2: Split & Feel controls ---
    arp_split = pb.add_dial("arp_split", "Arp Split", "Arp Split", -2, 8, 3, 0, 1, [430, 75, 55, 48], [362, 54, 56, 48])
    low_gate = pb.add_dial("low_gate", "Low Gate", "Low Gate", 10, 200, 80, 5, 0, [495, 75, 55, 48], [426, 54, 56, 48])
    high_gate = pb.add_dial("high_gate", "High Gate", "High Gate", 10, 200, 80, 5, 0, [560, 75, 55, 48], [490, 54, 56, 48])
    hold = pb.add_toggle("hold", "Hold", "Hold", 0, [430, 145, 55, 22], [362, 116, 68, 22])
    velocity_mode = pb.add_menu(
        "velocity_mode",
        "Velocity Mode",
        "Velocity",
        VELOCITY_MODES,
        0,
        [500, 145, 90, 18],
        [442, 118, 96, 18],
    )

    # Wire parameter controls -> prepend -> js_engine
    param_bindings = [
        (low_rate, "low_rate"),
        (low_type, "low_type"),
        (low_len, "low_len"),
        (low_oct, "low_oct"),
        (high_rate, "high_rate"),
        (high_type, "high_type"),
        (high_len, "high_len"),
        (high_oct, "high_oct"),
        (arp_split, "arp_split"),
        (low_gate, "low_gate"),
        (high_gate, "high_gate"),
        (hold, "hold"),
        (velocity_mode, "velocity_mode"),
    ]
    for idx, (ctrl_id, msg_name) in enumerate(param_bindings):
        prep_id = pb.add_box(
            "newobj",
            [20 + (idx % 5) * 120, 225 + (idx // 5) * 28, 110, 22],
            text=f"prepend {msg_name}",
            numinlets=1,
            numoutlets=1,
            outlettype=[""],
        )
        pb.connect(ctrl_id, 0, prep_id, 0)
        pb.connect(prep_id, 0, js_id, 0)

    # Scale readout connection
    pb.connect(js_id, 1, scale_readout_id, 0)

    # --- MIDI I/O ---
    notein_id = pb.add_box(
        "newobj", [20, 310, 60, 22], text="notein", numinlets=1, numoutlets=3, outlettype=["int", "int", "int"]
    )
    pack_id = pb.add_box(
        "newobj", [20, 340, 65, 22], text="pack 0 0", numinlets=2, numoutlets=1, outlettype=[""]
    )
    prep_note = pb.add_box(
        "newobj", [100, 340, 85, 22], text="prepend note", numinlets=1, numoutlets=1, outlettype=[""]
    )
    unpack_id = pb.add_box(
        "newobj", [530, 340, 75, 22], text="unpack 0 0", numinlets=1, numoutlets=2, outlettype=["int", "int"]
    )
    noteout_id = pb.add_box(
        "newobj", [530, 375, 65, 22], text="noteout", numinlets=3, numoutlets=0, outlettype=[]
    )

    pb.connect(notein_id, 0, pack_id, 0)
    pb.connect(notein_id, 1, pack_id, 1)
    pb.connect(pack_id, 0, prep_note, 0)
    pb.connect(prep_note, 0, js_id, 0)
    pb.connect(js_id, 0, unpack_id, 0)
    pb.connect(unpack_id, 0, noteout_id, 0)
    pb.connect(unpack_id, 1, noteout_id, 1)

    # --- Transport-Synced 16n Clock ---
    metro_id = pb.add_box(
        "newobj",
        [20, 410, 175, 22],
        text="metro 16n @active 1 @quantize 16n",
        numinlets=2,
        numoutlets=1,
        outlettype=["bang"],
    )
    msg_tick = pb.add_box(
        "message", [210, 410, 40, 22], text="tick", numinlets=2, numoutlets=1, outlettype=[""]
    )
    pb.connect(metro_id, 0, msg_tick, 0)
    pb.connect(msg_tick, 0, js_id, 0)

    # --- Live 12 LOM Scale & Transport Observers ---
    thisdev_id = pb.add_box(
        "newobj",
        [20, 470, 95, 22],
        text="live.thisdevice",
        numinlets=1,
        numoutlets=3,
        outlettype=["bang", "int", "int"],
    )
    msg_path = pb.add_box(
        "message",
        [130, 470, 90, 22],
        text="path live_set",
        numinlets=2,
        numoutlets=1,
        outlettype=[""],
    )
    live_path_id = pb.add_box(
        "newobj",
        [235, 470, 65, 22],
        text="live.path",
        numinlets=1,
        numoutlets=3,
        outlettype=["", "", ""],
    )
    pb.connect(thisdev_id, 0, msg_path, 0)
    pb.connect(msg_path, 0, live_path_id, 0)

    observed_props = [
        ("scale_mode", "scale_mode"),
        ("root_note", "root_note"),
        ("scale_intervals", "scale_intervals"),
        ("scale_name", "scale_name"),
        ("is_playing", "transport"),
        ("tempo", "tempo"),
    ]
    for i, (lom_prop, js_msg) in enumerate(observed_props):
        y = 515 + i * 32
        prop_msg = pb.add_box(
            "message",
            [130, y, 120, 22],
            text=f"property {lom_prop}",
            numinlets=2,
            numoutlets=1,
            outlettype=[""],
        )
        obs_id = pb.add_box(
            "newobj",
            [270, y, 90, 22],
            text="live.observer",
            numinlets=2,
            numoutlets=2,
            outlettype=["", ""],
        )
        prep_obs = pb.add_box(
            "newobj",
            [380, y, 130, 22],
            text=f"prepend {js_msg}",
            numinlets=1,
            numoutlets=1,
            outlettype=[""],
        )
        pb.connect(thisdev_id, 0, prop_msg, 0)
        pb.connect(prop_msg, 0, obs_id, 0)
        pb.connect(live_path_id, 1, obs_id, 1)
        pb.connect(obs_id, 0, prep_obs, 0)
        pb.connect(prep_obs, 0, js_id, 0)

    # --- Native Live 12 parameter registry & Push 3 banking ---
    patcher_parameters = {
        "low_rate": ["Low Rate", "Low Rate", 0],
        "low_type": ["Low Type", "Low Type", 0],
        "low_len": ["Low Length", "Low Len", 0],
        "low_oct": ["Low Octaves", "Low Oct", 0],
        "high_rate": ["High Rate", "High Rate", 0],
        "high_type": ["High Type", "High Type", 0],
        "high_len": ["High Length", "High Len", 0],
        "high_oct": ["High Octaves", "High Oct", 0],
        "arp_split": ["Arp Split", "Arp Split", 0],
        "low_gate": ["Low Gate", "Low Gate", 0],
        "high_gate": ["High Gate", "High Gate", 0],
        "hold": ["Hold", "Hold", 0],
        "velocity_mode": ["Velocity Mode", "Velocity", 0],
        "parameterbanks": {
            "0": {
                "index": 0,
                "name": "Arp",
                "parameters": [
                    "Low Rate",
                    "Low Type",
                    "Low Length",
                    "Low Octaves",
                    "High Rate",
                    "High Type",
                    "High Length",
                    "High Octaves",
                ],
            },
            "1": {
                "index": 1,
                "name": "Split & Feel",
                "parameters": [
                    "Arp Split",
                    "Low Gate",
                    "High Gate",
                    "Hold",
                    "Velocity Mode",
                    "-",
                    "-",
                    "-",
                ],
            },
        },
        "inherited_shortname": 1,
    }

    return {
        "patcher": {
            "fileversion": 1,
            "appversion": {
                "major": 8,
                "minor": 6,
                "revision": 0,
                "architecture": "x64",
                "modernui": 1,
            },
            "classnamespace": "box",
            "rect": [100.0, 100.0, 740.0, 740.0],
            "bglocked": 0,
            "openinpresentation": 1,
            "default_fontsize": 10.0,
            "default_fontface": 0,
            "default_fontname": "Ableton Sans Medium",
            "gridonopen": 1,
            "gridsize": [15.0, 15.0],
            "gridsnaponopen": 1,
            "objectsnaponopen": 1,
            "statusbarvisible": 2,
            "toolbarvisible": 1,
            "devicewidth": 560.0,
            "description": "Dual-zone scale-aware arpeggiator for Ableton Live 12 and Push 3 Standalone",
            "digest": "SuperArp: Dual-zone Push 3 scale arpeggiator",
            "tags": "midi arpeggiator push scale",
            "style": "",
            "subpatcher_template": "",
            "boxes": pb.boxes,
            "lines": pb.lines,
            "parameters": patcher_parameters,
            "dependency_cache": [
                {
                    "name": "superarp_engine.js",
                    "bootpath": ".",
                    "type": "TEXT",
                    "implicit": 1,
                }
            ],
            "latency": 0,
            "project": {
                "version": 1,
                "creationdate": 3818000000,
                "modificationdate": 3818000000,
                "viewrect": [0.0, 0.0, 300.0, 500.0],
                "autoorganize": 1,
                "hideprojectwindow": 1,
                "showdependencies": 1,
                "autolocalize": 0,
                "contents": {"patchers": {}},
                "layout": {},
                "searchpath": {},
                "detailsvisible": 0,
                "amxdtype": 1835887981,  # 'mmmm' MIDI effect
                "readonly": 0,
                "devpathtype": 0,
                "devpath": ".",
                "sortmode": 0,
                "viewmode": 0,
            },
        }
    }


def bundle_js() -> str:
    core = (SRC / "superarp_core.js").read_text(encoding="utf-8")
    wrapper = (SRC / "superarp_max.js").read_text(encoding="utf-8")
    return (
        "// Auto-generated by scripts/build_amxd.py — do not edit directly.\n\n"
        + core
        + "\n\n"
        + wrapper
    )


def pack_amxd(patcher_json: bytes) -> bytes:
    # Standard Ableton Live .amxd binary header for MIDI Effect ('mmmm')
    header = (
        b"ampf"
        + struct.pack("<I", 4)
        + b"mmmm"
        + b"meta"
        + struct.pack("<I", 4)
        + struct.pack("<I", 0)
        + b"ptch"
        + struct.pack("<I", len(patcher_json))
    )
    return header + patcher_json


def validate_js_es5(js_path: Path) -> None:
    text = js_path.read_text(encoding="utf-8")
    # Strip single-line and block comments before checking for ES6+ constructs
    stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    stripped = re.sub(r"//.*", "", stripped)

    checks = [
        (r"\bconst\b", "ES6 `const` declaration"),
        (r"\blet\b", "ES6 `let` declaration"),
        (r"=>", "ES6 arrow function"),
        (r"`", "ES6 template literal"),
    ]
    for pattern, desc in checks:
        if re.search(pattern, stripped):
            raise ValueError(f"ES5 validation failed in {js_path}: found {desc}")

    subprocess.run(["node", "--check", str(js_path)], check=True)


def validate_amxd(amxd_path: Path) -> None:
    raw = amxd_path.read_bytes()
    assert raw[0:4] == b"ampf", "Missing ampf magic"
    assert struct.unpack("<I", raw[4:8])[0] == 4, "Invalid ampf length"
    assert raw[8:12] == b"mmmm", "Device type must be mmmm (MIDI Effect)"
    assert raw[12:16] == b"meta", "Missing meta chunk"
    assert struct.unpack("<I", raw[16:20])[0] == 4, "Invalid meta length"
    assert raw[24:28] == b"ptch", "Missing ptch chunk"
    ptch_len = struct.unpack("<I", raw[28:32])[0]
    ptch_bytes = raw[32:]
    assert len(ptch_bytes) == ptch_len, "ptch length mismatch"

    data = json.loads(ptch_bytes.decode("utf-8"))
    patcher = data["patcher"]

    # Check all box IDs, parameter longnames, and Hold toggle attributes
    box_ids = set()
    param_longnames = set()
    param_ids = set()
    hold_box = None

    for entry in patcher["boxes"]:
        box = entry["box"]
        bid = box["id"]
        assert bid not in box_ids, f"Duplicate box ID: {bid}"
        box_ids.add(bid)
        if box.get("parameter_enable") == 1:
            param_ids.add(bid)
            valueof = box.get("saved_attribute_attributes", {}).get("valueof", {})
            longname = valueof.get("parameter_longname")
            if longname:
                param_longnames.add(longname)
        if box.get("varname") == "hold":
            hold_box = box

    # Validate Hold toggle labels (matching Ableton's Filler.amxd schema)
    assert hold_box is not None, "Missing hold parameter box"
    assert hold_box["maxclass"] == "live.text", "Hold must remain a live.text toggle"
    assert hold_box.get("automation") == "Off", "Hold automation must be 'Off'"
    assert hold_box.get("automationon") == "On", "Hold automationon must be 'On'"
    hold_enum = hold_box["saved_attribute_attributes"]["valueof"].get("parameter_enum")
    assert hold_enum == ["Off", "On"], f"Hold parameter_enum must be ['Off', 'On'], got {hold_enum}"

    # Validate patchcords
    for entry in patcher["lines"]:
        pl = entry["patchline"]
        src_id = pl["source"][0]
        dst_id = pl["destination"][0]
        assert src_id in box_ids, f"Patchcord source missing: {src_id}"
        assert dst_id in box_ids, f"Patchcord destination missing: {dst_id}"

    # Validate native Live 12 patcher.parameters.parameterbanks
    params_obj = patcher.get("parameters")
    assert isinstance(params_obj, dict), "Missing top-level patcher.parameters"
    for pid in param_ids:
        assert pid in params_obj, f"Missing parameter entry in patcher.parameters for {pid}"
    banks = params_obj.get("parameterbanks")
    assert isinstance(banks, dict), "Missing patcher.parameters.parameterbanks"
    assert "0" in banks and "1" in banks, "Expected Page 1 (0) and Page 2 (1) banks"
    for bank_key, bank in banks.items():
        for pname in bank["parameters"]:
            if pname != "-":
                assert pname in param_longnames, f"Bank {bank_key} references unknown parameter_longname: {pname}"

    bank0 = banks["0"]["parameters"]
    bank1 = banks["1"]["parameters"]
    for moved in ("Arp Split", "Low Gate", "High Gate", "Hold"):
        assert moved not in bank0, f"{moved} must NOT be in Bank 1"
        assert moved in bank1, f"{moved} must be in Bank 2"


def main() -> int:
    DIST.mkdir(parents=True, exist_ok=True)

    js_path = DIST / "superarp_engine.js"
    js_path.write_text(bundle_js(), encoding="utf-8")
    validate_js_es5(js_path)

    patcher = build_patcher()
    patcher_bytes = (json.dumps(patcher, indent=2) + "\n").encode("utf-8")
    amxd_path = DIST / "SuperArp.amxd"
    amxd_path.write_bytes(pack_amxd(patcher_bytes))
    validate_amxd(amxd_path)

    print(f"Built {js_path} ({js_path.stat().st_size} bytes)")
    print(f"Built {amxd_path} ({amxd_path.stat().st_size} bytes)")
    print("All ES5, binary header, patchcord, and live.banks checks passed!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
