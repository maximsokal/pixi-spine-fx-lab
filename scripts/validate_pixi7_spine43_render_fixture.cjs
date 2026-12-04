'use strict';
// Node-side validation for the pixi7-spine4.3 renderer fixture.
//
// Loads scripts/fixtures/compatibility/pixi7-spine4.3-render/skeleton.json through
// the REAL spine-core 4.3.13 that @esotericsoftware/spine-pixi-v7 4.3.13
// depends on (installed in compatibility/profiles/pixi7-spine4.3), with the
// real TextureAtlas parsed from atlas.atlas and a real AtlasAttachmentLoader.
// No Pixi texture exists in Node; region identity is still checked against the
// multipage atlas region list. Fails closed when the profile is not installed.
const fs = require('node:fs');
const path = require('node:path');

const PROFILE = path.join(__dirname, '..', 'compatibility', 'profiles', 'pixi7-spine4.3');
const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'compatibility', 'pixi7-spine4.3-render');

function main() {
  const runtimeEntry = path.join(PROFILE, 'node_modules', '@esotericsoftware', 'spine-pixi-v7');
  const coreEntry = path.join(PROFILE, 'node_modules', '@esotericsoftware', 'spine-core');
  if (!fs.existsSync(runtimeEntry) || !fs.existsSync(coreEntry)) {
    console.error('NOT RUN: compatibility/profiles/pixi7-spine4.3 is not installed; run npm install in the profile');
    process.exitCode = 3;
    return;
  }
  const core = require(coreEntry);
  const { SkeletonJson, TextureAtlas, AtlasAttachmentLoader } = core;
  const runtimeVersion = JSON.parse(fs.readFileSync(path.join(runtimeEntry, 'package.json'), 'utf8')).version;

  const atlas = new TextureAtlas(fs.readFileSync(path.join(FIXTURE_DIR, 'atlas.atlas'), 'utf8'));
  const skeletonText = fs.readFileSync(path.join(FIXTURE_DIR, 'skeleton.json'), 'utf8');
  const data = new SkeletonJson(new AtlasAttachmentLoader(atlas)).readSkeletonData(skeletonText);
  const mesh = data.findSkin('default').getAttachment(data.findSlot('meshSlot').index, 'meshAttachment');
  const clip = data.findSkin('default').getAttachment(data.findSlot('clipSlot').index, 'clip');
  const summary = {
    spineVersion: data.version,
    runtime: { package: '@esotericsoftware/spine-pixi-v7', version: runtimeVersion, core: core.VERSION || '4.3.x' },
    pages: atlas.pages.map(page => page.name),
    regions: atlas.regions.map(region => region.name + '@' + region.page.name),
    bones: data.bones.map(bone => bone.name),
    slots: data.slots.map(slot => slot.name),
    skins: data.skins.map(skin => skin.name),
    defaultSkinEntries: data.skins[0].attachments.filter(Boolean).length,
    altSkinEntries: data.skins[1].attachments.filter(Boolean).length,
    mesh: { type: mesh.type, weighted: !!(mesh.bones && mesh.bones.length), boneSlots: mesh.bones.length, vertices: mesh.vertices.length, triangles: mesh.triangles.length, path: mesh.path, regionPage: atlas.findRegion(mesh.path) && atlas.findRegion(mesh.path).page.name },
    clipping: { type: clip.type, endSlot: clip.endSlot && clip.endSlot.name, worldVerticesLength: clip.worldVerticesLength },
    animations: data.animations.map(animation => animation.name)
  };
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); };
  check('two atlas pages', atlas.pages.length === 2, atlas.pages.map(page => page.name).join(','));
  check('two skins', data.skins.length === 2, data.skins.map(skin => skin.name).join(','));
  check('weighted mesh', mesh.bones && mesh.bones.length > 0, 'bones=' + mesh.bones.length);
  check('mesh region page', atlas.findRegion(mesh.path) && atlas.findRegion(mesh.path).page.name === 'page-a.png', atlas.findRegion(mesh.path) && atlas.findRegion(mesh.path).page.name);
  check('clipping endSlot', clip.endSlot && clip.endSlot.name === 'meshSlot', clip.endSlot && clip.endSlot.name);
  check('animation idle', data.findAnimation('idle') != null, data.findAnimation('idle') && data.findAnimation('idle').duration);
  const failed = checks.filter(entry => !entry.ok);
  console.log(JSON.stringify({ status: failed.length ? 'FAIL' : 'PASS', summary, checks }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main();
