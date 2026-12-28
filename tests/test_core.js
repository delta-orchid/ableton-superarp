const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../src/superarp_core.js');

describe('Octave and Split classification', () => {
    it('uses Ableton octave convention (C3 = MIDI 60)', () => {
        assert.equal(Core.noteToOctave(0), -2);
        assert.equal(Core.noteToOctave(59), 2);
        assert.equal(Core.noteToOctave(60), 3);
        assert.equal(Core.noteToOctave(72), 4);
        assert.equal(Core.splitOctaveToMidi(3), 60);
    });

    it('classifies notes strictly < split as low and >= split as high', () => {
        assert.equal(Core.classifyZone(59, 3), 'low');
        assert.equal(Core.classifyZone(60, 3), 'high');
        assert.equal(Core.classifyZone(47, 2), 'low');
        assert.equal(Core.classifyZone(48, 2), 'high');
    });
});

describe('Scale snapping and diatonic stack generation', () => {
    const cMajor = [0, 2, 4, 5, 7, 9, 11];
    const aMinor = [0, 2, 3, 5, 7, 8, 10];
    const cPent = [0, 2, 4, 7, 9];

    it('builds diatonic stacks in C Major when scale_mode is enabled', () => {
        // C3 = 60
        assert.deepEqual(Core.buildDiatonicStack(60, 0, 0, cMajor, 1), [60]); // Root
        assert.deepEqual(Core.buildDiatonicStack(60, 1, 0, cMajor, 1), [60, 67]); // 5th (C-G)
        assert.deepEqual(Core.buildDiatonicStack(60, 2, 0, cMajor, 1), [60, 64, 67]); // Triad (C-E-G)
        assert.deepEqual(Core.buildDiatonicStack(60, 3, 0, cMajor, 1), [60, 64, 67, 71]); // 7th (C-E-G-B)

        // D3 = 62 -> ii chord in C Major (D-F-A-C)
        assert.deepEqual(Core.buildDiatonicStack(62, 2, 0, cMajor, 1), [62, 65, 69]);
        assert.deepEqual(Core.buildDiatonicStack(62, 3, 0, cMajor, 1), [62, 65, 69, 72]);
    });

    it('snaps out-of-scale notes to nearest A Minor pitch', () => {
        // A Minor root = 9 (A). F#3 (66) snaps to F3 (65) or G3 (67) — distance 1 each, first found is F3 (65)
        const snapped = Core.snapToScale(66, 9, aMinor);
        assert.ok(snapped === 65 || snapped === 67);
        const stack = Core.buildDiatonicStack(69, 2, 9, aMinor, 1); // A3 minor triad: A-C-E
        assert.deepEqual(stack, [69, 72, 76]);
    });

    it('handles pentatonic scales cleanly staying strictly in scale', () => {
        const stack = Core.buildDiatonicStack(60, 3, 0, cPent, 1);
        assert.deepEqual(stack, [60, 64, 69, 74]);
        for (const p of stack) {
            assert.ok(cPent.includes(p % 12));
        }
    });

    it('falls back to chromatic semitone stacks when scale_mode is off', () => {
        assert.deepEqual(Core.buildDiatonicStack(60, 0, 9, aMinor, 0), [60]);
        assert.deepEqual(Core.buildDiatonicStack(60, 1, 9, aMinor, 0), [60, 67]);
        assert.deepEqual(Core.buildDiatonicStack(60, 2, 9, aMinor, 0), [60, 64, 67]);
        assert.deepEqual(Core.buildDiatonicStack(60, 3, 9, aMinor, 0), [60, 64, 67, 71]);
    });

    it('expands octaves across 1..4 without exceeding MIDI 127', () => {
        assert.deepEqual(Core.expandOctaves([60, 64], 1), [60, 64]);
        assert.deepEqual(Core.expandOctaves([60, 64], 3), [60, 64, 72, 76, 84, 88]);
        assert.deepEqual(Core.expandOctaves([120], 4), [120]);
    });
});

describe('Arp sequence generators (all 10 types)', () => {
    const notes = [60, 64, 67, 71];

    it('Up (0)', () => {
        assert.deepEqual(Core.buildSequence(notes, 0), [60, 64, 67, 71]);
    });

    it('Down (1)', () => {
        assert.deepEqual(Core.buildSequence(notes, 1), [71, 67, 64, 60]);
    });

    it('Up-Down (2)', () => {
        assert.deepEqual(Core.buildSequence(notes, 2), [60, 64, 67, 71, 67, 64]);
    });

    it('Down-Up (3)', () => {
        assert.deepEqual(Core.buildSequence(notes, 3), [71, 67, 64, 60, 64, 67]);
    });

    it('Converge (4)', () => {
        assert.deepEqual(Core.buildSequence(notes, 4), [60, 71, 64, 67]);
    });

    it('Diverge (5)', () => {
        assert.deepEqual(Core.buildSequence(notes, 5), [64, 67, 60, 71]);
    });

    it('Random pool (6)', () => {
        assert.deepEqual(Core.buildSequence(notes, 6), [60, 64, 67, 71]);
    });

    it('Order (7)', () => {
        assert.deepEqual(Core.buildSequence([67, 60, 71, 64], 7), [67, 60, 71, 64]);
    });

    it('Pinky Up (8)', () => {
        assert.deepEqual(Core.buildSequence(notes, 8), [60, 71, 64, 71, 67, 71]);
    });

    it('Thumb Up (9)', () => {
        assert.deepEqual(Core.buildSequence(notes, 9), [60, 64, 60, 67, 60, 71]);
    });
});

describe('Velocity and rate helpers', () => {
    it('maps rates strictly to 1, 1/4, 1/8, 1/16 in 16n ticks', () => {
        assert.equal(Core.rateIndexToTicks(0), 16);
        assert.equal(Core.rateIndexToTicks(1), 4);
        assert.equal(Core.rateIndexToTicks(2), 2);
        assert.equal(Core.rateIndexToTicks(3), 1);
    });

    it('computes Input, Fixed, and Accent velocities', () => {
        assert.equal(Core.computeVelocity(0, 73, 0), 73);
        assert.equal(Core.computeVelocity(1, 73, 0), 100);
        assert.equal(Core.computeVelocity(2, 73, 0), 115);
        assert.equal(Core.computeVelocity(2, 73, 1), 85);
    });
});

describe('Dual-zone ArpEngine integration', () => {
    it('runs Low and High zones independently at different rates', () => {
        const engine = new Core.ArpEngine();
        engine.setScale({ scale_mode: 1, root_note: 0, scale_intervals: [0, 2, 4, 5, 7, 9, 11], scale_name: 'Major' });
        engine.setParam('arp_split', 3); // C3 = 60
        engine.setParam('low_rate', 1);  // 1/4 (every 4 ticks)
        engine.setParam('low_len', 0);   // Root
        engine.setParam('low_oct', 1);
        engine.setParam('high_rate', 3); // 1/16 (every 1 tick)
        engine.setParam('high_len', 0);  // Root
        engine.setParam('high_oct', 1);

        engine.noteOn(48, 100); // C2 -> Low
        engine.noteOn(72, 90);  // C4 -> High

        const fired = [];
        for (let t = 0; t < 4; t++) {
            const evs = engine.tick();
            fired.push(evs.filter(e => e.type === 'note_on').map(e => `${e.zone}:${e.pitch}`));
        }

        assert.deepEqual(fired[0], ['low:48', 'high:72']);
        assert.deepEqual(fired[1], ['high:72']);
        assert.deepEqual(fired[2], ['high:72']);
        assert.deepEqual(fired[3], ['high:72']);
    });

    it('supports Hold latching and flushes cleanly when disabled', () => {
        const engine = new Core.ArpEngine();
        engine.setParam('hold', 1);
        engine.setParam('high_rate', 3);
        engine.setParam('high_len', 0);
        engine.setParam('high_oct', 1);

        engine.noteOn(60, 100);
        engine.noteOff(60);

        const evs1 = engine.tick().filter(e => e.type === 'note_on');
        assert.equal(evs1.length, 1);
        assert.equal(evs1[0].pitch, 60);

        // New key press after all physical keys released replaces latched chord
        engine.noteOn(64, 100);
        const evs2 = engine.tick().filter(e => e.type === 'note_on');
        assert.equal(evs2.length, 1);
        assert.equal(evs2[0].pitch, 64);

        // Turning Hold off keeps physically held note 64 playing
        const keepEvents = engine.setParam('hold', 0);
        assert.equal(keepEvents.length, 0);

        // Releasing physically held note 64 flushes active notes
        const flushEvents = engine.noteOff(64);
        assert.ok(flushEvents.some(e => e.type === 'note_off' && e.pitch === 64));

        // Next tick produces nothing
        assert.equal(engine.tick().length, 0);
    });

    it('flushes sounding notes when arp_split changes mid-play', () => {
        const engine = new Core.ArpEngine();
        engine.setParam('arp_split', 3);
        engine.setParam('low_rate', 3);
        engine.setParam('high_rate', 3);
        engine.setParam('high_len', 0);
        engine.setParam('low_len', 0);

        engine.noteOn(60, 100); // High (C3)
        const onEvs = engine.tick().filter(e => e.type === 'note_on');
        assert.equal(onEvs[0].zone, 'high');

        // Move split up to 4 (C4) -> C3 is now Low, previous note must be flushed
        const splitEvs = engine.setParam('arp_split', 4);
        assert.ok(splitEvs.some(e => e.type === 'note_off' && e.pitch === 60));

        const afterEvs = engine.tick().filter(e => e.type === 'note_on');
        assert.equal(afterEvs[0].zone, 'low');
        assert.equal(afterEvs[0].pitch, 60);
    });

    it('respects deterministic rng for Random mode', () => {
        const engine = new Core.ArpEngine({ rng: () => 0.99 });
        engine.setParam('high_type', 6); // Random
        engine.setParam('high_len', 2);  // Chord
        engine.setParam('high_oct', 1);
        engine.setParam('high_rate', 3);
        engine.setScale({ scale_mode: 1, root_note: 0, scale_intervals: [0, 2, 4, 5, 7, 9, 11], scale_name: 'Major' });

        engine.noteOn(60, 100);
        const evs = engine.tick().filter(e => e.type === 'note_on');
        assert.equal(evs[0].pitch, 67); // top note of C-E-G triad
    });

    it('produces readable scale display strings', () => {
        const engine = new Core.ArpEngine();
        assert.equal(engine.getScaleDisplay(), 'Scale: Chromatic (Off)');
        engine.setScale({ scale_mode: 1, root_note: 2, scale_name: 'Minor' });
        assert.equal(engine.getScaleDisplay(), 'Scale: D Minor');
    });
});
