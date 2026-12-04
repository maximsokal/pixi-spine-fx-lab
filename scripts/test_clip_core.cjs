'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const C = require('../assets/template/src/clip-core.js');

const CLIP_KEYS = ['schemaVersion', 'sourceKind', 'id', 'frames', 'frameCount', 'fps', 'frameDuration', 'duration', 'loop', 'action', 'direction', 'tags', 'events'];
const clip = (extra = {}) => C.defineClip({ id: 'flame-idle', frames: [0, 1, 2], fps: 30, loop: true, ...extra });
const indexes = (c, from, to, step = 1 / 30, options) => {
  const out = [];
  for (let t = from; t <= to + 1e-12; t += step) out.push(C.sampleClip(c, t, options).index);
  return out;
};

test('defineClip resolves indexes and inclusive ranges into a frozen ordered frame list', () => {
  const c = C.defineClip({ id: 'walk-east', frames: [0, { start: 2, end: 4 }], fps: 12, loop: true, sourceFrameCount: 5, action: 'walk', direction: 'pingpong', tags: ['ground', 'east'] });
  A.deepEqual(c.frames, [0, 2, 3, 4]);
  A.equal(c.frameCount, 4);
  A.equal(c.fps, 12);
  A.equal(c.frameDuration, 1 / 12);
  A.equal(c.duration, 4 / 12);
  A.equal(c.sourceKind, 'sheet-clip');
  A.equal(c.schemaVersion, 1);
  A.equal(c.action, 'walk');
  A.equal(c.direction, 'pingpong');
  A.deepEqual(c.tags, ['ground', 'east']);
  A.deepEqual(c.events, []);
  A.deepEqual(Object.keys(c).sort(), [...CLIP_KEYS].sort());
  A.ok(Object.isFrozen(c) && Object.isFrozen(c.frames) && Object.isFrozen(c.tags) && Object.isFrozen(c.events));
  const defaults = clip();
  A.equal(defaults.action, null);
  A.equal(defaults.direction, 'forward');
  A.deepEqual(defaults.tags, []);
});

test('defineClip rejects malformed frame lists, duplicates and out-of-range indexes', () => {
  A.throws(() => C.defineClip({ id: 'x', frames: [], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [0, 0], fps: 30, loop: true }), /duplicate frame/);
  A.throws(() => C.defineClip({ id: 'x', frames: [1, { start: 0, end: 2 }], fps: 30, loop: true }), /duplicate frame/);
  A.throws(() => C.defineClip({ id: 'x', frames: [-1], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [1.5], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [3600], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [3], fps: 30, loop: true, sourceFrameCount: 3 }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [{ start: 2, end: 1 }], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [{ start: 0 }], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: ['0'], fps: 30, loop: true }), /FX-CLIP/);
  A.throws(() => C.defineClip({ id: 'x', frames: [0], fps: 30, loop: true, sourceFrameCount: 0 }), /FX-CLIP/);
  A.throws(() => C.defineClip(), /FX-CLIP/);
});

test('defineClip enforces strict typed metadata and rejects anchor or skeleton overrides', () => {
  A.throws(() => clip({ fps: 0 }), /FX-CLIP/);
  A.throws(() => clip({ fps: 121 }), /FX-CLIP/);
  A.throws(() => clip({ fps: 30.5 }), /FX-CLIP/);
  A.throws(() => clip({ loop: 'yes' }), /FX-CLIP/);
  A.throws(() => clip({ id: '' }), /FX-CLIP/);
  A.throws(() => clip({ id: 'bad id' }), /FX-CLIP/);
  A.throws(() => clip({ direction: 'sideways' }), /FX-CLIP/);
  A.throws(() => clip({ action: 42 }), /FX-CLIP/);
  A.throws(() => clip({ tags: ['a', 'a'] }), /duplicate tag/);
  A.throws(() => clip({ tags: Array.from({ length: 17 }, (_, i) => 't' + i) }), /FX-CLIP/);
  for (const key of ['bone', 'slot', 'anchor', 'sourceKind', 'skeleton']) A.throws(() => clip({ [key]: 'root' }), /unexpected field/);
});

test('clip events are validated, sorted and stored in firing order', () => {
  const c = clip({ events: [{ frame: 2, name: 'b' }, { frame: 0, name: 'z' }, { frame: 0, name: 'a' }] });
  A.deepEqual(c.events.map(e => `${e.frame}:${e.name}`), ['0:a', '0:z', '2:b']);
  A.ok(Object.isFrozen(c.events) && c.events.every(Object.isFrozen));
  A.throws(() => clip({ events: [{ frame: 0, name: 'a' }, { frame: 0, name: 'a' }] }), /duplicate event/);
  A.throws(() => clip({ events: [{ frame: 3, name: 'a' }] }), /FX-CLIP/);
  A.throws(() => clip({ events: [{ frame: 0, name: '' }] }), /FX-CLIP/);
  A.throws(() => clip({ events: [{ frame: 0, name: 'a', payload: 1 }] }), /unexpected fields/);
  A.throws(() => clip({ events: [{ name: 'a' }] }), /FX-CLIP/);
});

test('sampleClip maps t=0, one frame and the exact end with documented loop semantics', () => {
  const c = clip(), d = c.duration;
  A.equal(C.sampleClip(c, 0).index, 0);
  A.equal(C.sampleClip(c, 1 / 30).index, 1);
  A.equal(C.sampleClip(c, d - 1e-9).index, 2);
  A.equal(C.sampleClip(c, d).index, 0, 'exact end of a loop is the loop start');
  A.equal(C.sampleClip(c, d + 1 / 30).index, 1);
  A.equal(C.sampleClip(c, d).iteration, 1);
  const once = clip({ loop: false });
  A.equal(C.sampleClip(once, once.duration).index, 2, 'non-loop exact end is the last frame');
  A.equal(C.sampleClip(once, once.duration + 5).index, 2, 'non-loop clamps after the end');
  A.throws(() => C.sampleClip(c, -1), /FX-CLIP/);
  A.throws(() => C.sampleClip(c, NaN), /FX-CLIP/);
  A.throws(() => C.sampleClip({}, 0), /FX-CLIP/);
});

test('sampleClip wraps loops and reports the iteration without wall time', () => {
  const c = clip();
  A.deepEqual(indexes(c, 0, 6 / 30).slice(0, 7), [0, 1, 2, 0, 1, 2, 0]);
  A.equal(C.sampleClip(c, c.duration * 2 + 1 / 30).index, 1);
  A.equal(C.sampleClip(c, c.duration * 2 + 1 / 30).iteration, 2);
  A.equal(C.sampleClip(c, 0).iteration, 0);
});

test('reverse mirrors the sequence and clamps without loop', () => {
  const c = clip({ direction: 'reverse' });
  A.deepEqual(indexes(c, 0, 4 / 30), [2, 1, 0, 2, 1]);
  A.equal(C.sampleClip(c, 3 / 30).index, 2, 'exact loop end returns to the reverse loop start');
  const once = clip({ loop: false, direction: 'reverse' });
  A.equal(C.sampleClip(once, 0).index, 2);
  A.equal(C.sampleClip(once, once.duration).index, 0);
  A.equal(C.sampleClip(clip(), 0, { direction: 'reverse' }).index, 2, 'direction can be overridden per sample');
});

test('pingpong avoids duplicate endpoints and degrades to forward without loop', () => {
  const c = clip({ direction: 'pingpong' });
  A.deepEqual(indexes(c, 0, 8 / 30), [0, 1, 2, 1, 0, 1, 2, 1, 0]);
  const two = clip({ frames: [0, 1], direction: 'pingpong' });
  A.deepEqual(indexes(two, 0, 4 / 30), [0, 1, 0, 1, 0]);
  const one = clip({ frames: [7], direction: 'pingpong' });
  A.deepEqual([0, 1, 2].map(i => C.sampleClip(one, i / 30).frame), [7, 7, 7]);
  const once = clip({ loop: false, direction: 'pingpong' });
  A.deepEqual(indexes(once, 0, 4 / 30), [0, 1, 2, 2, 2]);
});

test('controlled interpolation returns frameA, frameB and alpha while discrete mode frame-swaps', () => {
  const c = clip();
  const mid = C.sampleClip(c, 1.5 / 30, { interpolate: true });
  A.equal(mid.mode, 'interpolate');
  A.equal(mid.frameA, 1); A.equal(mid.frameB, 2); A.equal(mid.alpha, 0.5);
  const wrap = C.sampleClip(c, 2.5 / 30, { interpolate: true });
  A.equal(wrap.frameA, 2); A.equal(wrap.frameB, 0); A.equal(wrap.alpha, 0.5);
  const rev = C.sampleClip(c, 0.5 / 30, { interpolate: true, direction: 'reverse' });
  A.equal(rev.frameA, 2); A.equal(rev.frameB, 1); A.equal(rev.alpha, 0.5);
  const exact = C.sampleClip(c, 1 / 30, { interpolate: true });
  A.equal(exact.alpha, 0); A.equal(exact.frameA, 1); A.equal(exact.frameB, 2);
  const end = C.sampleClip(c, c.duration, { interpolate: true });
  A.equal(end.frameA, 0); A.equal(end.frameB, 1); A.equal(end.alpha, 0);
  const discrete = C.sampleClip(c, 1.5 / 30);
  A.equal(discrete.mode, 'discrete');
  A.equal(discrete.frame, 1);
  A.equal(discrete.frameA, undefined);
  A.equal(discrete.alpha, undefined);
  A.throws(() => C.sampleClip(c, 0, { interpolate: 'yes' }), /FX-CLIP/);
  A.throws(() => C.sampleClip(c, 0, { easing: true }), /unexpected field/);
});

test('eventsBetween fires bound events in step order across loop wraps and reverse', () => {
  const c = clip({ fps: 10, events: [{ frame: 1, name: 'mid' }] });
  const first = C.eventsBetween(c, 0, 0.15);
  A.deepEqual(first.map(e => [e.step, e.index, e.name]), [[1, 1, 'mid']]);
  A.equal(first[0].time, 0.1);
  A.equal(first[0].frame, 1);
  const wrapped = C.eventsBetween(c, 0, 0.45);
  A.deepEqual(wrapped.map(e => e.step), [1, 4]);
  const seam = clip({ fps: 10, events: [{ frame: 0, name: 'seam' }] });
  A.deepEqual(C.eventsBetween(seam, 0, 0.299), [], 'frame 0 does not re-fire inside the first pass');
  A.deepEqual(C.eventsBetween(seam, 0, 0.3).map(e => e.step), [3], 'frame 0 fires on the wrap only');
  const rev = clip({ fps: 10, direction: 'reverse', events: [{ frame: 1, name: 'mid' }] });
  A.deepEqual(C.eventsBetween(rev, 0, 0.2).map(e => e.step), [1]);
  A.throws(() => C.eventsBetween(c, 0.2, 0.1), /FX-CLIP/);
  A.throws(() => C.eventsBetween(c, -1, 0.1), /FX-CLIP/);
});

test('sampling is deterministic for the same time regardless of step size or call order', () => {
  const c = clip({ direction: 'pingpong' });
  for (let i = 0; i <= 240; i++) {
    const direct = i / 120, accumulated = Array.from({ length: i }, () => 1 / 120).reduce((a, b) => a + b, 0);
    const pick = s => ({ frame: s.frame, index: s.index, step: s.step });
    A.deepEqual(pick(C.sampleClip(c, direct)), pick(C.sampleClip(c, accumulated)));
    A.deepEqual(C.sampleClip(c, direct), C.sampleClip(c, direct));
  }
});

test('provenance distinguishes sheet clips from Spine skeletal animation and procedural FX', () => {
  const c = clip();
  A.equal(c.sourceKind, 'sheet-clip');
  A.equal(C.describeSourceKind('sheet-clip').animatedBy, 'frame-swap');
  A.equal(C.describeSourceKind('spine-skeletal').animatedBy, 'skeleton');
  A.equal(C.describeSourceKind('procedural-fx').animatedBy, 'procedural');
  A.notEqual(C.describeSourceKind('sheet-clip').clock, C.describeSourceKind('spine-skeletal').clock);
  A.ok(Object.isFrozen(C.describeSourceKind('sheet-clip')));
  A.throws(() => C.describeSourceKind('gif-encoder'), /FX-CLIP/);
  for (const key of ['bone', 'slot', 'anchor', 'attachment']) A.equal(Object.hasOwn(c, key), false, 'clips carry no invented anchor metadata');
});

test('createClipPlayer keeps pause/resume in caller state, never wall time', () => {
  const c = clip();
  const player = C.createClipPlayer(c);
  A.deepEqual({ ...player.state }, { time: 0, direction: 'forward', playing: false });
  player.advance(0.1);
  A.equal(player.state.time, 0, 'paused players do not advance');
  player.play();
  player.advance(0.1);
  A.equal(player.state.time, 0.1);
  A.equal(player.sample().index, 0);
  player.pause();
  player.advance(0.1);
  A.equal(player.state.time, 0.1, 'pause freezes the stored time');
  A.equal(player.sample().index, 0);
  player.seek(1 / 30);
  A.equal(player.sample().index, 1);
  player.play('reverse');
  A.equal(player.sample().index, 1);
  A.equal(player.state.direction, 'reverse');
  A.throws(() => player.seek(-1), /FX-CLIP/);
  A.throws(() => player.play('sideways'), /FX-CLIP/);
  A.throws(() => player.advance(-1), /FX-CLIP/);
});
