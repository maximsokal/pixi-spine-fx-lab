'use strict';
// Per-editor descriptors for scripts/test_emitter_live_model.cjs (BUG-020).
// Expected controls are derived from this table and from <Core>.LAYERS in the page,
// never from the DOM, so a control that disappears or a new unhandled field is a failure.
//   defect   number of stale-handler parameters in the static inventory (docs/bugs/BUG-020.md)
//   extra    emitter numeric fields beyond enabled/visible/x/y/rotation/timeOffset/seed
//   motion   emitter has #sourceMotion + #motionSpeed
//   anchors  'captured' = layer anchor handlers captured the anchor object (stale),
//            'live'     = layer anchor handlers resolve selected() at event time (Steam; not changed),
//            null       = no layer anchors
//   handles  extra preview handles: [selector, layerName]
//   alwaysUnpremultiply  extractBytes() unpremultiplies on every backend (default: WebGL only)
//   modelOnly  controls whose effect is intentionally not pixel-verified: {controlId: reason}
const EDITORS={
 embers:{file:'Embers_Sparks_Lab.html',global:'EmbersEditor',core:'FxEmbers',exports:'EmbersExports',
  mod:'EmbersSparks.mjs',ns:'FxEmbers',create:'createEmbers',rawExtract:true,extra:['rateScale','speedScale'],
  motion:true,anchors:null,defect:35,handles:[],modelOnly:{}},
 haze:{file:'Heat_Haze_Lab.html',global:'HazeEditor',core:'FxHaze',exports:'HazeExports',
  mod:'HeatHaze.mjs',ns:'FxHaze',create:'createHaze',extra:['amplitudeScale'],
  motion:false,anchors:null,defect:24,handles:[],scene:true,
  // Disabled by the product contract: the refraction layer is always 'normal'.
  disabledByContract:['layer-refraction-blend'],
  modelOnly:{'layer-thermalGlow-timeOffset':'thermalGlow layer is disabled by default: its timeOffset has no visible effect (enabling is pixel-verified separately)'}},
 rain:{alwaysUnpremultiply:true,file:'Rainfall_Lab.html',global:'RainEditor',core:'FxRain',exports:'RainExports',
  mod:'Rainfall.mjs',ns:'FxRain',create:'createRain',extra:[],motion:false,anchors:null,defect:39,
  handles:[],modelOnly:{}},
 bubbles:{file:'Rising_Bubbles_Lab.html',global:'BubblesEditor',core:'FxBubbles',exports:'BubblesExports',
  mod:'Bubbles.mjs',ns:'FxBubbles',create:'createBubbles',extra:[],motion:false,anchors:'captured',
  defect:52,handles:[['#highlightHandle','highlights']],modelOnly:{}},
 smoke:{alwaysUnpremultiply:true,file:'Smoke_Plume_Lab.html',global:'SmokeEditor',core:'FxSmoke',exports:'SmokeExports',
  mod:'SmokePlume.mjs',ns:'FxSmoke',create:'createSmoke',extra:['rateScale','speedScale'],motion:true,
  anchors:null,defect:35,handles:[],
  modelOnly:{'emitter-rotation':'core accepts emitter.rotation but never uses it in simulation (pre-existing core behaviour, not BUG-020)',
   'layer-ash-timeOffset':'ash layer is disabled by default: its timeOffset has no visible effect (enabling is pixel-verified separately)'}},
 steam:{alwaysUnpremultiply:true,file:'Steam_Jet_Lab.html',global:'SteamEditor',core:'FxSteam',exports:'SteamExports',
  mod:'SteamJet.mjs',ns:'FxSteam',create:'createSteam',extra:['rateScale','speedScale'],motion:true,
  anchors:'live',defect:35,handles:[['#steamHandle-dense','dense']],
  modelOnly:{...Object.fromEntries(['dense','wisps','droplets'].flatMap(L=>['x','y','rotation'].map(k=>['layer-'+L+'-anchor-'+k,
    'layer anchor type defaults to inherit, which ignores x/y/rotation; the world-type effect is pixel-verified by the anchor test']))),
   'layer-droplets-timeOffset':'droplets layer is disabled by default: its timeOffset has no visible effect (enabling is pixel-verified separately)'}},
 splash:{alwaysUnpremultiply:true,file:'Water_Splash_Lab.html',global:'SplashEditor',core:'FxSplash',exports:'SplashExports',
  mod:'WaterSplash.mjs',ns:'FxSplash',create:'createSplash',extra:[],motion:false,anchors:null,defect:39,
  handles:[],modelOnly:{}},
 waterfall:{file:'Waterfall_Lab.html',global:'WaterfallEditor',core:'FxWaterfall',exports:'WaterfallExports',
  mod:'Waterfall.mjs',ns:'FxWaterfall',create:'createWaterfall',extra:[],motion:false,anchors:'captured',
  defect:52,handles:[['#impactHandle','baseSprayFoam']],modelOnly:{}},
 ripples:{reference:true,file:'Water_Ripples_Lab.html',global:'RipplesEditor',core:'FxRipples',exports:'RipplesExports',
  mod:'WaterRipples.mjs',ns:'FxRipples',create:'createRipples',extra:[],motion:false,anchors:'captured',
  defect:52,handles:[],modelOnly:{}},
 wind:{file:'Wind_Gust_Lab.html',global:'WindEditor',core:'FxWind',exports:'WindExports',
  mod:'Wind.mjs',ns:'FxWind',create:'createWind',extra:[],motion:false,anchors:'captured',defect:37,
  handles:[['#dustHandle','dust']],modelOnly:{}}
};
// Values written through the real UI. Set 1 goes to the first emitter, set 2 to the second one, so a
// write into the wrong emitter is visible. All values are inside every editor's validation range.
const VALUES=[
 {emitter:{x:12,y:-7,rotation:15,timeOffset:3,seed:777,rateScale:1.5,speedScale:1.25,amplitudeScale:1.5},
  layer:{x:5,y:-4,rotation:10,timeOffset:2,alpha:.5},
  anchor:{x:3,y:4,rotation:5,name:'boneA',slot:'slotA',type:'world',space:'local'},motionSpeed:120},
 {emitter:{x:-9,y:11,rotation:-20,timeOffset:5,seed:1234,rateScale:.5,speedScale:2,amplitudeScale:.75},
  layer:{x:-3,y:6,rotation:-8,timeOffset:4,alpha:.25},
  anchor:{x:-6,y:8,rotation:-5,name:'boneB',slot:'slotB',type:'world',space:'world'},motionSpeed:60}
];
const INTEGER_KEYS=new Set(['timeOffset','seed']);
module.exports={EDITORS,VALUES,INTEGER_KEYS};
