"""Load a Rust schedule and original PNGs in the offline editor without changing the package."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


def verify(html, folder):
    sample = Path(__file__).resolve().parents[1] / 'assets/template/sample'
    meta = json.loads((folder / 'fx.json').read_text())['placement']
    atlas = (sample / 'Doctor_head.atlas').read_text().rstrip()
    images = list(sample.glob('*.png'))
    for image in sorted(folder.glob('frame_*.png')):
        images.append(image)
        atlas += f'\n\n{image.name}\nsize:512,512\nfilter:Linear,Linear\npma:false\n{image.stem}\nbounds:0,0,512,512'
    payload = [{'name':p.name,'mimeType':'image/png','buffer':p.read_bytes()} for p in images]
    payload += [{'name':'scheduled.json','mimeType':'application/json','buffer':(folder/'scheduled.json').read_bytes()},
                {'name':'review.atlas','mimeType':'text/plain','buffer':(atlas+'\n').encode()}]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width':1400,'height':900})
        page.on('pageerror', lambda error: print(str(error)[:200]))
        page.goto(html.as_uri())
        page.wait_for_function("window.__burnLab?.loadedAsset")
        page.set_input_files('#files',payload)
        page.wait_for_function("window.__burnLab.loadedAsset.skeletonName === 'scheduled.json'",timeout=12000)
        result=page.evaluate("""m=>{
            const lab=window.__burnLab,renderer=lab.app.renderer;
            lab.app.stop();
            const instance=new lab.model.constructor({skeletonData:lab.model.skeleton.data,autoUpdate:false});
            const stage=new PIXI.Container();stage.addChild(instance);
            const target=PIXI.RenderTexture.create({width:m.width,height:m.height,resolution:1,antialias:false});
            instance.position.set(m.modelTransform.x,m.modelTransform.y);
            instance.scale.set(m.modelTransform.scaleX,m.modelTransform.scaleY);
            instance.state.setAnimation(0,m.animation,false);
            function capture(frame){

                instance.state.getCurrent(0).trackTime=frame/60;
                instance.update(0);
                renderer.render({container:stage,target,clear:true,clearColor:[0,0,0,0]});
                const fx=instance.skeleton.findSlot(m.slot);
                const live=instance.skeleton.slots.filter(s=>s!==fx && s.getAttachment()).length;
                return {frame,live,fx:!!fx.getAttachment(),index:fx.sequenceIndex,
                    pixels:renderer.extract.pixels(target).pixels.slice()};
            }
            const a=m.startFrame,b=m.endFrame;
            const samples=[];
            for(let frame=a-1;frame<=b+1;frame++) samples.push(capture(frame));
            const frames=[a-1,a,a+1,b-1,b,b+1].map(frame=>samples[frame-a+1]);
            const diff=(i,j)=>{let delta=0,max=0;const x=frames[i].pixels,y=frames[j].pixels;
              for(let k=0;k<x.length;k++){const d=Math.abs(x[k]-y[k]);delta+=d;max=Math.max(max,d);}
              return {mean:delta/x.length,max};};
            return {indices:samples.slice(1,-2).map(s=>s.index),states:frames.map(({pixels,...s})=>s),entry:diff(0,1),exit:diff(3,4),middle:diff(1,2)};
        }""",meta)
        print(result)
        assert result['indices'] == list(range(6))
        states=result['states']
        assert [s['fx'] for s in states]==[False,True,True,True,False,False]
        assert [s['index'] for s in states[1:4]]==[0,1,5]
        if meta['containsSkeleton']:
            assert [bool(s['live']) for s in states]==[True,False,False,False,True,True]
            assert result['entry']['max'] == result['exit']['max'] == 0
        else:
            assert all(s['live'] for s in states)
        assert result['middle']['mean']>0
        browser.close()


if __name__=='__main__':
    verify(*(Path(a).resolve() for a in sys.argv[1:]))
