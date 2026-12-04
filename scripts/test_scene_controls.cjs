'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const S = require('../assets/template/src/scene-core.js');
const T = require('../assets/template/src/scene-timeline.js');
const F = require('../assets/template/src/scene-controls.js');

function context() {
  let c = S.createContext({ viewport: { width: 64, height: 64 } });
  c = S.addLayer(c, { id: 'bg', kind: 'background', assetRef: 'bg/sky.png', zOrder: 0 });
  c = S.addLayer(c, { id: 'fire', kind: 'fx-emitter-instance', assetRef: 'preset:fire', fxPresetRef: 'preset:fire', zOrder: 1 });
  return c;
}
function timeline(duration = 10) {
  let t = T.createTimeline({ durationSeconds: duration, fps: 60 });
  t = T.addTrack(t, { id: 'bg', kind: 'background' });
  t = T.addTrack(t, { id: 'ev', kind: 'event' });
  t = T.addTrack(t, { id: 'fx', kind: 'fx-instance' });
  t = T.addClip(t, 'bg', { id: 'sky', start: 0, end: duration, assetRef: 'bg/sky.png' });
  t = T.addClip(t, 'fx', { id: 'fire', start: 2, end: 4, fxRef: 'preset:fire' });
  t = T.addClip(t, 'ev', { id: 'hit', start: 2, end: 2, name: 'hit' });
  return t;
}
const findClip = (t, id) => {
  for (const track of t.tracks) {
    const clip = track.clips.find(c => c.id === id);
    if (clip) return clip;
  }
  return null;
};
const serialized = t => T.serializeTimeline(t);
const action = (input, options) => {
  const resolved = F.resolveShortcut(input, options);
  return resolved === null ? null : resolved.id;
};

// --- history -------------------------------------------------------------------------

test('createHistory exposes an empty bounded history with a summary', () => {
  const h = F.createHistory(context(), { limit: 4 });
  A.equal(h.schemaVersion, 1);
  A.equal(h.documentKind, 'context');
  A.equal(h.limit, 4);
  A.equal(h.sequence, 0);
  A.deepEqual(h.past, []);
  A.deepEqual(h.future, []);
  A.ok(Object.isFrozen(h) && Object.isFrozen(h.past) && Object.isFrozen(h.future));
  A.deepEqual({ ...F.historySummary(h) }, {
    documentKind: 'context', canUndo: false, canRedo: false, undoLabel: null, redoLabel: null,
    undoDepth: 0, redoDepth: 0, sequence: 0
  });
  A.equal(F.createHistory(timeline()).documentKind, 'timeline');
  A.equal(F.createHistory(timeline(), { kind: 'timeline' }).documentKind, 'timeline');
});

test('context commands apply immutably and undo/redo restore exact snapshots', () => {
  const c0 = context();
  let h = F.createHistory(c0);
  h = F.execute(h, { kind: 'update-layer', layerId: 'fire', patch: { transform: { x: 25 } } });
  A.equal(h.document.revision, c0.revision + 1);
  A.equal(h.document.layers.find(l => l.id === 'fire').transform.x, 25);
  A.equal(c0.layers.find(l => l.id === 'fire').transform.x, 0, 'the original context is untouched');
  A.equal(h.past.length, 1);
  A.equal(h.past[0].label, 'update layer fire');
  A.equal(h.past[0].document, c0);
  const s1 = S.serializeContext(h.document);
  h = F.execute(h, { kind: 'add-layer', layer: { id: 'spark', kind: 'fx-emitter-instance', assetRef: 'preset:spark', fxPresetRef: 'preset:spark' } });
  A.deepEqual(h.document.layers.map(l => l.id), ['bg', 'fire', 'spark']);
  h = F.execute(h, { kind: 'reorder-layers', layerIds: ['spark', 'fire', 'bg'] });
  A.deepEqual(h.document.layers.map(l => l.id), ['spark', 'fire', 'bg']);
  h = F.undo(h);
  A.deepEqual(h.document.layers.map(l => l.id), ['bg', 'fire', 'spark']);
  h = F.undo(h);
  A.equal(S.serializeContext(h.document), s1);
  h = F.redo(h);
  h = F.redo(h);
  A.deepEqual(h.document.layers.map(l => l.id), ['spark', 'fire', 'bg']);
  A.equal(h.future.length, 0);
  h = F.execute(h, { kind: 'remove-layer', layerId: 'spark' });
  A.deepEqual(h.document.layers.map(l => l.id), ['fire', 'bg']);
  h = F.undo(h);
  A.deepEqual(h.document.layers.map(l => l.id), ['spark', 'fire', 'bg']);
});

test('a new edit invalidates redo and a failed command changes nothing', () => {
  let h = F.createHistory(context());
  h = F.execute(h, { kind: 'add-layer', layer: { id: 'spark', kind: 'fx-emitter-instance', assetRef: 'preset:spark', fxPresetRef: 'preset:spark' } });
  h = F.undo(h);
  A.equal(h.future.length, 1);
  A.equal(F.historySummary(h).redoLabel, 'add layer spark');
  const untouched = h;
  A.throws(() => F.execute(h, { kind: 'add-layer', layer: { id: 'fire', kind: 'fx-emitter-instance', assetRef: 'p', fxPresetRef: 'p' } }), /duplicate layer ID/);
  A.equal(h, untouched, 'a failed command returns no history at all');
  A.equal(h.future.length, 1, 'a failed command does not clear redo');
  h = F.execute(h, { kind: 'add-layer', layer: { id: 'smoke', kind: 'static-image', assetRef: 'img/smoke.png' } });
  A.equal(h.future.length, 0);
  A.throws(() => F.redo(h), /nothing to redo/);
});

test('history is bounded and drops the oldest entry', () => {
  let h = F.createHistory(context(), { limit: 2 });
  const add = id => ({ kind: 'add-layer', layer: { id, kind: 'static-image', assetRef: 'img/' + id + '.png' } });
  h = F.execute(h, add('a'));
  h = F.execute(h, add('b'));
  h = F.execute(h, add('c'));
  A.equal(h.past.length, 2);
  A.deepEqual(h.past.map(entry => entry.label), ['add layer b', 'add layer c']);
  h = F.undo(h);
  h = F.undo(h);
  A.deepEqual(h.document.layers.map(l => l.id), ['bg', 'fire', 'a']);
  A.throws(() => F.undo(h), /nothing to undo/);
});

test('timeline history covers clip edits, paste and duplicate commands', () => {
  const board = F.copyClips(timeline(), ['fire']);
  let h = F.createHistory(timeline());
  h = F.execute(h, { kind: 'add-clip', trackId: 'fx', clip: { id: 'smoke', start: 5, end: 6, fxRef: 'preset:smoke' } });
  h = F.execute(h, { kind: 'update-clip', clipId: 'smoke', patch: { start: 5.5, end: 6.5 } });
  h = F.execute(h, { kind: 'paste-clips', clipboard: board, offsetSeconds: 6 });
  A.equal(findClip(h.document, 'fire-copy').start, 8);
  h = F.execute(h, { kind: 'duplicate-clips', clipIds: ['smoke'] });
  A.equal(findClip(h.document, 'smoke-copy').start, 6.5);
  h = F.execute(h, { kind: 'remove-clip', clipId: 'smoke' });
  A.equal(findClip(h.document, 'smoke'), null);
  A.equal(h.past.length, 5);
  A.deepEqual(h.past.map(entry => entry.label),
    ['add clip smoke', 'update clip smoke', 'paste 1 clips', 'duplicate 1 clips', 'remove clip smoke']);
  h = F.undo(h);
  A.equal(findClip(h.document, 'smoke').start, 5.5);
  h = F.undo(h);
  A.equal(findClip(h.document, 'smoke-copy'), null);
  h = F.undo(h);
  A.equal(findClip(h.document, 'fire-copy'), null);
  A.throws(() => F.execute(h, { kind: 'add-layer', layer: {} }), /invalid command kind add-layer for timeline history/);
});

test('history rejects mutable, ambiguous and foreign documents', () => {
  const mutable = { schemaVersion: 1, layers: [], viewport: { width: 1, height: 1 } };
  A.throws(() => F.createHistory(mutable), /document must be frozen/);
  A.throws(() => F.createHistory(Object.freeze({ schemaVersion: 1, layers: [], tracks: [] })), /ambiguous document/);
  A.throws(() => F.createHistory(Object.freeze({ schemaVersion: 2 })), /unsupported document version/);
  A.throws(() => F.createHistory(context(), { limit: 0 }), /invalid history limit/);
  A.throws(() => F.createHistory(context(), { extra: true }), /unexpected field/);
  const h = F.createHistory(context());
  A.throws(() => F.undo(h), /nothing to undo/);
  A.throws(() => F.redo(h), /nothing to redo/);
});

// --- clip clipboard ------------------------------------------------------------------

test('copyClips builds a canonical frozen board', () => {
  const t = timeline();
  const board = F.copyClips(t, ['fire', 'hit']);
  A.equal(board.schemaVersion, 1);
  A.equal(board.format, 'scene-clip-board');
  A.equal(board.timelineId, t.timelineId);
  A.equal(board.sourceRevision, t.revision);
  A.ok(Object.isFrozen(board) && Object.isFrozen(board.clips));
  A.ok(Object.isFrozen(board.clips[0]) && Object.isFrozen(board.clips[0].clip));
  A.deepEqual(board.clips.map(entry => entry.trackId + ':' + entry.clip.id), ['ev:hit', 'fx:fire'], 'canonical track/start/id order');
  A.deepEqual(board.clips[1].clip, {
    id: 'fire', kind: 'fx-instance', start: 2, end: 4, endBehavior: 'hold',
    offset: 0, speed: 1, loop: false, fxRef: 'preset:fire'
  });
  A.deepEqual(F.copyClips(t, ['hit', 'fire']).clips, board.clips, 'input order does not matter');
  A.throws(() => F.copyClips(t, []), /invalid clip IDs/);
  A.throws(() => F.copyClips(t, ['fire', 'fire']), /duplicate clip ID/);
  A.throws(() => F.copyClips(t, ['ghost']), /unknown clip ID/);
});

test('pasteClips assigns deterministic unique IDs and respects the timeline', () => {
  const t = timeline(30);
  const board = F.copyClips(t, ['fire']);
  const p1 = F.pasteClips(t, board, { offsetSeconds: 5 });
  A.equal(findClip(p1, 'fire-copy').start, 7);
  A.equal(findClip(p1, 'fire-copy').end, 9);
  const p2 = F.pasteClips(p1, board, { offsetSeconds: 8 });
  A.equal(findClip(p2, 'fire-copy-2').start, 10);
  A.equal(findClip(p2, 'fire-copy-2').end, 12);
  A.equal(serialized(F.pasteClips(t, board, { offsetSeconds: 5 })), serialized(p1), 'same input, same result');
  const roundTripped = JSON.parse(JSON.stringify(board));
  A.equal(serialized(F.pasteClips(t, roundTripped, { offsetSeconds: 5 })), serialized(p1), 'the board is plain JSON');
  const at = F.pasteClips(t, board, { at: 0 });
  A.equal(findClip(at, 'fire-copy').start, 0);
  A.equal(findClip(at, 'fire-copy').end, 2);
  A.throws(() => F.pasteClips(t, board, { at: 0, offsetSeconds: 1 }), /mutually exclusive/);
  A.throws(() => F.pasteClips(t, board, { trackId: 'bg' }), /clip kind does not match track kind/);
  A.throws(() => F.pasteClips(t, board, { trackId: 'ghost' }), /unknown track ID/);
  A.throws(() => F.pasteClips(t, board, { offsetSeconds: 29 }), /clip beyond timeline duration/);
  A.equal(serialized(t), serialized(timeline(30)), 'a failed paste leaves the timeline byte-identical');
});

test('duplicateClips copies after each clip by default and stays atomic on overlap', () => {
  const t = timeline();
  const d = F.duplicateClips(t, ['fire']);
  A.equal(findClip(d, 'fire-copy').start, 4);
  A.equal(findClip(d, 'fire-copy').end, 6);
  const e = F.duplicateClips(t, ['hit']);
  A.equal(findClip(e, 'hit-copy').start, 2, 'event markers duplicate at the same point');
  A.equal(findClip(e, 'hit-copy').end, 2);
  A.throws(() => F.duplicateClips(t, ['fire'], { offsetSeconds: 0 }), /overlapping clips/);
  A.equal(serialized(t), serialized(timeline()), 'a failed duplicate leaves the timeline untouched');
  const retarget = F.duplicateClips(t, ['hit'], { trackId: 'ev', offsetSeconds: 1 });
  A.equal(findClip(retarget, 'hit-copy').start, 3);
});

test('paste remaps nextClipId inside the board and validates connections', () => {
  let t = T.createTimeline({ durationSeconds: 20, fps: 60 });
  t = T.addTrack(t, { id: 'fx', kind: 'fx-instance' });
  t = T.addClip(t, 'fx', { id: 'b', start: 2, end: 4, fxRef: 'p' });
  t = T.addClip(t, 'fx', { id: 'a', start: 0, end: 2, fxRef: 'p', endBehavior: 'follow-connection', nextClipId: 'b' });
  const board = F.copyClips(t, ['a', 'b']);
  const pasted = F.pasteClips(t, board, { offsetSeconds: 4 });
  A.equal(findClip(pasted, 'a-copy').nextClipId, 'b-copy');
  A.equal(findClip(pasted, 'b-copy').nextClipId, undefined);
  t = T.addTrack(t, { id: 'fx2', kind: 'fx-instance' });
  A.throws(() => F.pasteClips(t, F.copyClips(t, ['a']), { trackId: 'fx2', offsetSeconds: 4 }), /unknown next clip b/);
});

test('paste rejects malformed clipboards before touching the timeline', () => {
  const t = timeline();
  const board = F.copyClips(t, ['fire']);
  A.throws(() => F.pasteClips(t, { ...board, schemaVersion: 2 }), /unsupported clipboard version/);
  A.throws(() => F.pasteClips(t, { ...board, format: 'other' }), /invalid clipboard format/);
  A.throws(() => F.pasteClips(t, { ...board, clips: [] }), /invalid clipboard clips/);
  A.throws(() => F.pasteClips(t, { ...board, clips: [{ trackId: 'fx', clip: { ...board.clips[0].clip, kind: 'video' } }] }), /invalid clipboard clip kind/);
  A.throws(() => F.pasteClips(t, { ...board, clips: [board.clips[0], board.clips[0]] }), /duplicate clipboard clip ID/);
  A.throws(() => F.pasteClips(t, { ...board, clips: [{ clip: board.clips[0].clip }] }), /missing clipboard fields/);
  A.equal(serialized(t), serialized(timeline()));
});

// --- keyboard map --------------------------------------------------------------------

test('resolveShortcut maps chords purely for both platforms', () => {
  A.equal(action({ key: 'z', ctrlKey: true }), 'undo');
  A.equal(action({ key: 'Z', ctrlKey: true, shiftKey: true }), 'redo');
  A.equal(action({ key: 'y', ctrlKey: true }), 'redo');
  A.equal(action({ key: 'z', metaKey: true }, { platform: 'mac' }), 'undo');
  A.equal(action({ key: 'z', ctrlKey: true }, { platform: 'mac' }), null, 'Ctrl is not the macOS primary modifier');
  A.equal(action({ key: 'z', metaKey: true }), null, 'Command is not the primary modifier elsewhere');
  A.equal(action({ key: 'Delete' }), 'delete-selection');
  A.equal(action({ key: 'Backspace' }), 'delete-selection');
  A.equal(action({ key: ' ' }), 'toggle-playback');
  A.equal(action({ key: 'Escape' }), 'clear-selection');
  A.equal(action({ key: 'c', ctrlKey: true }), 'copy-clips');
  A.equal(action({ key: 'v', ctrlKey: true }), 'paste-clips');
  A.equal(action({ key: 'd', ctrlKey: true }), 'duplicate-clips');
  A.equal(action({ key: 'a', ctrlKey: true }), 'select-all-clips');
  A.equal(action({ key: 'q' }), null);
  A.equal(action({ key: 'z' }), null, 'a bare letter is not a shortcut');
  A.equal(action({ key: 'z', ctrlKey: true, altKey: true }), null);
  A.throws(() => F.resolveShortcut({ key: 'z', ctrlKey: true }, { platform: 'linux' }), /invalid platform/);
  A.throws(() => F.resolveShortcut({ key: '' }), /invalid key/);
  A.throws(() => F.resolveShortcut({ key: 'z', extra: true }), /unexpected field/);
});

test('editable numeric or curve fields are never intercepted', () => {
  A.ok(Object.isFrozen(F.KEYMAP) && Object.isFrozen(F.SHORTCUT_ACTIONS));
  for (const chord of Object.keys(F.KEYMAP)) {
    const parts = chord.split('+');
    const key = parts.pop();
    const input = { key, editable: true };
    if (parts.includes('mod')) input.ctrlKey = true;
    if (parts.includes('shift')) input.shiftKey = true;
    if (parts.includes('alt')) input.altKey = true;
    A.equal(F.resolveShortcut(input), null, chord + ' must not fire in an editable field');
    A.ok(F.SHORTCUT_ACTIONS[F.KEYMAP[chord]], chord + ' maps to a known action');
  }
});

// --- clip cards ----------------------------------------------------------------------

test('clipCard projects a frozen view-model for each clip kind', () => {
  const t = timeline();
  const hit = F.clipCard(t, 'hit', {
    tContext: 2, enabled: false, anchor: { type: 'slot', name: 'head', slot: 'head-slot' }, provenance: 'events@rev7'
  });
  A.match(hit.cardId, /^card-[0-9a-f]{8}$/);
  A.equal(hit.timelineId, t.timelineId);
  A.equal(hit.trackId, 'ev');
  A.equal(hit.trackKind, 'event');
  A.equal(hit.clipId, 'hit');
  A.equal(hit.kind, 'event');
  A.equal(hit.title, 'hit');
  A.equal(hit.sourceRef, 'hit');
  A.equal(hit.start, 2);
  A.equal(hit.end, 2);
  A.equal(hit.duration, 0);
  A.equal(hit.endBehavior, 'hold');
  A.equal(hit.loop, false);
  A.equal(hit.enabled, false);
  A.equal(hit.active, true);
  A.deepEqual(hit.anchor, { type: 'slot', name: 'head', slot: 'head-slot' });
  A.equal(hit.provenance, 'events@rev7');
  A.ok(Object.isFrozen(hit) && Object.isFrozen(hit.anchor));
  A.equal(F.clipCard(t, 'hit', { tContext: 3 }).active, false);
  A.equal(F.clipCard(t, 'hit').active, null, 'no playhead means no active claim');
  const fire = F.clipCard(t, 'fire', { tContext: 3 });
  A.equal(fire.title, 'preset:fire');
  A.equal(fire.active, true);
  A.equal(F.clipCard(t, 'fire', { tContext: 4 }).active, false, 'clip end is half-open');
  A.throws(() => F.clipCard(t, 'ghost'), /unknown clip ID/);
  A.throws(() => F.clipCard(t, 'fire', { tContext: 11 }), /invalid card tContext/);
  A.throws(() => F.clipCard(t, 'fire', { title: '' }), /invalid card title/);
  A.throws(() => F.clipCard(t, 'fire', { anchor: { name: 'x', slot: 'y' } }), /requires type slot/);
  A.throws(() => F.clipCard(t, 'fire', { extra: 1 }), /unexpected field/);
});

test('clipCards projects every clip deterministically', () => {
  const t = timeline();
  const cards = F.clipCards(t, { tContext: 2 });
  A.equal(cards.length, 3);
  A.deepEqual(cards.map(card => card.clipId), ['sky', 'hit', 'fire']);
  A.ok(Object.isFrozen(cards));
  A.deepEqual(F.clipCards(t, { tContext: 2 }).map(card => card.cardId), cards.map(card => card.cardId), 'same input, same cards');
  A.equal(cards.find(card => card.clipId === 'hit').active, true);
  A.throws(() => F.clipCards(t, { tContext: -1 }), /invalid card tContext/);
});

// --- seam / loop warnings ------------------------------------------------------------

function loopTimeline(speed) {
  let t = T.createTimeline({ durationSeconds: 10, fps: 60 });
  t = T.addTrack(t, { id: 'fx', kind: 'fx-instance' });
  t = T.addClip(t, 'fx', { id: 'loop', start: 0, end: 2, fxRef: 'p', loop: true, endBehavior: 'loop', speed });
  t = T.addClip(t, 'fx', { id: 'next', start: 2, end: 4, fxRef: 'p' });
  return t;
}

test('clipSeamWarnings reports loop seams only when they are real', () => {
  const aligned = F.clipSeamWarnings(loopTimeline(1));
  A.deepEqual(aligned.map(warning => warning.code), ['seam-loop-double-play']);
  const misaligned = F.clipSeamWarnings(loopTimeline(1.01));
  A.deepEqual(misaligned.map(warning => warning.code).sort(), ['loop-seam-not-frame-aligned', 'seam-loop-double-play']);
  A.ok(Object.isFrozen(aligned) && Object.isFrozen(aligned[0]));
  let clean = T.createTimeline({ durationSeconds: 10, fps: 60 });
  clean = T.addTrack(clean, { id: 'fx', kind: 'fx-instance' });
  clean = T.addClip(clean, 'fx', { id: 'loop', start: 0, end: 2, fxRef: 'p', loop: true });
  A.deepEqual(F.clipSeamWarnings(clean), []);
  let disconnected = T.createTimeline({ durationSeconds: 10, fps: 60 });
  disconnected = T.addTrack(disconnected, { id: 'fx', kind: 'fx-instance' });
  disconnected = T.addClip(disconnected, 'fx', { id: 'b', start: 4, end: 6, fxRef: 'p' });
  disconnected = T.addClip(disconnected, 'fx', { id: 'c', start: 2, end: 4, fxRef: 'p' });
  disconnected = T.addClip(disconnected, 'fx', { id: 'a', start: 0, end: 2, fxRef: 'p', endBehavior: 'follow-connection', nextClipId: 'b' });
  A.deepEqual(F.clipSeamWarnings(disconnected).map(warning => warning.code), ['seam-unconnected-neighbor']);
});

// --- QA overlays ---------------------------------------------------------------------

test('QA overlay toggles are frozen, off by default and editor-only', () => {
  let o = F.createOverlayState();
  A.equal(o.revision, 0);
  A.deepEqual(F.activeOverlays(o), []);
  for (const name of F.OVERLAYS) A.equal(F.overlayEnabled(o, name), false);
  A.ok(Object.isFrozen(o) && Object.isFrozen(o.toggles));
  o = F.setOverlay(o, 'onionSkin', true);
  A.equal(o.revision, 1);
  A.deepEqual(F.activeOverlays(o), ['onionSkin']);
  A.equal(F.setOverlay(o, 'onionSkin', true), o, 'setting the same value is idempotent');
  o = F.setOverlay(o, 'alphaCheckerboard', true);
  A.deepEqual(F.activeOverlays(o), ['onionSkin', 'alphaCheckerboard'], 'canonical overlay order');
  A.deepEqual(F.overlaysForMode(o, 'editor'), ['onionSkin', 'alphaCheckerboard']);
  A.deepEqual(F.overlaysForMode(o, 'export'), [], 'overlays never reach export');
  o = F.resetOverlays(o);
  A.deepEqual(F.activeOverlays(o), []);
  A.equal(o.revision, 3);
  A.throws(() => F.setOverlay(o, 'grid', true), /invalid overlay/);
  A.throws(() => F.setOverlay(o, 'onionSkin', 'yes'), /invalid overlay enabled/);
  A.throws(() => F.overlaysForMode(o, 'preview'), /invalid overlay mode/);
  A.throws(() => F.createOverlayState({ enabled: ['onionSkin', 'onionSkin'] }), /duplicate overlay/);
});
