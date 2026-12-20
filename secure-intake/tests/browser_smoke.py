"""Local browser only. All provider requests intercepted; no live records."""
import os
import functools
import http.server
import pathlib
import threading
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1] / 'public'
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        for state in ('closed','error','synthetic'):
            page = browser.new_page()
            errors, paths = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            def route(r):
                paths.append(r.request.url)
                if 'kg_intake_status_v1' not in r.request.url:
                    r.abort()
                    return
                r.fulfill(status=503 if state == 'error' else 200,
                          content_type='application/json', body='"'+state+'"',
                          headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'})
            page.route('https://*.supabase.co/**', route)
            page.goto(f'http://127.0.0.1:{server.server_port}/intake/')
            page.locator('#gate').get_by_text('SYNTHETIC TEST ONLY' if state == 'synthetic' else 'CLOSED', exact=False).wait_for()
            assert not page.locator('#desk').is_visible()
            assert page.locator('#account').is_visible() == (state == 'synthetic')
            if state == 'synthetic':
                page.locator('#email').fill('fixture@example.invalid')
                page.locator('#password').fill('SyntheticOnly123!')
                page.get_by_role('button',name='Register').click()
                page.get_by_text('Account or intake access unavailable.', exact=False).wait_for()
                assert not any('/auth/v1/' in u for u in paths)
            assert not errors, errors
            page.close()
        browser.close()
    print('PASS: browser closed, provider unavailable, synthetic sign-up rejected without auth request')
finally:
    server.shutdown()
