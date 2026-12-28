/*
 * SuperArp Core Engine (Pure ES5)
 * Compatible with both Max for Live's SpiderMonkey `js` object and Node.js.
 */

var SuperArpCore = (function () {
    'use strict';

    var RATES = ['1', '1/4', '1/8', '1/16'];
    var RATE_TICKS = [16, 4, 2, 1];

    var ARP_TYPES = [
        'Up',
        'Down',
        'Up-Down',
        'Down-Up',
        'Converge',
        'Diverge',
        'Random',
        'Order',
        'Pinky Up',
        'Thumb Up'
    ];

    var LENGTH_MODES = ['Root', '5th', 'Chord', '7th'];
    var VELOCITY_MODES = ['Input', 'Fixed', 'Accent'];

    var CHROMATIC_STACKS = [
        [0],
        [0, 7],
        [0, 4, 7],
        [0, 4, 7, 11]
    ];

    var DIATONIC_STACKS = [
        [0],
        [0, 4],
        [0, 2, 4],
        [0, 2, 4, 6]
    ];

    function clamp(val, min, max) {
        if (val < min) return min;
        if (val > max) return max;
        return val;
    }

    function noteToOctave(pitch) {
        return Math.floor(pitch / 12) - 2;
    }

    function splitOctaveToMidi(octave) {
        return (octave + 2) * 12;
    }

    function classifyZone(pitch, splitOctave) {
        return noteToOctave(pitch) < splitOctave ? 'low' : 'high';
    }

    function normalizeIntervals(intervals) {
        var out = [];
        var seen = {};
        var i;
        var v;
        if (!intervals || !intervals.length) {
            return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
        }
        for (i = 0; i < intervals.length; i++) {
            v = ((Math.round(intervals[i]) % 12) + 12) % 12;
            if (!seen[v]) {
                seen[v] = true;
                out.push(v);
            }
        }
        if (!seen[0]) {
            out.push(0);
        }
        out.sort(function (a, b) { return a - b; });
        return out;
    }

    function buildScalePitches(rootNote, scaleIntervals) {
        var root = ((Math.round(rootNote) % 12) + 12) % 12;
        var intervals = normalizeIntervals(scaleIntervals);
        var pitchClassSet = {};
        var pitches = [];
        var i;
        var pc;

        for (i = 0; i < intervals.length; i++) {
            pc = (root + intervals[i]) % 12;
            pitchClassSet[pc] = true;
        }
        for (i = 0; i <= 127; i++) {
            if (pitchClassSet[i % 12]) {
                pitches.push(i);
            }
        }
        return pitches;
    }

    function findNearestScaleIndex(pitch, scalePitches) {
        var bestIdx = 0;
        var bestDist = 999;
        var i;
        var d;
        for (i = 0; i < scalePitches.length; i++) {
            d = Math.abs(scalePitches[i] - pitch);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            } else if (d > bestDist) {
                break;
            }
        }
        return bestIdx;
    }

    function snapToScale(pitch, rootNote, scaleIntervals) {
        var scalePitches = buildScalePitches(rootNote, scaleIntervals);
        var idx = findNearestScaleIndex(pitch, scalePitches);
        return scalePitches[idx];
    }

    function buildDiatonicStack(pitch, lengthMode, rootNote, scaleIntervals, scaleMode) {
        var lenIdx = clamp(Math.round(lengthMode), 0, 3);
        var result = [];
        var i;
        var candidate;

        if (!scaleMode) {
            var semis = CHROMATIC_STACKS[lenIdx];
            for (i = 0; i < semis.length; i++) {
                candidate = pitch + semis[i];
                if (candidate >= 0 && candidate <= 127) {
                    result.push(candidate);
                }
            }
            return result;
        }

        var scalePitches = buildScalePitches(rootNote, scaleIntervals);
        var baseIdx = findNearestScaleIndex(pitch, scalePitches);
        var degrees = DIATONIC_STACKS[lenIdx];
        for (i = 0; i < degrees.length; i++) {
            var targetIdx = baseIdx + degrees[i];
            if (targetIdx >= 0 && targetIdx < scalePitches.length) {
                result.push(scalePitches[targetIdx]);
            }
        }
        return result;
    }

    function dedupePreserveOrder(arr) {
        var seen = {};
        var out = [];
        var i;
        var v;
        for (i = 0; i < arr.length; i++) {
            v = arr[i];
            if (!seen[v]) {
                seen[v] = true;
                out.push(v);
            }
        }
        return out;
    }

    function sortUniqueAsc(arr) {
        var out = dedupePreserveOrder(arr);
        out.sort(function (a, b) { return a - b; });
        return out;
    }

    function expandOctaves(baseNotes, octaveCount) {
        var octs = clamp(Math.round(octaveCount), 1, 4);
        var out = [];
        var o;
        var i;
        var p;
        for (o = 0; o < octs; o++) {
            for (i = 0; i < baseNotes.length; i++) {
                p = baseNotes[i] + o * 12;
                if (p >= 0 && p <= 127) {
                    out.push(p);
                }
            }
        }
        return dedupePreserveOrder(out);
    }

    function buildSequence(notes, arpType) {
        if (!notes || notes.length === 0) {
            return [];
        }
        var typeIdx = clamp(Math.round(arpType), 0, ARP_TYPES.length - 1);

        // Order (7) preserves input order
        if (typeIdx === 7) {
            return dedupePreserveOrder(notes);
        }

        var sorted = sortUniqueAsc(notes);
        var n = sorted.length;
        var seq = [];
        var i;

        if (n === 1) {
            return [sorted[0]];
        }

        // Up (0) or Random pool (6)
        if (typeIdx === 0 || typeIdx === 6) {
            return sorted;
        }

        // Down (1)
        if (typeIdx === 1) {
            for (i = n - 1; i >= 0; i--) {
                seq.push(sorted[i]);
            }
            return seq;
        }

        // Up-Down (2): no repeated endpoints
        if (typeIdx === 2) {
            for (i = 0; i < n; i++) {
                seq.push(sorted[i]);
            }
            for (i = n - 2; i >= 1; i--) {
                seq.push(sorted[i]);
            }
            return seq;
        }

        // Down-Up (3): no repeated endpoints
        if (typeIdx === 3) {
            for (i = n - 1; i >= 0; i--) {
                seq.push(sorted[i]);
            }
            for (i = 1; i <= n - 2; i++) {
                seq.push(sorted[i]);
            }
            return seq;
        }

        // Converge (4): lo, hi, lo+1, hi-1, ...
        if (typeIdx === 4) {
            var lo = 0;
            var hi = n - 1;
            while (lo <= hi) {
                seq.push(sorted[lo]);
                if (lo !== hi) {
                    seq.push(sorted[hi]);
                }
                lo++;
                hi--;
            }
            return seq;
        }

        // Diverge (5): center outward alternating
        if (typeIdx === 5) {
            var mid = Math.floor((n - 1) / 2);
            seq.push(sorted[mid]);
            var step = 1;
            while (mid - step >= 0 || mid + step < n) {
                if (mid + step < n) {
                    seq.push(sorted[mid + step]);
                }
                if (mid - step >= 0) {
                    seq.push(sorted[mid - step]);
                }
                step++;
            }
            return seq;
        }

        // Pinky Up (8): 0, max, 1, max, ..., max-1, max
        if (typeIdx === 8) {
            for (i = 0; i < n - 1; i++) {
                seq.push(sorted[i]);
                seq.push(sorted[n - 1]);
            }
            return seq;
        }

        // Thumb Up (9): 0, 1, 0, 2, ..., 0, max
        if (typeIdx === 9) {
            for (i = 1; i < n; i++) {
                seq.push(sorted[0]);
                seq.push(sorted[i]);
            }
            return seq;
        }

        return sorted;
    }

    function rateIndexToTicks(rateIndex) {
        var idx = clamp(Math.round(rateIndex), 0, RATE_TICKS.length - 1);
        return RATE_TICKS[idx];
    }

    function computeVelocity(mode, inputVel, stepIndex) {
        var m = clamp(Math.round(mode), 0, 2);
        if (m === 1) {
            return 100;
        }
        if (m === 2) {
            return (stepIndex % 4 === 0) ? 115 : 85;
        }
        return clamp(Math.round(inputVel), 1, 127);
    }

    function createZoneState() {
        return {
            physicalNotes: [], // [{ pitch, velocity }]
            activeNotes: [],   // [{ pitch, velocity }] (physical or latched)
            soundingPitches: {}, // pitch -> true
            tickCounter: 0,
            stepIndex: 0
        };
    }

    function findNoteIndex(list, pitch) {
        var i;
        for (i = 0; i < list.length; i++) {
            if (list[i].pitch === pitch) {
                return i;
            }
        }
        return -1;
    }

    function ArpEngine(options) {
        var opts = options || {};
        this.rng = opts.rng || Math.random;

        this.params = {
            low_rate: 2,      // 1/8
            low_type: 0,      // Up
            low_len: 2,       // Chord
            low_oct: 1,       // 1 octave
            high_rate: 3,     // 1/16
            high_type: 2,     // Up-Down
            high_len: 2,      // Chord
            high_oct: 2,      // 2 octaves
            arp_split: 3,     // C3 (MIDI 60)
            low_gate: 80,     // 80%
            high_gate: 80,    // 80%
            hold: 0,          // Off
            velocity_mode: 0  // Input
        };

        this.scale = {
            scale_mode: 0,
            root_note: 0,
            scale_intervals: [0, 2, 4, 5, 7, 9, 11],
            scale_name: 'Major'
        };

        this.bpm = 120;
        this.zones = {
            low: createZoneState(),
            high: createZoneState()
        };
    }

    ArpEngine.prototype.setScale = function (scaleUpdate) {
        if (!scaleUpdate) return;
        if (typeof scaleUpdate.scale_mode === 'number') {
            this.scale.scale_mode = scaleUpdate.scale_mode ? 1 : 0;
        }
        if (typeof scaleUpdate.root_note === 'number') {
            this.scale.root_note = ((Math.round(scaleUpdate.root_note) % 12) + 12) % 12;
        }
        if (scaleUpdate.scale_intervals && scaleUpdate.scale_intervals.length) {
            this.scale.scale_intervals = normalizeIntervals(scaleUpdate.scale_intervals);
        }
        if (typeof scaleUpdate.scale_name === 'string') {
            this.scale.scale_name = scaleUpdate.scale_name;
        }
    };

    ArpEngine.prototype.setTempo = function (bpm) {
        if (typeof bpm === 'number' && bpm > 0) {
            this.bpm = clamp(bpm, 20, 999);
        }
    };

    ArpEngine.prototype.setParam = function (name, value) {
        var events = [];
        if (!(name in this.params)) {
            return events;
        }

        if (name === 'low_rate' || name === 'high_rate') {
            this.params[name] = clamp(Math.round(value), 0, 3);
        } else if (name === 'low_type' || name === 'high_type') {
            this.params[name] = clamp(Math.round(value), 0, ARP_TYPES.length - 1);
        } else if (name === 'low_len' || name === 'high_len') {
            this.params[name] = clamp(Math.round(value), 0, 3);
        } else if (name === 'low_oct' || name === 'high_oct') {
            this.params[name] = clamp(Math.round(value), 1, 4);
        } else if (name === 'arp_split') {
            var newSplit = clamp(Math.round(value), -2, 8);
            if (newSplit !== this.params.arp_split) {
                this.params.arp_split = newSplit;
                events = events.concat(this._reclassifyZones());
            }
        } else if (name === 'low_gate' || name === 'high_gate') {
            this.params[name] = clamp(value, 10, 200);
        } else if (name === 'hold') {
            var newHold = value ? 1 : 0;
            if (newHold !== this.params.hold) {
                this.params.hold = newHold;
                if (!newHold) {
                    events = events.concat(this._releaseLatchedOnly('low'));
                    events = events.concat(this._releaseLatchedOnly('high'));
                }
            }
        } else if (name === 'velocity_mode') {
            this.params[name] = clamp(Math.round(value), 0, 2);
        }

        return events;
    };

    ArpEngine.prototype._flushZone = function (zoneName) {
        var z = this.zones[zoneName];
        var events = [];
        var pitchStr;
        for (pitchStr in z.soundingPitches) {
            if (z.soundingPitches.hasOwnProperty(pitchStr) && z.soundingPitches[pitchStr]) {
                events.push({
                    type: 'note_off',
                    pitch: parseInt(pitchStr, 10),
                    velocity: 0,
                    zone: zoneName
                });
            }
        }
        z.soundingPitches = {};
        return events;
    };

    ArpEngine.prototype._releaseLatchedOnly = function (zoneName) {
        var z = this.zones[zoneName];
        var events = [];
        var remaining = [];
        var i;
        for (i = 0; i < z.activeNotes.length; i++) {
            if (findNoteIndex(z.physicalNotes, z.activeNotes[i].pitch) >= 0) {
                remaining.push(z.activeNotes[i]);
            }
        }
        z.activeNotes = remaining;
        if (z.activeNotes.length === 0) {
            events = events.concat(this._flushZone(zoneName));
            z.tickCounter = 0;
            z.stepIndex = 0;
        }
        return events;
    };

    ArpEngine.prototype._reclassifyZones = function () {
        var events = [];
        events = events.concat(this._flushZone('low'));
        events = events.concat(this._flushZone('high'));

        var allPhysical = this.zones.low.physicalNotes.concat(this.zones.high.physicalNotes);
        var allActive = this.zones.low.activeNotes.concat(this.zones.high.activeNotes);

        this.zones.low = createZoneState();
        this.zones.high = createZoneState();

        var i;
        var zoneName;
        for (i = 0; i < allPhysical.length; i++) {
            zoneName = classifyZone(allPhysical[i].pitch, this.params.arp_split);
            this.zones[zoneName].physicalNotes.push(allPhysical[i]);
        }
        for (i = 0; i < allActive.length; i++) {
            zoneName = classifyZone(allActive[i].pitch, this.params.arp_split);
            this.zones[zoneName].activeNotes.push(allActive[i]);
        }
        return events;
    };

    ArpEngine.prototype.noteOn = function (pitch, velocity) {
        var p = clamp(Math.round(pitch), 0, 127);
        var v = clamp(Math.round(velocity), 0, 127);
        if (v === 0) {
            return this.noteOff(p);
        }

        var zoneName = classifyZone(p, this.params.arp_split);
        var z = this.zones[zoneName];
        var events = [];

        // If Hold is on and no keys are physically held in this zone,
        // pressing a new key starts a fresh latched chord/pool.
        if (this.params.hold && z.physicalNotes.length === 0 && z.activeNotes.length > 0) {
            z.activeNotes = [];
            z.stepIndex = 0;
            z.tickCounter = 0;
            events = events.concat(this._flushZone(zoneName));
        }

        var wasEmpty = z.activeNotes.length === 0;
        var physIdx = findNoteIndex(z.physicalNotes, p);
        if (physIdx >= 0) {
            z.physicalNotes[physIdx].velocity = v;
        } else {
            z.physicalNotes.push({ pitch: p, velocity: v });
        }

        var actIdx = findNoteIndex(z.activeNotes, p);
        if (actIdx >= 0) {
            z.activeNotes[actIdx].velocity = v;
        } else {
            z.activeNotes.push({ pitch: p, velocity: v });
        }

        if (wasEmpty) {
            z.tickCounter = 0;
            z.stepIndex = 0;
        }
        return events;
    };

    ArpEngine.prototype.noteOff = function (pitch) {
        var p = clamp(Math.round(pitch), 0, 127);
        var events = [];
        var zoneNames = ['low', 'high'];
        var k;

        for (k = 0; k < zoneNames.length; k++) {
            var zoneName = zoneNames[k];
            var z = this.zones[zoneName];
            var physIdx = findNoteIndex(z.physicalNotes, p);
            if (physIdx >= 0) {
                z.physicalNotes.splice(physIdx, 1);
            }
            if (!this.params.hold) {
                var actIdx = findNoteIndex(z.activeNotes, p);
                if (actIdx >= 0) {
                    z.activeNotes.splice(actIdx, 1);
                }
                if (z.activeNotes.length === 0) {
                    events = events.concat(this._flushZone(zoneName));
                    z.tickCounter = 0;
                    z.stepIndex = 0;
                }
            }
        }
        return events;
    };

    ArpEngine.prototype.stop = function () {
        var events = [];
        events = events.concat(this._flushZone('low'));
        events = events.concat(this._flushZone('high'));
        this.zones.low.tickCounter = 0;
        this.zones.low.stepIndex = 0;
        this.zones.high.tickCounter = 0;
        this.zones.high.stepIndex = 0;
        return events;
    };

    ArpEngine.prototype.resetAll = function () {
        var events = this.stop();
        this.zones.low = createZoneState();
        this.zones.high = createZoneState();
        return events;
    };

    ArpEngine.prototype.markNoteOff = function (zoneName, pitch) {
        var z = this.zones[zoneName];
        if (z && z.soundingPitches[pitch]) {
            delete z.soundingPitches[pitch];
        }
    };

    ArpEngine.prototype.getZoneSequence = function (zoneName) {
        var z = this.zones[zoneName];
        if (!z || z.activeNotes.length === 0) {
            return [];
        }

        var prefix = zoneName === 'low' ? 'low_' : 'high_';
        var lenMode = this.params[prefix + 'len'];
        var octCount = this.params[prefix + 'oct'];
        var arpType = this.params[prefix + 'type'];

        var expandedPool = [];
        var i;
        var j;
        for (i = 0; i < z.activeNotes.length; i++) {
            var baseNote = z.activeNotes[i].pitch;
            var stack = buildDiatonicStack(
                baseNote,
                lenMode,
                this.scale.root_note,
                this.scale.scale_intervals,
                this.scale.scale_mode
            );
            var octExpanded = expandOctaves(stack, octCount);
            for (j = 0; j < octExpanded.length; j++) {
                expandedPool.push(octExpanded[j]);
            }
        }

        return buildSequence(expandedPool, arpType);
    };

    ArpEngine.prototype._tickZone = function (zoneName) {
        var z = this.zones[zoneName];
        var events = [];
        if (z.activeNotes.length === 0) {
            z.tickCounter = 0;
            return events;
        }

        var prefix = zoneName === 'low' ? 'low_' : 'high_';
        var rateTicks = rateIndexToTicks(this.params[prefix + 'rate']);
        var arpType = this.params[prefix + 'type'];
        var gatePercent = this.params[prefix + 'gate'];

        var shouldFire = (z.tickCounter % rateTicks) === 0;
        z.tickCounter++;

        if (!shouldFire) {
            return events;
        }

        var seq = this.getZoneSequence(zoneName);
        if (seq.length === 0) {
            return events;
        }

        var chosenPitch;
        if (arpType === 6) {
            // Random
            var rIdx = Math.floor(this.rng() * seq.length);
            if (rIdx >= seq.length) rIdx = seq.length - 1;
            chosenPitch = seq[rIdx];
        } else {
            chosenPitch = seq[z.stepIndex % seq.length];
        }

        // Compute input velocity from the matching held note or average
        var inputVel = z.activeNotes[0].velocity;
        var vel = computeVelocity(this.params.velocity_mode, inputVel, z.stepIndex);
        z.stepIndex++;

        // Prevent stuck duplicate note-ons on the same pitch
        if (z.soundingPitches[chosenPitch]) {
            events.push({
                type: 'note_off',
                pitch: chosenPitch,
                velocity: 0,
                zone: zoneName
            });
        }

        var stepMs = (60000 / this.bpm) / 4 * rateTicks;
        var gateMs = Math.max(20, Math.round(stepMs * (gatePercent / 100)));

        z.soundingPitches[chosenPitch] = true;
        events.push({
            type: 'note_on',
            pitch: chosenPitch,
            velocity: vel,
            gateMs: gateMs,
            zone: zoneName
        });

        return events;
    };

    ArpEngine.prototype.tick = function () {
        var events = [];
        events = events.concat(this._tickZone('low'));
        events = events.concat(this._tickZone('high'));
        return events;
    };

    ArpEngine.prototype.getScaleDisplay = function () {
        var noteNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
        if (!this.scale.scale_mode) {
            return 'Scale: Chromatic (Off)';
        }
        var rootName = noteNames[this.scale.root_note % 12] || 'C';
        return 'Scale: ' + rootName + ' ' + (this.scale.scale_name || 'Custom');
    };

    return {
        RATES: RATES,
        RATE_TICKS: RATE_TICKS,
        ARP_TYPES: ARP_TYPES,
        LENGTH_MODES: LENGTH_MODES,
        VELOCITY_MODES: VELOCITY_MODES,
        noteToOctave: noteToOctave,
        splitOctaveToMidi: splitOctaveToMidi,
        classifyZone: classifyZone,
        normalizeIntervals: normalizeIntervals,
        buildScalePitches: buildScalePitches,
        snapToScale: snapToScale,
        buildDiatonicStack: buildDiatonicStack,
        expandOctaves: expandOctaves,
        buildSequence: buildSequence,
        rateIndexToTicks: rateIndexToTicks,
        computeVelocity: computeVelocity,
        ArpEngine: ArpEngine
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = SuperArpCore;
}
