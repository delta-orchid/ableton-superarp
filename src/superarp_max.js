/*
 * SuperArp Max for Live `js` Wrapper (Pure ES5)
 * Expects SuperArpCore to be concatenated above this file in dist/superarp_engine.js.
 *
 * Inlets:
 *   0: MIDI notes ("note <pitch> <vel>"), clock ("tick"), transport ("transport <0|1>"),
 *      tempo ("tempo <bpm>"), scale messages, and parameter messages
 * Outlets:
 *   0: MIDI note pairs (<pitch> <velocity>) -> noteout
 *   1: Status text message ("set <text>") -> live.comment readout
 */

inlets = 1;
outlets = 2;

var engine = new SuperArpCore.ArpEngine();
var pendingOffTasks = {};
var transportPlaying = 1;

function cancelTaskForKey(key) {
    if (pendingOffTasks[key]) {
        pendingOffTasks[key].cancel();
        delete pendingOffTasks[key];
    }
}

function cancelAllTasks() {
    var key;
    for (key in pendingOffTasks) {
        if (pendingOffTasks.hasOwnProperty(key) && pendingOffTasks[key]) {
            pendingOffTasks[key].cancel();
        }
    }
    pendingOffTasks = {};
}

function scheduleNoteOff(zoneName, pitch, delayMs) {
    var key = zoneName + ':' + pitch;
    cancelTaskForKey(key);
    var t = new Task(function () {
        delete pendingOffTasks[key];
        engine.markNoteOff(zoneName, pitch);
        outlet(0, [pitch, 0]);
    });
    pendingOffTasks[key] = t;
    t.schedule(delayMs);
}

function emitEvents(events) {
    var i;
    var ev;
    for (i = 0; i < events.length; i++) {
        ev = events[i];
        if (ev.type === 'note_off') {
            cancelTaskForKey(ev.zone + ':' + ev.pitch);
            outlet(0, [ev.pitch, 0]);
        } else if (ev.type === 'note_on') {
            outlet(0, [ev.pitch, ev.velocity]);
            if (ev.gateMs && ev.gateMs > 0) {
                scheduleNoteOff(ev.zone, ev.pitch, ev.gateMs);
            }
        }
    }
}

function updateScaleDisplay() {
    outlet(1, ['set', engine.getScaleDisplay()]);
}

function loadbang() {
    cancelAllTasks();
    emitEvents(engine.resetAll());
    updateScaleDisplay();
}

function note(pitch, velocity) {
    emitEvents(engine.noteOn(pitch, velocity));
}

function list() {
    if (arguments.length >= 2) {
        emitEvents(engine.noteOn(arguments[0], arguments[1]));
    }
}

function tick() {
    if (!transportPlaying) {
        return;
    }
    emitEvents(engine.tick());
}

function transport(isPlaying) {
    var playing = isPlaying ? 1 : 0;
    if (playing !== transportPlaying) {
        transportPlaying = playing;
        if (!transportPlaying) {
            cancelAllTasks();
            emitEvents(engine.stop());
        }
    }
}

function tempo(bpm) {
    engine.setTempo(bpm);
}

function scale_mode(val) {
    engine.setScale({ scale_mode: val ? 1 : 0 });
    updateScaleDisplay();
}

function root_note(val) {
    engine.setScale({ root_note: Number(val) });
    updateScaleDisplay();
}

function scale_name() {
    var parts = [];
    var i;
    for (i = 0; i < arguments.length; i++) {
        parts.push(String(arguments[i]));
    }
    engine.setScale({ scale_name: parts.join(' ') });
    updateScaleDisplay();
}

function scale_intervals() {
    var arr = [];
    var i;
    for (i = 0; i < arguments.length; i++) {
        arr.push(Number(arguments[i]));
    }
    if (arr.length > 0) {
        engine.setScale({ scale_intervals: arr });
    }
}

function low_rate(v) { emitEvents(engine.setParam('low_rate', Number(v))); }
function low_type(v) { emitEvents(engine.setParam('low_type', Number(v))); }
function low_len(v) { emitEvents(engine.setParam('low_len', Number(v))); }
function low_oct(v) { emitEvents(engine.setParam('low_oct', Number(v))); }

function high_rate(v) { emitEvents(engine.setParam('high_rate', Number(v))); }
function high_type(v) { emitEvents(engine.setParam('high_type', Number(v))); }
function high_len(v) { emitEvents(engine.setParam('high_len', Number(v))); }
function high_oct(v) { emitEvents(engine.setParam('high_oct', Number(v))); }

function arp_split(v) { emitEvents(engine.setParam('arp_split', Number(v))); }
function low_gate(v) { emitEvents(engine.setParam('low_gate', Number(v))); }
function high_gate(v) { emitEvents(engine.setParam('high_gate', Number(v))); }
function hold(v) { emitEvents(engine.setParam('hold', Number(v))); }
function velocity_mode(v) { emitEvents(engine.setParam('velocity_mode', Number(v))); }

function panic() {
    cancelAllTasks();
    emitEvents(engine.resetAll());
}
