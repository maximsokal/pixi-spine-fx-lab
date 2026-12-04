'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const T = require('../assets/template/src/scene-timeline.js');

const DURATION = 10;
const tl = (extra = {}) => T.createTimeline({ durationSeconds: DURATION, ...extra });
const track = (t, id, kind, extra = {}) => T.addTrack(t, { id, kind, ...extra });
const fxClip = (extra = {}) => ({ id: 'fx-a', start: 2, end: 6, fxRef: 'preset:fire', ...extra });
const byId = (t, id) => t.tracks.find(x => x.id === id);
const clipById = (t, id) => t.tracks.flatMap(x => x.clips).find(c => c.id === id);

test('createTimeline builds a versioned, frozen timeline with deterministic identity', () => {
  const t = tl();
  A.equal(t.schemaVersion, 1);
  A.equal(t.revision, 0);
  A.equal(t.durationSeconds, DURATION);
  A.equal(t.fps, 60);
  A.deepEqual(t.tracks, []);
  A.match(t.timelineId, /^tl-[0-9a-f]{8}$/);
  A.equal(t.provenance.generator, 'FxSceneTimeline');
  A.equal(t.provenance.format, 'scene-timeline');
  A.ok(Object.isFrozen(t) && Object.isFrozen(t.tracks) && Object.isFrozen(t.provenance));
  A.equal(tl().timelineId, t.timelineId, 'same input produces the same deterministic timeline ID');
  A.notEqual(T.createTimeline({ durationSeconds: 11 }).timelineId, t.timelineId);
  A.equal(tl({ timelineId: 'boss-fight' }).timelineId, 'boss-fight');
  A.equal(tl({ fps: 30 }).fps, 30);
  A.throws(() => T.createTimeline({}), /FX-SCENE/);
  A.throws(() => T.createTimeline({ durationSeconds: 0 }), /FX-SCENE/);
  A.throws(() => T.createTimeline({ durationSeconds: NaN }), /FX-SCENE/);
  A.throws(() => T.createTimeline({ durationSeconds: 1, fps: 0 }), /FX-SCENE/);
  A.throws(() => T.createTimeline({ durationSeconds: 1, fps: 30.5 }), /FX-SCENE/);
  A.throws(() => T.createTimeline({ durationSeconds: 1, fps: 241 }), /FX-SCENE/);
  A.throws(() => T.createTimeline({ durationSeconds: 1, extra: true }), /unexpected field/);
});

test('track lifecycle keeps stable sorted IDs, frozen track documents and revision history', () => {
  let t = tl();
  const empty = t;
  t = track(t, 'fx', 'fx-instance');
  A.equal(t.revision, 1);
  A.equal(t.tracks.length, 1);
  const fx = byId(t, 'fx');
  A.deepEqual(fx.clips, []);
  A.equal(fx.allowOverlap, false);
  A.ok(Object.isFrozen(fx) && Object.isFrozen(fx.clips));
  A.equal(empty.tracks.length, 0, 'previous timeline value is untouched');
  t = track(t, 'bg', 'background');
  t = track(t, 'ev', 'event');
  A.deepEqual(t.tracks.map(x => x.id), ['bg', 'ev', 'fx'], 'tracks stay sorted by ID');
  A.throws(() => track(t, 'bg', 'event'), /duplicate track ID/);
  A.throws(() => track(t, 'x', 'mesh'), /invalid track kind/);
  A.throws(() => track(t, 'bad id', 'event'), /invalid track ID/);
  A.throws(() => track(t, 'x', 'event', { extra: 1 }), /unexpected field/);
  t = T.updateTrack(t, 'fx', { allowOverlap: true });
  A.equal(byId(t, 'fx').allowOverlap, true);
  A.throws(() => T.updateTrack(t, 'fx', { kind: 'event' }), /unexpected field/);
  A.throws(() => T.updateTrack(t, 'nope', { allowOverlap: true }), /unknown track/);
  t = T.removeTrack(t, 'ev');
  A.deepEqual(t.tracks.map(x => x.id), ['bg', 'fx']);
  A.throws(() => T.removeTrack(t, 'ev'), /unknown track/);
  let full = tl();
  for (let i = 0; i < T.LIMITS.tracks; i++) full = track(full, 't' + i, 'background');
  A.throws(() => track(full, 'overflow', 'background'), /track budget/);
});

test('clip lifecycle normalizes typed clips, keeps IDs stable and sorts by start', () => {
  let t = track(tl(), 'fx', 'fx-instance');
  t = T.addClip(t, 'fx', fxClip());
  A.equal(t.revision, 2);
  A.deepEqual(clipById(t, 'fx-a'), {
    id: 'fx-a', kind: 'fx-instance', start: 2, end: 6, endBehavior: 'hold',
    fxRef: 'preset:fire', offset: 0, speed: 1, loop: false
  });
  A.ok(Object.isFrozen(clipById(t, 'fx-a')));
  const once = t;
  t = T.addClip(t, 'fx', { id: 'fx-b', start: 6, end: 9, fxRef: 'preset:smoke', offset: 0.5, speed: 2, loop: true });
  A.deepEqual(byId(t, 'fx').clips.map(x => x.id), ['fx-a', 'fx-b']);
  A.equal(once.tracks[0].clips.length, 1, 'previous timeline value is untouched');
  t = T.updateClip(t, 'fx-b', { start: 7, end: 10, offset: 1 });
  const b = clipById(t, 'fx-b');
  A.equal(b.start, 7);
  A.equal(b.end, 10);
  A.equal(b.offset, 1);
  A.throws(() => T.updateClip(t, 'fx-b', { id: 'renamed' }), /unexpected field/);
  A.throws(() => T.updateClip(t, 'fx-b', { kind: 'spine-instance' }), /unexpected field/);
  A.throws(() => T.updateClip(t, 'ghost', { start: 0 }), /unknown clip/);
  t = T.removeClip(t, 'fx-a');
  A.deepEqual(byId(t, 'fx').clips.map(x => x.id), ['fx-b']);
  A.throws(() => T.removeClip(t, 'fx-a'), /unknown clip/);
  const mixed = track(t, 'sp', 'spine-instance');
  A.throws(() => T.addClip(mixed, 'sp', { id: 'fx-b', start: 0, end: 1, spineRef: 'hero.json' }), /duplicate clip ID/);
  A.throws(() => T.addClip(mixed, 'nope', { id: 'x', start: 0, end: 1, spineRef: 'hero.json' }), /unknown track/);
});

test('overlapping clips are rejected per track unless allowOverlap is explicit', () => {
  let t = track(tl(), 'fx', 'fx-instance');
  t = T.addClip(t, 'fx', { id: 'a', start: 0, end: 2, fxRef: 'preset:fire' });
  A.throws(() => T.addClip(t, 'fx', { id: 'b', start: 1, end: 3, fxRef: 'preset:fire' }), /overlapping clips/);
  A.throws(() => T.addClip(t, 'fx', { id: 'b', start: 0.5, end: 1, fxRef: 'preset:fire' }), /overlapping clips/);
  t = T.addClip(t, 'fx', { id: 'b', start: 2, end: 4, fxRef: 'preset:fire' });
  A.throws(() => T.updateClip(t, 'b', { start: 1.5 }), /overlapping clips/);
  let o = track(tl(), 'fx', 'fx-instance', { allowOverlap: true });
  o = T.addClip(o, 'fx', { id: 'a', start: 0, end: 2, fxRef: 'preset:fire' });
  o = T.addClip(o, 'fx', { id: 'b', start: 1, end: 3, fxRef: 'preset:fire' });
  A.equal(byId(o, 'fx').clips.length, 2);
  A.throws(() => T.updateTrack(o, 'fx', { allowOverlap: false }), /overlapping clips/);
  let e = track(tl(), 'ev', 'event');
  e = T.addClip(e, 'ev', { id: 'e1', start: 1, end: 1, name: 'hit' });
  e = T.addClip(e, 'ev', { id: 'e2', start: 1, end: 1, name: 'boom' });
  A.equal(byId(e, 'ev').clips.length, 2, 'point markers at the same time do not overlap');
});

test('clip validation is strict about kinds, ranges, duration and typed options', () => {
  const t = track(tl(), 'fx', 'fx-instance');
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: -1, end: 1, fxRef: 'x' }), /FX-SCENE/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 11, fxRef: 'x' }), /beyond timeline duration/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 2, end: 2, fxRef: 'x' }), /duration must be positive/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 3, end: 2, fxRef: 'x' }), /end before start/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1 }), /FX-SCENE/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', endBehavior: 'stop' }), /invalid end behavior/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', speed: 0 }), /FX-SCENE/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', speed: -1 }), /FX-SCENE/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', offset: -1 }), /FX-SCENE/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', loop: 'yes' }), /FX-SCENE/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', unknown: 1 }), /unexpected field/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', nextClipId: 'b' }), /nextClipId requires follow-connection/);
  A.throws(() => T.addClip(t, 'fx', { id: 'a', start: 0, end: 1, fxRef: 'x', kind: 'spine-instance' }), /does not match track kind/);
  const b = track(tl(), 'bg', 'background');
  A.throws(() => T.addClip(b, 'bg', { id: 'a', start: 0, end: 1, assetRef: 'bg.png', endBehavior: 'loop' }), /end behavior must be hold/);
  A.throws(() => T.addClip(b, 'bg', { id: 'a', start: 0, end: 1, assetRef: 'bg.png', speed: 2 }), /unexpected field/);
  const e = track(tl(), 'ev', 'event');
  A.throws(() => T.addClip(e, 'ev', { id: 'a', start: 1, end: 2, name: 'x' }), /must be a point/);
  A.throws(() => T.addClip(e, 'ev', { id: 'a', start: 1, end: 1, name: 'x', speed: 2 }), /unexpected field/);
  A.throws(() => T.addClip(e, 'ev', { id: 'a', start: 1, end: 1, name: '' }), /FX-SCENE/);
  A.throws(() => T.addClip(e, 'ev', { id: 'a', start: 1, end: 1, name: 'x', endBehavior: 'loop' }), /end behavior must be hold/);
});

test('mapTime is exact at t=0, clip start/end, with offset and speed != 1', () => {
  const clip = { id: 'fx-a', kind: 'fx-instance', start: 2, end: 6, endBehavior: 'hold', fxRef: 'x', offset: 0.5, speed: 2, loop: false };
  A.deepEqual(T.mapTime(0, clip), {
    clipId: 'fx-a', kind: 'fx-instance', active: false, localTime: 0.5, tSource: 0.5, loopIteration: 0, endBehavior: 'hold'
  });
  const atStart = T.mapTime(2, clip);
  A.equal(atStart.active, true);
  A.equal(atStart.localTime, 0.5, 'offset is the source time at the clip start');
  A.equal(atStart.tSource, 0.5);
  const mid = T.mapTime(3, clip);
  A.equal(mid.localTime, 2.5);
  A.equal(mid.tSource, 2.5, '(3-2)*2 + 0.5');
  const atEnd = T.mapTime(6, clip);
  A.equal(atEnd.active, false);
  A.equal(atEnd.tSource, 8.5, 'hold freezes at the covered span end');
  A.equal(T.mapTime(7, clip).tSource, 8.5, 'hold stays frozen after the end');
  const half = { ...clip, id: 'fx-half', speed: 0.5, offset: 1 };
  A.equal(T.mapTime(4, half).tSource, 2, '(4-2)*0.5 + 1');
  A.equal(T.mapTime(6, half).tSource, 3);
});

test('mapTime loop wraps on the clip span and counts iterations', () => {
  const loop = { id: 'fx-loop', kind: 'fx-instance', start: 2, end: 6, endBehavior: 'loop', fxRef: 'x', offset: 0.5, speed: 2, loop: true };
  const atStart = T.mapTime(2, loop);
  A.equal(atStart.tSource, 0.5);
  A.equal(atStart.loopIteration, 0);
  A.equal(T.mapTime(4, loop).tSource, 4.5, 'half a pass is unwrapped');
  const atEnd = T.mapTime(6, loop);
  A.equal(atEnd.tSource, 0.5, 'exact end of a loop is the loop start');
  A.equal(atEnd.loopIteration, 1);
  const later = T.mapTime(10, loop);
  A.equal(later.tSource, 0.5);
  A.equal(later.loopIteration, 2);
  const heldLoop = { ...loop, endBehavior: 'hold' };
  A.equal(T.mapTime(6, heldLoop).tSource, 8.5, 'hold overrides the wrap at the end');
  const within = { ...loop, loop: false, endBehavior: 'hold' };
  A.equal(T.mapTime(4, within).tSource, 4.5);
  A.equal(T.mapTime(4, within).loopIteration, 0);
  A.throws(() => T.mapTime(-1, loop), /FX-SCENE/);
  A.throws(() => T.mapTime(0, null), /FX-SCENE/);
  A.throws(() => T.mapTime(0, { ...loop, kind: 'mesh' }), /invalid clip kind/);
  A.throws(() => T.mapTime(0, { ...loop, start: 3, end: 2 }), /end before start/);
});

test('mapTime follows connections linearly past the clip end', () => {
  const fc = { id: 'fx-fc', kind: 'fx-instance', start: 2, end: 6, endBehavior: 'follow-connection', nextClipId: 'fx-next', fxRef: 'x', offset: 0.5, speed: 2, loop: false };
  A.equal(T.mapTime(6, fc).tSource, 8.5);
  A.equal(T.mapTime(7, fc).tSource, 10.5, 'follow-connection keeps the source clock running');
  A.equal(T.mapTime(7, fc).loopIteration, 0);
});

test('sampleTimeline returns every active clip once in deterministic track order', () => {
  let t = tl();
  t = track(t, 'sp', 'spine-instance');
  t = track(t, 'fx', 'fx-instance');
  t = track(t, 'bg', 'background');
  t = T.addClip(t, 'bg', { id: 'bg1', start: 0, end: 10, assetRef: 'bg/arena.png' });
  t = T.addClip(t, 'fx', { id: 'fx1', start: 2, end: 6, fxRef: 'preset:fire', offset: 1, speed: 2 });
  t = T.addClip(t, 'sp', { id: 'sp1', start: 2, end: 6, spineRef: 'hero.json', offset: 0.25, speed: 0.5 });
  t = T.addClip(t, 'fx', { id: 'fx2', start: 6, end: 8, fxRef: 'preset:smoke' });
  const at2 = T.sampleTimeline(t, 2);
  A.deepEqual(at2.map(e => e.clipId), ['bg1', 'fx1', 'sp1'], 'track ID order: bg, fx, sp');
  const fx1 = at2.find(e => e.clipId === 'fx1');
  A.equal(fx1.domain, 'fx');
  A.equal(fx1.tSource, 1, 't_fx is the mapped source time');
  A.equal(fx1.trackId, 'fx');
  A.equal(fx1.sourceRef, 'preset:fire');
  const sp1 = at2.find(e => e.clipId === 'sp1');
  A.equal(sp1.domain, 'spine');
  A.equal(sp1.tSource, 0.25, 't_spine is the mapped source time');
  A.deepEqual(T.sampleTimeline(t, 6).map(e => e.clipId), ['bg1', 'fx2'], 'clip end is exclusive');
  A.deepEqual(T.sampleTimeline(t, 0).map(e => e.clipId), ['bg1']);
  A.deepEqual(T.sampleTimeline(t, 10).map(e => e.clipId), []);
  A.ok(Object.isFrozen(at2) && at2.every(Object.isFrozen));
  A.throws(() => T.sampleTimeline(t, -1), /FX-SCENE/);
  A.throws(() => T.sampleTimeline(t, 11), /FX-SCENE/);
});

test('eventsBetween is half-open (from, to] and ordered by time, track then clip ID', () => {
  let t = tl();
  t = track(t, 'ev-b', 'event');
  t = track(t, 'ev-a', 'event');
  t = T.addClip(t, 'ev-b', { id: 'z', start: 2, end: 2, name: 'hit' });
  t = T.addClip(t, 'ev-b', { id: 'a', start: 2, end: 2, name: 'boom' });
  t = T.addClip(t, 'ev-a', { id: 'm', start: 1, end: 1, name: 'start' });
  t = T.addClip(t, 'ev-a', { id: 'n', start: 2, end: 2, name: 'alpha' });
  const evs = T.eventsBetween(t, 1, 2);
  A.deepEqual(evs.map(e => e.name), ['alpha', 'boom', 'hit'], 'marker at from is excluded, at to is included');
  A.deepEqual(evs.map(e => e.order), [0, 1, 2]);
  A.deepEqual(evs.map(e => e.trackId), ['ev-a', 'ev-b', 'ev-b']);
  A.deepEqual(T.eventsBetween(t, 0, 1).map(e => e.name), ['start']);
  A.deepEqual(T.eventsBetween(t, 2, 2), []);
  A.ok(Object.isFrozen(evs) && evs.every(Object.isFrozen));
  A.throws(() => T.eventsBetween(t, 2, 1), /must be ordered/);
  A.throws(() => T.eventsBetween(t, 0, 11), /FX-SCENE/);
});

test('serialization is deterministic, canonical and round-trips exactly', () => {
  const build = () => {
    let t = tl({ timelineId: 'demo' });
    t = track(t, 'fx', 'fx-instance');
    t = track(t, 'bg', 'background');
    t = track(t, 'ev', 'event');
    t = T.addClip(t, 'fx', { id: 'fire', start: 1, end: 4, fxRef: 'preset:fire', offset: 0.5, speed: 2, loop: true, endBehavior: 'loop' });
    t = T.addClip(t, 'bg', { id: 'sky', start: 0, end: 10, assetRef: 'bg/sky.png' });
    t = T.addClip(t, 'ev', { id: 'hit', start: 2, end: 2, name: 'hit' });
    return t;
  };
  const a = build(), b = build();
  const sa = T.serializeTimeline(a);
  A.equal(sa, T.serializeTimeline(b), 'same authored input is byte-identical');
  const parsed = JSON.parse(sa);
  A.equal(parsed.schemaVersion, 1);
  A.deepEqual(Object.keys(parsed), [...Object.keys(parsed)].sort(), 'top-level keys are stable');
  A.deepEqual(parsed.tracks.map(x => x.id), ['bg', 'ev', 'fx']);
  A.deepEqual(Object.keys(parsed.tracks[2].clips[0]), [...Object.keys(parsed.tracks[2].clips[0])].sort(), 'clip keys are stable');
  const round = T.deserializeTimeline(sa);
  A.deepEqual(round, a);
  A.equal(T.serializeTimeline(round), sa);
  A.throws(() => T.deserializeTimeline(JSON.stringify({ ...parsed, schemaVersion: 2 })), /unsupported schema version/);
  A.throws(() => T.deserializeTimeline('{'), /invalid JSON/);
  A.throws(() => T.deserializeTimeline({}), /JSON text/);
  A.throws(() => T.deserializeTimeline(JSON.stringify({ ...parsed, extra: 1 })), /unexpected field/);
  const dup = JSON.parse(sa);
  dup.tracks[2].clips.push({ ...dup.tracks[2].clips[0] });
  A.throws(() => T.deserializeTimeline(JSON.stringify(dup)), /duplicate clip ID/);
  const overlap = JSON.parse(sa);
  overlap.tracks[2].clips.push({ ...overlap.tracks[2].clips[0], id: 'other', start: 2, end: 3 });
  A.throws(() => T.deserializeTimeline(JSON.stringify(overlap)), /overlapping clips/);
  const bad = JSON.parse(sa);
  bad.tracks[0].clips[0].kind = 'event';
  A.throws(() => T.deserializeTimeline(JSON.stringify(bad)), /does not match track kind/);
  const missing = JSON.parse(sa);
  delete missing.tracks[1].clips[0].endBehavior;
  A.throws(() => T.deserializeTimeline(JSON.stringify(missing)), /missing endBehavior/);
});

test('serialization is canonical regardless of track and clip insertion order', () => {
  const make = order => {
    let t = tl({ timelineId: 'same' });
    for (const [id, kind] of order) t = track(t, id, kind);
    for (const [trackId, id, start, end] of [['fx', 'fire', 1, 4], ['bg', 'sky', 0, 10], ['ev', 'hit', 2, 2]]) {
      t = T.addClip(t, trackId, id === 'sky' ? { id, start, end, assetRef: 'bg.png' } : id === 'hit' ? { id, start, end, name: 'hit' } : { id, start, end, fxRef: 'preset:fire' });
    }
    return t;
  };
  const a = make([['fx', 'fx-instance'], ['bg', 'background'], ['ev', 'event']]);
  const b = make([['ev', 'event'], ['bg', 'background'], ['fx', 'fx-instance']]);
  A.equal(T.serializeTimeline(a), T.serializeTimeline(b));
});

test('follow-connection references are validated, stable and protected from removal', () => {
  let t = track(tl(), 'fx', 'fx-instance');
  t = T.addClip(t, 'fx', { id: 'a', start: 0, end: 2, fxRef: 'x', endBehavior: 'follow-connection' });
  t = T.addClip(t, 'fx', { id: 'b', start: 2, end: 4, fxRef: 'x' });
  t = T.updateClip(t, 'a', { nextClipId: 'b' });
  A.equal(clipById(t, 'a').nextClipId, 'b');
  A.throws(() => T.updateClip(t, 'a', { nextClipId: 'ghost' }), /unknown next clip/);
  A.throws(() => T.updateClip(t, 'a', { nextClipId: 'a' }), /cannot connect to itself/);
  A.throws(() => T.removeClip(t, 'b'), /referenced by a/);
  t = T.updateClip(t, 'a', { nextClipId: null, endBehavior: 'hold' });
  A.equal('nextClipId' in clipById(t, 'a'), false);
  t = T.removeClip(t, 'b');
  A.deepEqual(byId(t, 'fx').clips.map(x => x.id), ['a']);
  let o = track(tl(), 'fx', 'fx-instance', { allowOverlap: true });
  o = T.addClip(o, 'fx', { id: 'a', start: 0, end: 4, fxRef: 'x', endBehavior: 'follow-connection' });
  o = T.addClip(o, 'fx', { id: 'b', start: 2, end: 6, fxRef: 'x' });
  A.throws(() => T.updateClip(o, 'a', { nextClipId: 'b' }), /must start at or after/);
});

test('frameAt and timeAtFrame use the authored fps and stay inside the duration', () => {
  const t = T.createTimeline({ durationSeconds: 2, fps: 30 });
  A.equal(T.frameAt(t, 0), 0);
  A.equal(T.frameAt(t, 1 / 30), 1);
  A.equal(T.frameAt(t, 2), 60);
  A.equal(T.timeAtFrame(t, 45), 1.5);
  A.equal(T.timeAtFrame(t, 60), 2);
  A.throws(() => T.frameAt(t, -1), /FX-SCENE/);
  A.throws(() => T.frameAt(t, 2.1), /FX-SCENE/);
  A.throws(() => T.timeAtFrame(t, 61), /FX-SCENE/);
  A.throws(() => T.timeAtFrame(t, 1.5), /FX-SCENE/);
});

test('background and event mapping stay explicit and never invent a source clock', () => {
  let t = track(tl(), 'bg', 'background');
  t = T.addClip(t, 'bg', { id: 'sky', start: 2, end: 4, assetRef: 'bg/sky.png' });
  const bg = clipById(t, 'sky');
  A.equal(T.mapTime(1, bg).active, false);
  A.equal(T.mapTime(3, bg).tSource, 1);
  A.equal(T.mapTime(4, bg).tSource, 2, 'background holds the exposure span');
  let e = track(tl(), 'ev', 'event');
  e = T.addClip(e, 'ev', { id: 'hit', start: 3, end: 3, name: 'hit' });
  const ev = clipById(e, 'hit');
  A.equal(T.mapTime(3, ev).active, true);
  A.equal(T.mapTime(3, ev).tSource, 3);
  A.equal(T.mapTime(4, ev).active, false);
  A.deepEqual(T.sampleTimeline(e, 3), [], 'event markers are queried through eventsBetween, not sampled as clips');
});
