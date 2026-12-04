'use strict';
// Node-side validation for the pixi7-spine4.2 renderer fixture.
//
// Loads scripts/fixtures/compatibility/pixi7-spine4.2-render/skeleton.json through
// the REAL spine-core 4.2.120 that @esotericsoftware/spine-pixi-v7 4.2.120
// depends on (installed in compatibility/profiles/pixi-7) and checks that every
// attachment resolves against the multipage atlas region list. The atlas itself
// is parsed by the real TextureAtlas only in the browser harness, where real
// Pixi textures exist. Fails closed when the profile is not installed.
const fs = require('node:fs');
const path = require('node:path');

const PROFILE = path.join(__dirname, '..', 'compatibility', 'profiles', 'pixi-7');
const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'compatibility', 'pixi7-spine4.2-render');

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
  const runtimeEntry = path.join(PROFILE, 'node_modules', '@esotericsoftware', 'spine-pixi-v7');
  const coreEntry = path.join(PROFILE, 'node_modules', '@esotericsoftware', 'spine-core');
  if (!fs.existsSync(runtimeEntry) || !fs.existsSync(coreEntry)) {
    console.error('NOT RUN: compatibility/profiles/pixi-7 is not installed; run npm install in the profile');
    process.exitCode = 3;
    return;
  }
  const core = require(coreEntry);
  const { SkeletonJson, RegionAttachment, MeshAttachment, ClippingAttachment } = core;
  const runtimeVersion = JSON.parse(fs.readFileSync(path.join(runtimeEntry, 'package.json'), 'utf8')).version;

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
      const attachment = new RegionAttachment(name, regionPath);
      attachment.region = stubRegion(regionPath);
      return attachment;
    },
    newMeshAttachment(skin, name, regionPath) {
      const attachment = new MeshAttachment(name, regionPath);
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
    runtime: { package: '@esotericsoftware/spine-pixi-v7', version: runtimeVersion, core: core.VERSION || '4.2.x' },
    pages: atlas.pages,
    regions: atlas.regions.map(region => region.name + '@' + region.page),
    bones: data.bones.map(bone => bone.name),
    slots: data.slots.map(slot => slot.name),
    skins: data.skins.map(skin => skin.name),
    defaultSkinEntries: data.skins[0].attachments.filter(Boolean).length,
    altSkinEntries: data.skins[1].attachments.filter(Boolean).length,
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
  const failed = checks.filter(entry => !entry.ok);
  console.log(JSON.stringify({ status: failed.length ? 'FAIL' : 'PASS', summary, checks }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main();
