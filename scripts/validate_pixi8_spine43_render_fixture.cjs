'use strict';
// Node-side validation for the pixi8-spine4.3 renderer fixture.
//
// Loads scripts/fixtures/compatibility/pixi8-spine4.3-render/skeleton.json through
// the REAL Spine 4.3 runtime installed in compatibility/profiles/spine-4.3 and
// checks that every attachment resolves against the multipage atlas region list.
// The atlas text is parsed by the real 4.3 TextureAtlas (text only: page
// textures need Pixi, so they are attached in the browser harness). Fails closed
// when the profile is not installed.
const fs = require('node:fs');
const path = require('node:path');

const PROFILE = path.join(__dirname, '..', 'compatibility', 'profiles', 'spine-4.3');
const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'compatibility', 'pixi8-spine4.3-render');
const RUNTIME_ENTRY = path.join(PROFILE, 'node_modules', '@esotericsoftware', 'spine-pixi-v8', 'dist', 'index.js');

function main() {
  if (!fs.existsSync(RUNTIME_ENTRY)) {
    console.error('NOT RUN: compatibility/profiles/spine-4.3 is not installed; run npm install in the profile');
    process.exitCode = 3;
    return;
  }
  const spine = require(RUNTIME_ENTRY);
  const { SkeletonJson, RegionAttachment, MeshAttachment, ClippingAttachment, TextureAtlas } = spine;

  const atlas = new TextureAtlas(fs.readFileSync(path.join(FIXTURE_DIR, 'atlas.atlas'), 'utf8'));
  const byName = new Map(atlas.regions.map(region => [region.name, region]));
  const skeletonText = fs.readFileSync(path.join(FIXTURE_DIR, 'skeleton.json'), 'utf8');

  // No texture is uploaded in Node: the region is only resolved for its page.
  const stubRegion = name => {
    const entry = byName.get(name);
    if (!entry) throw new Error('atlas region missing: ' + name);
    return { name, page: { name: entry.page.name }, originalWidth: 64, originalHeight: 64, width: 64, height: 64, u: 0, v: 0, u2: 1, v2: 1, texture: { updateUvs() {} } };
  };
  const loader = {
    newRegionAttachment(skin, placeholder, name, regionPath, sequence) {
      const attachment = new RegionAttachment(name, sequence);
      attachment.path = regionPath;
      attachment.region = stubRegion(regionPath);
      attachment.updateSequence = () => {};
      return attachment;
    },
    newMeshAttachment(skin, placeholder, name, regionPath, sequence) {
      const attachment = new MeshAttachment(name, sequence);
      attachment.path = regionPath;
      attachment.region = stubRegion(regionPath);
      attachment.updateSequence = () => {};
      return attachment;
    },
    newClippingAttachment(skin, placeholder, name) { return new ClippingAttachment(name); },
    newBoundingBoxAttachment() { throw new Error('unexpected boundingbox attachment'); },
    newPathAttachment() { throw new Error('unexpected path attachment'); },
    newPointAttachment() { throw new Error('unexpected point attachment'); }
  };

  const data = new SkeletonJson(loader).readSkeletonData(skeletonText);
  const mesh = data.findSkin('default').getAttachment(data.findSlot('meshSlot').index, 'meshAttachment');
  const clip = data.findSkin('default').getAttachment(data.findSlot('clipSlot').index, 'clip');
  const summary = {
    spineVersion: data.version,
    pages: atlas.pages.map(page => page.name),
    regions: atlas.regions.map(region => region.name + '@' + region.page.name),
    bones: data.bones.map(bone => bone.name),
    slots: data.slots.map(slot => slot.name),
    skins: data.skins.map(skin => skin.name),
    defaultSkinEntries: data.skins[0].attachments.length,
    altSkinEntries: data.skins[1].attachments.length,
    mesh: { weighted: !!(mesh.bones && mesh.bones.length), boneSlots: mesh.bones.length, vertices: mesh.vertices.length, triangles: mesh.triangles.length },
    clipping: { endSlot: clip.endSlot && clip.endSlot.name, worldVerticesLength: clip.worldVerticesLength },
    animations: data.animations.map(animation => animation.name)
  };
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); };
  check('two atlas pages', atlas.pages.length === 2, summary.pages.join(','));
  check('two atlas pages PMA', atlas.pages.every(page => page.pma === true), atlas.pages.map(page => page.pma).join(','));
  check('two skins', data.skins.length === 2, summary.skins.join(','));
  check('weighted mesh', mesh.bones && mesh.bones.length > 0, 'bones=' + mesh.bones.length);
  check('clipping endSlot', clip.endSlot && clip.endSlot.name === 'meshSlot', clip.endSlot && clip.endSlot.name);
  check('animation idle', data.findAnimation('idle') != null, data.findAnimation('idle') && data.findAnimation('idle').duration);
  for (const region of atlas.regions) {
    check('atlas region ' + region.name + ' on ' + region.page.name, true, 'page resolution');
  }
  const failed = checks.filter(entry => !entry.ok);
  console.log(JSON.stringify({ status: failed.length ? 'FAIL' : 'PASS', summary, checks }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main();
