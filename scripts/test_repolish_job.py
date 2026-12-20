"""Exercise the offline Burn file picker with an exported 4.2 job directory."""
import json
import sys
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright


def verify(html, folder, output=None):
    job = json.loads((folder / 'job.json').read_text(encoding='utf-8'))
    files = list(folder.iterdir())
    missing = job['assets']['textures'][-1]['name']
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(accept_downloads=True, viewport={'width':1400,'height':900})
        requests = []
        page.on('request', lambda r: requests.append(r.url) if r.url.startswith('http') else None)
        page.on('pageerror', lambda e: print(str(e)[:200]))
        page.goto(html.as_uri())
        page.wait_for_function('window.__burnLab?.loadedAsset')
        page.set_input_files('#files', [p for p in files if p.name != missing])
        page.wait_for_function("document.querySelector('#assetMessage').textContent.includes('Missing job page')",timeout=5000)
        assert missing in page.inner_text('#assetMessage')
        assert not page.evaluate('!!window.__burnLab.loadedAsset.job')
        def reject(modified, expected):
            payload = [dict(name=p.name, mimeType='application/octet-stream',
                            buffer=modified.get(p.name, p.read_bytes())) for p in files]
            page.set_input_files('#files',payload)
            page.wait_for_function("text=>document.querySelector('#assetMessage').textContent.includes(text)",arg=expected,timeout=5000)
            assert not page.evaluate('!!window.__burnLab.loadedAsset.job')

        reject({missing:b'wrong revision'},'revision mismatch')
        for field in ('skin','animation'):
            invalid = dict(job)
            invalid[field] = 'absent'
            reject({'job.json':json.dumps(invalid).encode()}, 'matching Spine')
            reject({missing:b'wrong revision'},'revision mismatch')
        page.set_input_files('#files', files)
        page.wait_for_function("!!window.__burnLab.loadedAsset.job",timeout=8000)
        print(page.inner_text('#assetMessage'))
        assert job['brief'] in page.inner_text('#assetMessage')
        assert page.input_value('#animation') == job['animation']
        assert page.input_value('#skin') == job['skin']
        assert page.input_value('#handoffMode') == 'fx-only'
        page.fill('#handoffStart','60')
        page.fill('#bakeFrames','6')
        with page.expect_download(timeout=15000) as pending:
            page.click('#bakeStart')
        with zipfile.ZipFile(pending.value.path()) as archive:
            meta = json.loads(archive.read('sequence.json'))
            assert meta['jobFingerprint'] == job['fingerprint']
            assert meta['animation'] == job['animation']
            assert meta['skin'] == job['skin']
            assert meta.get('jobId') == job.get('jobId')
        if output:
            pending.value.save_as(output)
        assert not requests, requests
        browser.close()


if __name__ == '__main__':
    verify(*(Path(arg).resolve() for arg in sys.argv[1:]))
