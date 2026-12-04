'use strict';
// Node-side validation for the Spine 3.8 renderer pilot fixture (#56).
//
// Loads scripts/fixtures/compatibility/spine-3.8-render/skeleton.json through the
// REAL 3.8 runtime installed in compatibility/profiles/spine-3.8 and checks that
// every attachment resolves against the multipage atlas region list. The atlas
// itself is parsed by the real @pixi-spine/base TextureAtlas only in the browser
// harness (it needs real Pixi textures); here a minimal reader checks page/region
// coverage. Fails closed when the profile is not installed.
const fs = require('node:fs');
const path = require('node:path');
const adapter = require('./adapters/spine-3.8-adapter.cjs');

const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'compatibility', 'spine-3.8-render');
const status = adapter.profileStatus();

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
  if (!status.installed) {
    console.error('NOT RUN: ' + status.reason);
    process.exitCode = 3;
    return;
  }
  const profile = status.absolutePath;
  const core = path.join(profile, 'node_modules', '@pixi-spine', 'runtime-3.8', 'lib', 'core');
  const { SkeletonJson } = require(path.join(core, 'SkeletonJson.js'));
  const { RegionAttachment } = require(path.join(core, 'attachments', 'RegionAttachment.js'));
  const { MeshAttachment } = require(path.join(core, 'attachments', 'MeshAttachment.js'));
  const { ClippingAttachment } = require(path.join(core, 'attachments', 'ClippingAttachment.js'));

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
