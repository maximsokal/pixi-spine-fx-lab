'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const S = require('../assets/template/src/scene-core.js');
const T = require('../assets/template/src/scene-timeline.js');
const P = require('../assets/template/src/scene-preview.js');
const E = require('../assets/template/src/scene-events.js');

const SCENE = 'scene-1';
const REV = 'rev-7';

function timeline() {
  let t = T.createTimeline({ durationSeconds: 10, fps: 60 });
  t = T.addTrack(t, { id: 'ev', kind: 'event' });
  t = T.addClip(t, 'ev', { id: 'start', start: 0, end: 0, name: 'start' });
  t = T.addClip(t, 'ev', { id: 'hit', start: 2, end: 2, name: 'hit' });
  t = T.addClip(t, 'ev', { id: 'zap', start: 2, end: 2, name: 'zap' });
  t = T.addClip(t, 'ev', { id: 'boom', start: 5, end: 5, name: 'boom' });
  t = T.addClip(t, 'ev', { id: 'end', start: 10, end: 10, name: 'end' });
  return t;
}
function registry() {
  let r = E.createRegistry();
  r = E.registerEvent(r, { name: 'start', action: 'set_scene_state', stateRef: 'intro' });
  r = E.registerEvent(r, { name: 'hit', action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a', seed: 7 });
  r = E.registerEvent(r, { name: 'zap', action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-b', seed: 9 });
  r = E.registerEvent(r, { name: 'boom', action: 'play_fx', fxPresetRef: 'preset:boom', emitterInstanceId: 'boom-a' });
  r = E.registerEvent(r, { name: 'end', action: 'stop_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a' });
  return r;
}
const dispatcher = (over = {}) => E.createDispatcher({
  timeline: timeline(), registry: registry(), sceneId: SCENE, sourceRevision: REV, ...over
});
const names = receipts => receipts.map(r => r.eventName);

test('createRegistry and registerEvent build frozen, typed, deterministic event data', () => {
  const r = E.createRegistry();
  A.equal(r.schemaVersion, 1);
  A.equal(r.revision, 0);
  A.deepEqual(r.events, []);
  A.match(r.registryId, /^reg-[0-9a-f]{8}$/);
  A.equal(r.provenance.generator, 'FxSceneEvents');
  A.equal(r.provenance.format, 'scene-event-registry');
  A.ok(Object.isFrozen(r) && Object.isFrozen(r.events) && Object.isFrozen(r.provenance));
  A.equal(E.createRegistry().registryId, r.registryId, 'same input produces the same registry ID');
  A.equal(E.createRegistry({ registryId: 'boss-events' }).registryId, 'boss-events');

  const once = r;
  const r1 = E.registerEvent(r, { name: 'burst', action: 'play_fx', fxPresetRef: 'preset:fire' });
  A.equal(r1.revision, 1);
  A.equal(once.events.length, 0, 'the previous registry value is untouched');
  A.deepEqual(r1.events[0], {
    name: 'burst', action: 'play_fx', fxPresetRef: 'preset:fire',
    oneShotPolicy: 'once-per-epoch', permission: 'preview', sideEffects: ['fx.play']
  });
  A.ok(Object.isFrozen(r1.events[0]) && Object.isFrozen(r1.events[0].sideEffects));

  let r2 = E.registerEvent(r1, {
    name: 'seek-fire', action: 'seek_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a',
    seekTime: 1.5, oneShotPolicy: 'repeat', permission: 'approved', anchor: { type: 'bone', name: 'root' }
  });
  A.equal(r2.events.find(e => e.name === 'seek-fire').seekTime, 1.5);
  A.deepEqual(r2.events.map(e => e.name), ['burst', 'seek-fire'], 'events stay sorted by name');
  A.deepEqual(r2.events.find(e => e.name === 'seek-fire').sideEffects, ['fx.seek']);
});

test('registerEvent rejects unknown actions, unsafe names and mistyped parameters', () => {
  let r = E.createRegistry();
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'run_js' }), /invalid event action/);
  A.throws(() => E.registerEvent(r, { name: 'javascript:alert(1)', action: 'play_fx', fxPresetRef: 'p' }), /invalid event name/);
  A.throws(() => E.registerEvent(r, { name: '../evil', action: 'play_fx', fxPresetRef: 'p' }), /invalid event name/);
  A.throws(() => E.registerEvent(r, { name: '', action: 'play_fx', fxPresetRef: 'p' }), /invalid event name/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx' }), /invalid fxPresetRef/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', seekTime: 1 }), /seekTime is only valid/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'stop_fx', fxPresetRef: 'p', seed: 1 }), /seed is only valid/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'seek_fx', fxPresetRef: 'p' }), /invalid seekTime/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'set_scene_state' }), /invalid stateRef/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'follow_connection' }), /invalid nextSceneId/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', oneShotPolicy: 'always' }), /invalid oneShotPolicy/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', permission: 'root' }), /invalid permission/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', seed: -1 }), /invalid seed/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', seed: 1.5 }), /invalid seed/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', anchor: { type: 'bone' } }), /invalid anchor name/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', anchor: { name: 'root', slot: 's' } }), /requires type slot/);
  A.throws(() => E.registerEvent(r, { name: 'x', action: 'play_fx', fxPresetRef: 'p', extra: 1 }), /unexpected field/);
  r = E.registerEvent(r, { name: 'alert', action: 'play_fx', fxPresetRef: 'p' });
  A.throws(() => E.registerEvent(r, { name: 'alert', action: 'stop_fx', fxPresetRef: 'p' }), /duplicate event name/);
  let full = E.createRegistry();
  for (let i = 0; i < E.LIMITS.events; i++) full = E.registerEvent(full, { name: 'e' + i, action: 'play_fx', fxPresetRef: 'p' });
  A.throws(() => E.registerEvent(full, { name: 'overflow', action: 'play_fx', fxPresetRef: 'p' }), /event budget/);
});

test('updateEvent, renameEvent and removeEvent preserve identity rules and revision history', () => {
  let r = registry();
  const before = r.revision;
  r = E.updateEvent(r, 'hit', { action: 'stop_fx', emitterInstanceId: 'torch-c', seed: null });
  A.equal(r.revision, before + 1);
  A.equal(r.events.find(e => e.name === 'hit').action, 'stop_fx');
  A.equal(r.events.find(e => e.name === 'hit').emitterInstanceId, 'torch-c');
  A.equal('seed' in r.events.find(e => e.name === 'hit'), false, 'null clears a stale action field');
  A.throws(() => E.updateEvent(r, 'hit', { name: 'renamed' }), /unexpected field/);
  A.throws(() => E.updateEvent(r, 'ghost', { seed: 1 }), /unknown event name/);
  r = E.renameEvent(r, 'hit', 'hit-2');
  A.equal(r.events.some(e => e.name === 'hit'), false);
  A.equal(r.events.find(e => e.name === 'hit-2').action, 'stop_fx');
  A.throws(() => E.renameEvent(r, 'hit-2', 'zap'), /duplicate event name/);
  A.throws(() => E.renameEvent(r, 'hit-2', 'hit-2'), /duplicate event name/);
  A.throws(() => E.renameEvent(r, 'ghost', 'x'), /unknown event name/);
  r = E.removeEvent(r, 'hit-2');
  A.equal(r.events.some(e => e.name === 'hit-2'), false);
  A.throws(() => E.removeEvent(r, 'hit-2'), /unknown event name/);
});

test('registry serialization is canonical, versioned and round-trips exactly', () => {
  const build = () => {
    let r = E.createRegistry({ registryId: 'demo' });
    r = E.registerEvent(r, { name: 'hit', action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a', seed: 7 });
    r = E.registerEvent(r, { name: 'mode', action: 'set_scene_state', stateRef: 'intro' });
    r = E.registerEvent(r, { name: 'next', action: 'follow_connection', nextSceneId: 'scene-2' });
    return r;
  };
  const a = build(), b = build();
  const sa = E.serializeRegistry(a);
  A.equal(sa, E.serializeRegistry(b), 'same authored input is byte-identical');
  A.equal(sa, E.serializeRegistry(a), 'serialization is stable across calls');
  const parsed = JSON.parse(sa);
  A.equal(parsed.schemaVersion, 1);
  A.deepEqual(Object.keys(parsed), [...Object.keys(parsed)].sort());
  A.deepEqual(parsed.events.map(e => e.name), ['hit', 'mode', 'next']);
  const round = E.deserializeRegistry(sa);
  A.deepEqual(round, a);
  A.equal(E.serializeRegistry(round), sa);
  A.throws(() => E.deserializeRegistry('{'), /invalid JSON/);
  A.throws(() => E.deserializeRegistry({}), /JSON text required/);
  A.throws(() => E.deserializeRegistry(JSON.stringify({ ...parsed, schemaVersion: 2 })), /unsupported schema version/);
  A.throws(() => E.deserializeRegistry(JSON.stringify({ ...parsed, extra: 1 })), /unexpected field/);
  const dup = JSON.parse(sa);
  dup.events.push({ ...dup.events[0] });
  A.throws(() => E.deserializeRegistry(JSON.stringify(dup)), /duplicate event name/);
});

test('resolveBindings produces immutable full bindings with stable typed IDs', () => {
  const r = registry();
  const bindings = E.resolveBindings({ timeline: timeline(), registry: r, sceneId: SCENE, sourceRevision: REV });
  A.equal(bindings.length, 5);
  A.deepEqual(bindings.map(b => b.eventName), ['start', 'hit', 'zap', 'boom', 'end']);
  const hit = bindings.find(b => b.eventName === 'hit');
  A.match(hit.eventId, /^evt-[0-9a-f]{8}$/);
  A.deepEqual(hit, {
    eventId: hit.eventId, sceneId: SCENE, trackId: 'ev', clipId: 'hit', eventName: 'hit',
    triggerTime: 2, sourceRevision: REV, status: 'dispatchable', reason: null,
    action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a',
    anchor: null, oneShotPolicy: 'once-per-epoch', seed: 7,
    sideEffects: ['fx.play'], permission: 'preview'
  });
  A.ok(Object.isFrozen(bindings) && bindings.every(Object.isFrozen));
  A.equal(new Set(bindings.map(b => b.eventId)).size, bindings.length);

  let t = timeline();
  t = T.addClip(t, 'ev', { id: 'ping', start: 7, end: 7, name: 'ping' });
  const withUnknown = E.resolveBindings({ timeline: t, registry: r, sceneId: SCENE, sourceRevision: REV });
  const ping = withUnknown.find(b => b.eventName === 'ping');
  A.equal(ping.status, 'annotation-only');
  A.equal(ping.reason, 'unregistered-event');
  A.equal(ping.action, null);
  A.deepEqual(ping.sideEffects, []);

  const allowed = E.resolveBindings({
    timeline: timeline(), registry: r, sceneId: SCENE, sourceRevision: REV, allowedFxPresets: ['preset:fire']
  });
  A.equal(allowed.find(b => b.eventName === 'boom').status, 'denied');
  A.equal(allowed.find(b => b.eventName === 'boom').reason, 'fx-preset-not-allowed');
  A.equal(allowed.find(b => b.eventName === 'hit').status, 'dispatchable');

  let moved = timeline();
  const before = E.resolveBindings({ timeline: moved, registry: r, sceneId: SCENE, sourceRevision: REV }).find(b => b.eventName === 'hit');
  moved = T.updateClip(moved, 'hit', { start: 4, end: 4 });
  const after = E.resolveBindings({ timeline: moved, registry: r, sceneId: SCENE, sourceRevision: REV }).find(b => b.eventName === 'hit');
  A.equal(after.triggerTime, 4, 'a trimmed clip moves the absolute trigger time');
  A.equal(after.eventId, before.eventId, 'the binding ID follows the clip, not its position');
});

test('dispatchTo uses absolute-time crossings: (previous, now], exact boundary once', () => {
  let d = dispatcher();
  A.equal(d.cursor, 0);
  A.equal(d.epoch, 0);
  A.equal(d.primed, false);
  A.equal(d.enabled, true);
  A.deepEqual(d.fired, []);
  A.equal(d.sequence, 0);
  A.ok(Object.isFrozen(d) && Object.isFrozen(d.bindings));

  let out = E.dispatchTo(d, 0);
  A.deepEqual(names(out.receipts), ['start'], 'a marker at t=0 fires on the first dispatch');
  A.deepEqual(out.annotations, []);
  A.equal(out.receipts[0].status, 'executed');
  A.equal(out.receipts[0].sequence, 0);
  A.equal(out.receipts[0].epoch, 0);
  A.equal(out.receipts[0].triggerTime, 0);
  d = out.state;
  A.equal(d.primed, true);

  out = E.dispatchTo(d, 0);
  A.deepEqual(out.receipts, [], 'dispatching to the same time does not replay');
  d = out.state;

  out = E.dispatchTo(d, 0.5);
  A.deepEqual(out.receipts, []);
  d = out.state;

  out = E.dispatchTo(d, 1.999);
  A.deepEqual(out.receipts, []);
  d = out.state;

  out = E.dispatchTo(d, 2);
  A.deepEqual(names(out.receipts), ['hit', 'zap'], 'same-time markers keep track/clip order');
  A.deepEqual(out.receipts.map(r => r.sequence), [1, 2]);
  d = out.state;

  out = E.dispatchTo(d, 2 + 1 / 60);
  A.deepEqual(out.receipts, [], 'a marker does not fire again on the next frame');
  d = out.state;

  out = E.dispatchTo(d, 10);
  A.deepEqual(names(out.receipts), ['boom', 'end']);
  A.deepEqual(out.conflicts, []);
  A.ok(Object.isFrozen(out) && Object.isFrozen(out.receipts) && Object.isFrozen(out.state));
});

test('dispatch is step-size independent: 60Hz, 1Hz and irregular steps agree', () => {
  const run = step => {
    let d = dispatcher();
    const receipts = [];
    const steps = Math.ceil(10 / step);
    for (let i = 1; i <= steps; i++) {
      const out = E.dispatchTo(d, Math.min(10, i * step));
      d = out.state;
      receipts.push(...out.receipts);
    }
    return receipts.map(r => [r.sequence, r.eventName, r.status, r.triggerTime, r.epoch]);
  };
  const fine = run(1 / 60), coarse = run(1), odd = run(0.37);
  A.deepEqual(fine, coarse);
  A.deepEqual(fine, odd);
  A.equal(fine.length, 5, 'each registered marker fires exactly once');
});

test('backward seek is silent; once-per-epoch suppresses a replay, repeat re-fires', () => {
  let d = dispatcher();
  let out = E.dispatchTo(d, 3);
  d = out.state;
  A.deepEqual(names(out.receipts), ['start', 'hit', 'zap']);
  const before = d.sequence;
  d = E.seekTo(d, 1);
  A.equal(d.sequence, before, 'seek emits no receipts');
  A.equal(d.cursor, 1);
  out = E.dispatchTo(d, 3);
  d = out.state;
  A.deepEqual(names(out.receipts), ['hit', 'zap']);
  A.deepEqual(out.receipts.map(r => r.status), ['suppressed', 'suppressed']);
  A.deepEqual(out.receipts.map(r => r.reason), ['already-fired', 'already-fired']);
  A.equal(out.receipts.filter(r => r.status === 'executed').length, 0);

  let repeat = E.createRegistry();
  repeat = E.registerEvent(repeat, { name: 'start', action: 'set_scene_state', stateRef: 'intro' });
  repeat = E.registerEvent(repeat, { name: 'hit', action: 'play_fx', fxPresetRef: 'preset:fire', oneShotPolicy: 'repeat' });
  repeat = E.registerEvent(repeat, { name: 'zap', action: 'play_fx', fxPresetRef: 'preset:fire', oneShotPolicy: 'repeat' });
  repeat = E.registerEvent(repeat, { name: 'boom', action: 'play_fx', fxPresetRef: 'preset:boom' });
  repeat = E.registerEvent(repeat, { name: 'end', action: 'stop_fx', fxPresetRef: 'preset:fire' });
  let r = E.createDispatcher({ timeline: timeline(), registry: repeat, sceneId: SCENE, sourceRevision: REV });
  r = E.dispatchTo(r, 3).state;
  r = E.seekTo(r, 1);
  out = E.dispatchTo(r, 3);
  A.deepEqual(names(out.receipts), ['hit', 'zap']);
  A.deepEqual(out.receipts.map(x => x.status), ['executed', 'executed']);
});

test('loop epochs fire each marker exactly once per epoch, including t=0 and t=duration', () => {
  let d = dispatcher({ loop: true });
  let out = E.dispatchTo(d, 0);
  A.deepEqual(names(out.receipts), ['start']);
  A.equal(out.receipts[0].epoch, 0);
  d = out.state;

  out = E.dispatchTo(d, 5);
  A.deepEqual(names(out.receipts), ['hit', 'zap', 'boom']);
  d = out.state;

  out = E.dispatchTo(d, 10);
  A.deepEqual(names(out.receipts), ['end'], 'a marker at exactly the duration belongs to the ending epoch');
  A.equal(out.receipts[0].epoch, 0);
  d = out.state;

  out = E.dispatchTo(d, 10.5);
  A.deepEqual(names(out.receipts), ['start'], 'a marker at 0 opens the next epoch exactly once');
  A.equal(out.receipts[0].epoch, 1);
  d = out.state;

  out = E.dispatchTo(d, 10.5);
  A.deepEqual(out.receipts, []);
  d = out.state;

  out = E.dispatchTo(d, 15);
  A.deepEqual(names(out.receipts), ['hit', 'zap', 'boom']);
  A.deepEqual(out.receipts.map(r => r.epoch), [1, 1, 1]);
  d = out.state;

  out = E.dispatchTo(d, 20);
  A.deepEqual(names(out.receipts), ['end']);
  A.equal(out.receipts[0].epoch, 1);
});

test('same-timestamp events keep stable order and report duplicate target conflicts', () => {
  let out = E.dispatchTo(dispatcher(), 2.5);
  A.deepEqual(names(out.receipts), ['start', 'hit', 'zap']);
  A.deepEqual(out.receipts.filter(r => r.triggerTime === 2).map(r => r.emitterInstanceId), ['torch-a', 'torch-b']);
  A.deepEqual(out.conflicts, [], 'distinct emitter ownership is not a conflict');

  let collision = E.createRegistry();
  collision = E.registerEvent(collision, { name: 'hit', action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a' });
  collision = E.registerEvent(collision, { name: 'zap', action: 'stop_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a' });
  out = E.dispatchTo(E.createDispatcher({ timeline: timeline(), registry: collision, sceneId: SCENE, sourceRevision: REV }), 2.5);
  A.deepEqual(names(out.receipts), ['hit', 'zap']);
  A.equal(out.conflicts.length, 1);
  A.equal(out.conflicts[0].code, 'duplicate-target');
  A.deepEqual(out.conflicts[0].eventIds, out.receipts.map(r => r.eventId));
  A.equal(out.conflicts[0].triggerTime, 2);
});

test('unregistered and unknown event names stay annotations and never execute', () => {
  let t = timeline();
  t = T.addClip(t, 'ev', { id: 'ping', start: 7, end: 7, name: 'ping' });
  t = T.addClip(t, 'ev', { id: 'evil', start: 8, end: 8, name: 'javascript:fetch("http://example.com")' });
  let d = E.createDispatcher({ timeline: t, registry: registry(), sceneId: SCENE, sourceRevision: REV });
  const out = E.dispatchTo(d, 9);
  A.deepEqual(out.receipts.map(r => r.eventName).filter(n => n === 'ping' || n.startsWith('javascript')), []);
  A.deepEqual(out.annotations.map(a => a.eventName), ['ping', 'javascript:fetch("http://example.com")']);
  A.deepEqual(out.annotations.map(a => a.status), ['annotation-only', 'annotation-only']);
  A.deepEqual(out.annotations.map(a => a.reason), ['unregistered-event', 'unregistered-event']);
  A.ok(out.annotations.every(a => a.action === null && a.sideEffects.length === 0));
  A.throws(() => E.registerEvent(E.createRegistry(), {
    name: 'javascript:fetch("http://example.com")', action: 'play_fx', fxPresetRef: 'p'
  }), /invalid event name/);
});

test('disabled and cancelled triggers are suppressed with explicit reasons', () => {
  let d = dispatcher();
  d = E.setEnabled(d, false);
  let out = E.dispatchTo(d, 2.5);
  d = out.state;
  A.deepEqual(out.receipts.map(r => r.status), ['suppressed', 'suppressed', 'suppressed']);
  A.deepEqual(out.receipts.map(r => r.reason), ['disabled', 'disabled', 'disabled']);
  A.equal(out.receipts.filter(r => r.status === 'executed').length, 0);

  d = E.setEnabled(d, true);
  d = E.seekTo(d, 0);
  out = E.dispatchTo(d, 2.5);
  d = out.state;
  A.deepEqual(names(out.receipts), ['start', 'hit', 'zap'], 'a disabled crossing does not consume the one-shot');
  A.deepEqual(out.receipts.map(r => r.status), ['executed', 'executed', 'executed']);

  const hitId = d.bindings.find(b => b.eventName === 'hit').eventId;
  let fresh = E.cancelEvent(dispatcher(), hitId);
  fresh = E.seekTo(fresh, 0);
  out = E.dispatchTo(fresh, 2.5);
  A.deepEqual(names(out.receipts), ['start', 'hit', 'zap']);
  const hit = out.receipts.find(r => r.eventName === 'hit');
  A.equal(hit.status, 'suppressed');
  A.equal(hit.reason, 'cancelled');
  A.equal(out.receipts.find(r => r.eventName === 'zap').status, 'executed');
  A.throws(() => E.cancelEvent(fresh, 'evt-00000000'), /unknown event ID/);
});

test('identical dispatcher call sequences replay identical receipts and state', () => {
  const run = () => {
    let d = dispatcher({ loop: true });
    const receipts = [];
    for (const t of [0, 0.5, 2, 5.5, 10, 12, 20.25, 21, 25]) {
      const out = E.dispatchTo(d, t);
      d = out.state;
      receipts.push(...out.receipts);
    }
    return { receipts, state: d };
  };
  const a = run(), b = run();
  A.deepEqual(a.receipts, b.receipts);
  A.equal(JSON.stringify(a.receipts), JSON.stringify(b.receipts));
  A.deepEqual(a.state, b.state);
});

test('preview per-frame events agree with dispatcher receipts at every 60Hz step', () => {
  let context = S.createContext({ viewport: { width: 64, height: 64 } });
  const t = timeline();
  let d = dispatcher();
  for (let frame = 0; frame <= 600; frame++) {
    const time = frame / 60;
    const preview = P.composeFrame({ context, timeline: t, tSeconds: time });
    const previewNames = preview.events.map(e => e.name).sort();
    const out = E.dispatchTo(d, time);
    d = out.state;
    const dispatched = [...out.receipts.map(r => r.eventName), ...out.annotations.map(a => a.eventName)].sort();
    A.deepEqual(dispatched, previewNames, `frame ${frame} at ${time}s`);
  }
});

test('invalid dispatcher operations fail with typed errors and no partial state', () => {
  A.throws(() => E.createDispatcher(), /FX-SCENE-EVENTS/);
  A.throws(() => E.createDispatcher({ timeline: timeline(), registry: registry() }), /invalid scene ID/);
  A.throws(() => E.createDispatcher({ timeline: timeline(), registry: registry(), sceneId: 's', sourceRevision: '' }), /invalid source revision/);
  A.throws(() => E.createDispatcher({ timeline: timeline(), registry: registry(), sceneId: 's', sourceRevision: 'r', extra: 1 }), /unexpected field/);
  A.throws(() => E.createDispatcher({ timeline: null, registry: registry(), sceneId: 's', sourceRevision: 'r' }), /FX-SCENE/);
  A.throws(() => E.createDispatcher({ timeline: timeline(), registry: null, sceneId: 's', sourceRevision: 'r' }), /FX-SCENE/);
  A.throws(() => E.createDispatcher({ timeline: { schemaVersion: 1, tracks: [] }, registry: registry(), sceneId: 's', sourceRevision: 'r' }), /invalid timeline duration/);

  const d = dispatcher();
  A.throws(() => E.dispatchTo(d, -1), /invalid dispatch time/);
  A.throws(() => E.dispatchTo(d, 1e6 + 1), /invalid dispatch time/);
  A.throws(() => E.dispatchTo(d, 11), /beyond timeline duration/);
  A.throws(() => E.dispatchTo(E.dispatchTo(d, 5).state, 4), /forward time/);
  A.throws(() => E.seekTo(d, -1), /invalid seek time/);
  A.throws(() => E.seekTo(d, 11), /beyond timeline duration/);
  A.throws(() => E.setEnabled(d, 'yes'), /invalid enabled/);
  A.throws(() => E.dispatchTo(null, 0), /invalid dispatcher/);

  const short = E.createDispatcher({
    timeline: T.createTimeline({ durationSeconds: 1 }), registry: E.createRegistry(),
    sceneId: 's', sourceRevision: 'r', loop: true
  });
  A.throws(() => E.dispatchTo(short, E.LIMITS.epochs + 2), /epoch budget/);
  A.throws(() => E.seekTo(short, E.LIMITS.epochs + 2), /epoch budget/);
});

test('a single dispatch step is bounded by the event budget', () => {
  let t = T.createTimeline({ durationSeconds: 10 });
  t = T.addTrack(t, { id: 'ev-a', kind: 'event' });
  t = T.addTrack(t, { id: 'ev-b', kind: 'event' });
  for (let i = 0; i < 257; i++) {
    t = T.addClip(t, i < 256 ? 'ev-a' : 'ev-b', { id: 'e' + i, start: 1, end: 1, name: 'e' + i });
  }
  const d = E.createDispatcher({ timeline: t, registry: E.createRegistry(), sceneId: SCENE, sourceRevision: REV });
  A.throws(() => E.dispatchTo(d, 2), /event budget/);
});
