"""Linux host helper. The Mac launcher sends this and the manifest over trusted SSH."""
import base64
import ctypes
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import tempfile
import urllib.error
import urllib.request
from html.parser import HTMLParser
from urllib.parse import urljoin

ROOT = Path('/var/www/kapukai.org/public_html')
LIVE = 'https://kapukai.org/join/zoom/'
SOURCE = r'https://[a-z0-9][a-z0-9-]{0,62}\.vercel\.app/join/zoom/'
MAX_FILE = 2 * 1024 * 1024
MAX_TOTAL = 4 * 1024 * 1024
MIME = {'.js': ('text/javascript', 'application/javascript', 'application/x-javascript'),
        '.css': ('text/css',), '.html': ('text/html',)}


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def unique(pairs):
    obj = dict(pairs)
    check(len(obj) == len(pairs), 'Duplicate manifest key.')
    return obj


def validate(manifest):
    check(manifest.get('canonical_url') == LIVE, 'Wrong production URL.')
    check(re.fullmatch(SOURCE, manifest.get('vercel_url', '')), 'Expected the reviewed Vercel URL.')
    files = manifest.get('files')
    check(isinstance(files, dict) and set(files) == {'index.html', 'style.css', 'app.js'},
          'Expected exactly index.html, style.css and app.js at the Zoom slug.')
    for name, digest in files.items():
        check(isinstance(digest, str) and re.fullmatch(r'[0-9a-f]{64}', digest), 'Invalid hash for ' + name)
    return files


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(url, name, absent=False):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), Direct())
    req = urllib.request.Request(url, headers={'Cache-Control': 'no-cache',
                                              'Accept-Encoding': 'identity',
                                              'User-Agent': 'KapukaiReleaseCheck/1.0'})
    try:
        response = opener.open(req, timeout=45)
    except urllib.error.HTTPError as err:
        err.close()
        if absent and err.code in (404, 410):
            return
        raise ValueError('HTTP %s at %s' % (err.code, url)) from None
    with response:
        check(not absent, 'An existing route answers at ' + url + '. Nothing changed.')
        check(response.status == 200 and response.geturl() == url, 'Unexpected response: ' + url)
        kinds = MIME.get(Path(name).suffix)
        kind = response.headers.get_content_type()
        check(not kinds or kind in kinds, 'Wrong content type for %s (%s)' % (url, kind))
        body = response.read(MAX_FILE + 1)
        check(0 < len(body) <= MAX_FILE, 'Unexpected size: ' + url)
        return body


class Controls(HTMLParser):
    def __init__(self):
        super().__init__()
        self.script = self.style = self.cta = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        check(tag != 'base', 'Base URL override in Zoom page.')
        if tag == 'script' and a.get('src'):
            self.script |= urljoin(LIVE, a['src']).split('?')[0] == LIVE + 'app.js'
        if tag == 'link' and 'stylesheet' in a.get('rel', '').split() and a.get('href'):
            self.style |= urljoin(LIVE, a['href']).split('?')[0] == LIVE + 'style.css'
        if tag == 'form' and a.get('id') == 'signup-form':
            self.cta = True


def inspect_page(data):
    ui = Controls()
    page = data['index.html'].decode('utf-8')
    ui.feed(page)
    ui.close()
    check(ui.script and ui.style and ui.cta and 'zoom' in page.lower(),
          'Missing Zoom signup form, stylesheet or script.')
    check(data['app.js'].strip() and data['style.css'].strip(), 'Empty Zoom asset.')


def download(base, files):
    result = {}
    total = 0
    for name, digest in files.items():
        url = base if name == 'index.html' else base + name
        body = fetch(url, name)
        check(sha(body) == digest, 'Checksum differs: ' + url)
        total += len(body)
        check(total <= MAX_TOTAL, 'Release too large.')
        result[name] = body
    inspect_page(result)
    return result


def identity(path):
    s = path.lstat()
    return s.st_dev, s.st_ino


def require_site(root):
    check(root.is_absolute() and root.is_dir() and root.resolve() == root, 'Unrecognized document root.')
    home = root / 'index.html'
    check(not home.is_symlink() and home.is_file() and b'kapukai' in home.read_bytes().lower(),
          'Expected Kapukai homepage missing. No installation allowed.')
    directory = root / 'join'
    check(directory.is_dir() and not directory.is_symlink() and directory.resolve() == directory,
          'Expected existing Join directory. Symlinks and alternate roots are refused.')
    page = directory / 'index.html'
    check(not page.is_symlink() and page.is_file() and b'kapukai' in page.read_bytes().lower(),
          'Existing branded Join page missing. No installation allowed.')
    check(identity(root)[0] == identity(directory)[0], 'Join is mounted on an unexpected filesystem.')
    return identity(directory), identity(page), sha(page.read_bytes())


def state(target, files):
    check(not target.is_symlink(), 'Destination is a symlink.')
    if not target.exists():
        return 'absent'
    check(target.is_dir(), 'Destination is occupied.')
    expected_dirs = {Path(name).parent.as_posix() for name in files} - {'.'}
    paths = set()
    for item in target.rglob('*'):
        path = item.relative_to(target).as_posix()
        check(not item.is_symlink(), 'Symlink in ' + str(target))
        if path in expected_dirs:
            check(item.is_dir(), 'Unexpected entry: ' + path)
        else:
            check(path in files and item.is_file() and item.stat().st_size <= MAX_FILE
                  and sha(item.read_bytes()) == files[path], 'Unexpected or changed file: ' + path)
        paths.add(path)
    check(paths == set(files) | expected_dirs, 'Directory contents differ from the release.')
    return 'exact'


def move_new(src, dst):
    # Linux renameat2 RENAME_NOREPLACE also refuses an empty destination created in a race.
    rename = getattr(ctypes.CDLL(None, use_errno=True), 'renameat2', None)
    check(rename is not None, 'Server needs Linux renameat2 for safe installation.')
    rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    rename.restype = ctypes.c_int
    if rename(-100, os.fsencode(src), -100, os.fsencode(dst), 1):
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code), str(dst))


def install_new(root, target, files, data, join_marker):
    check(identity(root)[0] == identity(root.parent)[0], 'Staging must be on the same filesystem.')
    # A private directory outside nginx holds the complete release until a single atomic rename.
    with tempfile.TemporaryDirectory(prefix='.kapukai-zoom-', dir=str(root.parent)) as tmp:
        stage = Path(tmp) / 'ready'
        stage.mkdir()
        stage.chmod(0o755)
        for name, content in data.items():
            path = stage / name
            path.parent.mkdir(exist_ok=True)
            path.parent.chmod(0o755)
            path.write_bytes(content)
            path.chmod(0o644)
        check(state(stage, files) == 'exact', 'Incomplete staging.')
        check(require_site(root) == join_marker, 'Join changed during preflight.')
        marker = identity(stage)
        # Pin the Join parent so a later symlink swap cannot redirect the install.
        join_fd = os.open(str(root / 'join'), os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY)
        try:
            st = os.fstat(join_fd)
            check(join_marker[0] == (st.st_dev, st.st_ino), 'Join parent changed.')
            pinned = Path('/proc/self/fd') / str(join_fd) / 'zoom'
            move_new(stage, pinned)
            try:
                check(state(pinned, files) == 'exact', 'Post-install files differ.')
                download(LIVE, files)
                check(require_site(root) == join_marker, 'Join page changed during verification.')
                check(identity(target) == marker and state(target, files) == 'exact',
                      'Destination changed during verification.')
            except BaseException as error:
                try:
                    check(identity(pinned) == marker and state(pinned, files) == 'exact',
                          'Destination changed. Manual inspection required.')
                    move_new(pinned, stage)
                except Exception as conflict:
                    raise RuntimeError('Verification failed (%s). Rollback blocked: %s' % (error, conflict)) from conflict
                raise RuntimeError('Verification failed (%s). Removed this new release only.' % error) from error
        finally:
            os.close(join_fd)


def release(manifest, mode, root=ROOT):
    check(mode in ('--check-only', '--publish', '--verify'), 'Invalid operation.')
    files = validate(manifest)
    join_marker = require_site(root)
    target = root / 'join' / 'zoom'
    locked = os.open(str(root), os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(locked, fcntl.LOCK_EX | fcntl.LOCK_NB)
        before = state(target, files)
        if before == 'exact':
            download(LIVE, files)
            return 'Already installed and verified. Site unchanged.'
        check(mode != '--verify', 'No installation at /join/zoom/.')
        fetch(LIVE, 'index.html', absent=True)
        check(identity(root)[0] == identity(root.parent)[0], 'Staging is on another filesystem.')
        check(Path('/proc/self/fd').is_dir(), 'Host needs /proc/self/fd for the guarded install.')
        check(hasattr(ctypes.CDLL(None), 'renameat2'), 'Safe installation requires Linux renameat2.')
        print('Checking the Zoom signup page and all three Vercel file hashes.')
        data = download(manifest['vercel_url'], files)
        if mode == '--check-only':
            return 'Preflight only. The route is available. Site unchanged.'
        print('Creating only /join/zoom/ and checking the public HTTPS response.')
        install_new(root, target, files, data, join_marker)
        return 'Installed and verified.'
    finally:
        os.close(locked)


def run_encoded(encoded, mode):
    try:
        raw = base64.b64decode(encoded, validate=True)
        manifest = json.loads(raw, object_pairs_hook=unique)
        validate(manifest)
        print(utc(), mode, 'manifest SHA-256', sha(raw))
        print('Source', manifest['vercel_url'])
        for key in ('source_commit', 'git_commit', 'vercel_deployment', 'deployment_id'):
            if key in manifest:
                print(key, json.dumps(manifest[key]))
        print('Destination', manifest['canonical_url'])
        # Finish verification or rollback even if an SSH client disconnects.
        signal.signal(signal.SIGHUP, signal.SIG_IGN)
        outcome = release(manifest, mode)
        print('PASS', utc(), outcome, len(manifest['files']), 'files.', LIVE)
        if mode != '--check-only':
            print('Review the signup choices in a browser before sharing. No signup was submitted.')
    except Exception as error:
        print('STOP', utc(), str(error))
        raise SystemExit(1)
