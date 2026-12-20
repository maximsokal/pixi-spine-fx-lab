"""Use a Doctor_head copy with a travel clip and two linear root keys."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
import json
import zipfile


def run(html, source):
    sample = Path(__file__).resolve().parents[1] / 'assets/template/sample'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(accept_downloads=True, viewport={'width':1400,'height':900})
        page.goto(html.as_uri())
        page.wait_for_function('window.__burnLab?.loadedAsset')
        page.set_input_files('#files', [source,*sample.glob('*.atlas'),*sample.glob('*.png')])
        page.wait_for_selector('#animation option[value=travel]',state='attached')
        page.select_option('#animation','travel')
        page.select_option('#handoffMode','baked')
        page.fill('#handoffStart','18')
        page.fill('#bakeFrames','6')
        try:
            with page.expect_download(timeout=9000) as pending:
                page.click('#bakeStart')
        except Exception:
            print(page.inner_text('#bakeMessage'))
            raise
        path = html.parent / 'travel.zip'
        pending.value.save_as(path)
        with zipfile.ZipFile(path) as z:
            meta = json.loads(z.read('sequence.json'))
            print(meta['handoff'],meta['modelTransform'])
            assert meta['handoff']['pose']=='root-translate'
            assert meta['firstSampleSeconds']==18/60 and meta['lastSampleSeconds']==23/60
            assert z.read('frames/frame_00000.png') != z.read('frames/frame_00005.png')
        browser.close()


if __name__ == '__main__':
    run(*(Path(a).resolve() for a in sys.argv[1:]))
