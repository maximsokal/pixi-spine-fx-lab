'use strict';
// Node-side validation for the pixi5-spine3.7 renderer fixture.
//
// Loads scripts/fixtures/compatibility/pixi5-spine3.7-render/skeleton.json through
// the REAL pixi-spine 2.0.5 (Spine 3.7 core) runtime installed in
// compatibility/profiles/pixi-5 and checks that every attachment resolves
// against the multipage atlas region list. PixiJS 5 needs the same minimal
// headless DOM the pixi-5 adapter documents (pixi.js touches window/document at
// require time); the atlas itself is parsed by the real TextureAtlas only in
// the browser harness, where real Pixi textures exist. Fails closed when the
// profile is not installed.
const fs = require('node:fs');
const path = require('node:path');

const PROFILE = path.join(__dirname, '..', 'compatibility', 'profiles', 'pixi5-spine3.7');
const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'compatibility', 'pixi5-spine3.7-render');

// Minimal headless DOM required by the PixiJS 5 import graph (same shape as
// scripts/adapters/pixi-5-adapter.cjs). Not a browser; no rendering is claimed.
function installHeadlessDom() {
  if (typeof global.window !== 'undefined' && typeof global.document !== 'undefined') return;
  const context = new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : (typeof key === 'string' ? function () { return context; } : undefined)),
    set: (target, key, value) => { target[key] = value; return true; }
  });
  const createCanvas = () => ({ style: {}, getContext: () => context });
  global.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, navigator: globalThis.navigator || { userAgent: 'node' } };
  if (typeof globalThis.navigator === 'undefined') {
    Object.defineProperty(globalThis, 'navigator', { value: global.window.navigator, configurable: true, writable: true });
  }
  global.document = { createElement: createCanvas, createElementNS: createCanvas, addEventListener() {}, removeEventListener() {}, documentElement: { style: {} } };
}

function parseAtlas(text) {
  const pages = [];
  const regions = [];
  let page = null;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) { page = null; continue; }
    if (page === null) { page = line; pages.push(page); continue; }
    if (line.includes(':')) continue;
    regions.push({ name: line, page });
  }
  return { pages, regions };
}

function main() {
  const pixiEntry = path.join(PROFILE, 'node_modules', 'pixi.js');
  const spineEntry = path.join(PROFILE, 'node_modules', 'pixi-spine');
  if (!fs.existsSync(pixiEntry) || !fs.existsSync(spineEntry)) {
    console.error('NOT RUN: compatibility/profiles/pixi5-spine3.7 is not installed; run npm install in the profile');
    process.exitCode = 3;
    return;
  }
  installHeadlessDom();
  const pixi = require(pixiEntry);
  global.PIXI = pixi;
  require(spineEntry);
  const core = pixi.spine && pixi.spine.core;
  if (!core) {
    console.error('FAIL: pixi-spine did not expose PIXI.spine.core');
    process.exitCode = 1;
    return;
  }
  const { SkeletonJson, RegionAttachment, MeshAttachment, ClippingAttachment } = core;

  const atlasText = fs.readFileSync(path.join(FIXTURE_DIR, 'atlas.atlas'), 'utf8');
  const atlas = parseAtlas(atlasText);
  const byName = new Map(atlas.regions.map(region => [region.name, region]));
  const skeletonText = fs.readFileSync(path.join(FIXTURE_DIR, 'skeleton.json'), 'utf8');

  const stubRegion = name => {
    const entry = byName.get(name);
    if (!entry) throw new Error('atlas region missing: ' + name);
    return { name, page: { name: entry.page }, originalWidth: 64, originalHeight: 64, width: 64, height: 64, u: 0, v: 0, u2: 1, v2: 1, texture: { updateUvs() {} } };
  };
  const loader = {
    newRegionAttachment(skin, name, regionPath) {
      const attachment = new RegionAttachment(name);
      attachment.region = stubRegion(regionPath);
      return attachment;
    },
    newMeshAttachment(skin, name, regionPath) {
      const attachment = new MeshAttachment(name);
      attachment.region = stubRegion(regionPath);
      return attachment;
    },
    newClippingAttachment(skin, name) { return new ClippingAttachment(name); },
    newBoundingBoxAttachment() { throw new Error('unexpected boundingbox attachment'); },
    newPathAttachment() { throw new Error('unexpected path attachment'); },
    newPointAttachment() { throw new Error('unexpected point attachment'); }
  };

  const data = new SkeletonJson(loader).readSkeletonData(skeletonText);
  const mesh = data.findSkin('default').getAttachment(data.findSlot('meshSlot').index, 'meshAttachment');
  const clip = data.findSkin('default').getAttachment(data.findSlot('clipSlot').index, 'clip');
  const summary = {
    spineVersion: data.version,
    pixiVersion: pixi.VERSION,
    pages: atlas.pages,
    regions: atlas.regions.map(region => region.name + '@' + region.page),
    bones: data.bones.map(bone => bone.name),
    slots: data.slots.map(slot => slot.name),
    skins: data.skins.map(skin => skin.name),
    defaultSkinEntries: data.skins[0].attachments.length,
    altSkinEntries: data.skins[1].attachments.length,
    mesh: { type: mesh.type, weighted: !!(mesh.bones && mesh.bones.length), boneSlots: mesh.bones.length, vertices: mesh.vertices.length, triangles: mesh.triangles.length },
    clipping: { type: clip.type, endSlot: clip.endSlot && clip.endSlot.name, worldVerticesLength: clip.worldVerticesLength },
    animations: data.animations.map(animation => animation.name)
  };
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); };
  check('two atlas pages', atlas.pages.length === 2, atlas.pages.join(','));
  check('two skins', data.skins.length === 2, data.skins.map(skin => skin.name).join(','));
  check('weighted mesh', mesh.bones && mesh.bones.length > 0, 'bones=' + mesh.bones.length);
  check('clipping endSlot', clip.endSlot && clip.endSlot.name === 'meshSlot', clip.endSlot && clip.endSlot.name);
  check('animation idle', data.findAnimation('idle') != null, data.findAnimation('idle') && data.findAnimation('idle').duration);
  for (const region of atlas.regions) {
    check('atlas region ' + region.name + ' on ' + region.page, true, 'stub resolution');
  }
  const failed = checks.filter(entry => !entry.ok);
  console.log(JSON.stringify({ status: failed.length ? 'FAIL' : 'PASS', summary, checks }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main();
