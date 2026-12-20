"""Browser smoke for the offline Burn exporter. Accept a local setup clip and keep its ZIPs."""
import hashlib
import json
from pathlib import Path
import sys
import zipfile
from playwright.sync_api import sync_playwright


def check(html, source):
    sample = Path(__file__).resolve().parents[1] / 'assets/template/sample'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(accept_downloads=True, viewport={'width': 1400, 'height': 900})
        page.on('pageerror', lambda error: print(str(error)[:200]))
        page.goto(html.as_uri())
        page.wait_for_function("window.__burnLab?.model && window.__burnLab.loadedAsset")
        page.set_input_files('#files', [source, *sample.glob('*.atlas'), *sample.glob('*.png')])
        page.wait_for_selector('#animation option[value=handoff]', state='attached')
        for mode, clip in [('fx-only','idle'),('baked','handoff')]:
            page.select_option('#animation', clip)
            page.select_option('#handoffMode',mode)
            start = 60 if mode == 'fx-only' else 15
            page.fill('#handoffStart','15')
            page.fill('#bakeFrames','6')
            if mode == 'fx-only':
                downloads = []
                page.on('download', lambda download: downloads.append(download))
                page.click('#bakeStart')
                page.wait_for_function("document.querySelector('#bakeMessage').textContent.includes('Frame 15 needs visible pixels')", timeout=5000)
                assert not downloads
                page.fill('#handoffStart',str(start))
            try:
                with page.expect_download(timeout=45000) as pending:
                    page.click('#bakeStart')
            except Exception:
                print(page.inner_text('#bakeMessage'))
                raise
            path = html.parent / (mode+'.zip')
            pending.value.save_as(path)
            with zipfile.ZipFile(path) as archive:
                meta = json.loads(archive.read('sequence.json'))
                assert meta['skeletonSha256'] == hashlib.sha256(source.read_bytes()).hexdigest()
                assert meta['animation'] == clip and meta['content'] == mode
                assert meta['startFrame'] == start and meta['endFrame'] == start+6
                frames = [archive.read(f'frames/frame_{n:05d}.png') for n in range(6)]
                assert len(set(frames)) > 1
                if mode == 'baked':
                    assert frames[0] == frames[-1]
                print(mode, clip, meta['pivot'], meta['pixelsPerUnit'], list(map(len, frames)))
        browser.close()


if __name__ == '__main__':
    check(*(Path(arg).resolve() for arg in sys.argv[1:]))
