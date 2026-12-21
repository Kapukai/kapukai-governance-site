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
LIVE = 'https://kapukai.org/court-report/'
SOURCE = r'https://[a-z0-9][a-z0-9-]{0,62}\.vercel\.app/court-report/'
MAX_FILE = 32 * 1024 * 1024
MAX_TOTAL = 100 * 1024 * 1024
MIME = {'.js': ('text/javascript', 'application/javascript', 'application/x-javascript'),
        '.css': ('text/css',), '.html': ('text/html',), '.jpg': ('image/jpeg',)}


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
    check(isinstance(files, dict) and 1 <= len(files) <= 180, 'Invalid file count.')
    for name, digest in files.items():
        check(name in {'index.html', 'channel/court-report-fy2026.jpg'} or re.fullmatch(
            r'(?:channel|fonts)/[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:js|css|json|flac|ttf|woff2?|png|svg|txt|mp3|mp4)', name),
            'Unapproved file path: ' + str(name))
        check(re.fullmatch(r'[0-9a-f]{64}', digest), 'Invalid hash for ' + name)
    required = {'index.html', 'channel/current.json', 'channel/player.js', 'channel/screen.js',
                'channel/screen.css', 'channel/tables.json', 'channel/civic-voices.flac'}
    check(required <= files.keys(), 'Incomplete report: ' + ', '.join(sorted(required - files.keys())))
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
        self.music = self.module = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'button' and a.get('id') == 'music' and 'disabled' not in a:
            self.music = True
        if tag == 'script' and a.get('type') == 'module' and a.get('src'):
            self.module |= urljoin(LIVE, a['src']).split('?')[0] == LIVE + 'channel/player.js'


def inspect_report(data, files):
    ui = Controls()
    ui.feed(data['index.html'].decode('utf-8'))
    player = data['channel/player.js'].decode('utf-8')
    check(ui.music and ui.module and re.search(r"""el\(["']music["']\)\s*\.onclick\s*=\s*sound\b""", player)
          and 'audio.toggle()' in player, 'Missing Music control, player module or sound handler.')
    edition = json.loads(data['channel/current.json'])
    for key, filename in [('data', 'tables.json'), ('view', 'screen.js'), ('style', 'screen.css')]:
        check(edition[key] == files['channel/' + filename], 'Edition hash mismatch: ' + filename)
    js = b'\n'.join(content for path, content in data.items() if path.endswith('.js'))
    for name, content in data.items():
        if name.endswith('.flac'):
            check(content.startswith(b'fLaC') and Path(name).name.encode() in js and files[name].encode() in js,
                  'Missing or mismatched music bank: ' + name)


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
    inspect_report(result, files)
    # Check the actual brief URL and the versioned URLs requested by the player.
    check(sha(fetch(base + '?brief=1', 'index.html')) == files['index.html'], 'Brief URL differs.')
    for path in ('channel/tables.json', 'channel/screen.css', 'channel/screen.js'):
        check(sha(fetch(base + path + '?v=' + files[path], path)) == files[path],
              'Versioned asset differs: ' + path)
    return result


def identity(path):
    s = path.lstat()
    return s.st_dev, s.st_ino


def require_site(root):
    check(root.is_absolute() and root.is_dir() and root.resolve() == root, 'Unrecognized document root.')
    home = root / 'index.html'
    check(not home.is_symlink() and home.is_file() and b'kapukai' in home.read_bytes().lower(),
          'Expected Kapukai homepage missing. No installation allowed.')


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


def install_new(root, target, files, data):
    check(identity(root)[0] == identity(root.parent)[0], 'Staging must be on the same filesystem.')
    # A private directory outside nginx holds the complete release until a single atomic rename.
    with tempfile.TemporaryDirectory(prefix='.court-report-', dir=str(root.parent)) as tmp:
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
        require_site(root)
        marker = identity(stage)
        move_new(stage, target)
        try:
            check(state(target, files) == 'exact', 'Post-install files differ.')
            download(LIVE, files)
            check(identity(target) == marker and state(target, files) == 'exact',
                  'Destination changed during verification.')
        except BaseException as error:
            try:
                check(identity(target) == marker and state(target, files) == 'exact',
                      'Destination changed. Manual inspection required.')
                move_new(target, stage)
            except Exception as conflict:
                raise RuntimeError('Verification failed (%s). Rollback blocked: %s' % (error, conflict)) from conflict
            raise RuntimeError('Verification failed (%s). Removed this new release only.' % error) from error


def release(manifest, mode, root=ROOT):
    check(mode in ('--check-only', '--publish', '--verify'), 'Invalid operation.')
    files = validate(manifest)
    require_site(root)
    target = root / 'court-report'
    locked = os.open(str(root), os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(locked, fcntl.LOCK_EX | fcntl.LOCK_NB)
        before = state(target, files)
        if before == 'exact':
            download(LIVE, files)
            return 'Already installed and verified. Site unchanged.'
        check(mode != '--verify', 'No installation at /court-report/.')
        fetch(LIVE, 'index.html', absent=True)
        check(identity(root)[0] == identity(root.parent)[0], 'Staging is on another filesystem.')
        check(hasattr(ctypes.CDLL(None), 'renameat2'), 'Safe installation requires Linux renameat2.')
        print('Checking the Vercel report, media, Music control and all file hashes.')
        data = download(manifest['vercel_url'], files)
        if mode == '--check-only':
            return 'Preflight only. The route is available. Site unchanged.'
        print('Creating only /court-report/ and checking the public HTTPS response.')
        install_new(root, target, files, data)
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
            print('Open the URL, select Music and check sound and advancing slides before sharing.')
    except Exception as error:
        print('STOP', utc(), str(error))
        raise SystemExit(1)
