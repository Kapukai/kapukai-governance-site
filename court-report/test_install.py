"""Offline installer tests. Run python3 -B test_install.py on Linux."""
from pathlib import Path
from unittest.mock import patch
from email.message import Message
import io
import json
import os
import stat
import subprocess
import tempfile
import unittest
import urllib.error

import host_install as h

V = 'https://kapukai-court-report.vercel.app/court-report/'


def sample():
    sound = b'fLaCtest'
    result = {
        'index.html': b'<script type="module" src="/court-report/channel/player.js"></script><button id="music"></button>',
        'channel/player.js': b'el("music").onclick = sound;function sound(){audio.toggle()}',
        'channel/screen.js': b'export function program(){}',
        'channel/screen.css': b'body{}',
        'channel/tables.json': b'{}',
        'channel/civic-voices.flac': sound,
        'channel/voices.js': b'// civic-voices.flac ' + h.sha(sound).encode(),
    }
    result['channel/current.json'] = json.dumps({
        k: h.sha(result['channel/' + path])
        for k, path in [('view', 'screen.js'), ('data', 'tables.json'), ('style', 'screen.css')]}).encode()
    return result


class TestRelease(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.work = Path(scratch.name).resolve()
        self.root = self.work / 'site'
        self.root.mkdir()
        (self.root / 'index.html').write_text('Kapukai')
        self.target = self.root / 'court-report'
        self.data = sample()
        self.m = {'canonical_url': h.LIVE, 'vercel_url': V, 'files': {}}
        self.set_hashes()
        network = patch.object(h, 'fetch', side_effect=self.read)
        self.requests = network.start()
        self.addCleanup(network.stop)

    def set_hashes(self):
        self.m['files'] = {k: h.sha(v) for k, v in self.data.items()}

    def read(self, url, name, absent=False):
        self.assertTrue(url.startswith((h.LIVE, V)))
        if absent:
            self.assertFalse(self.target.exists())
            return None
        if url.startswith(h.LIVE):
            return (self.target / name).read_bytes()
        return self.data[name]

    def go(self, mode='--publish'):
        return h.release(self.m, mode, root=self.root)

    def test_preflight(self):
        self.assertIn('Preflight', self.go('--check-only'))
        self.assertEqual(list(self.work.iterdir()), [self.root])
        self.assertEqual(list(self.root.iterdir()), [self.root / 'index.html'])

    def test_verify_absent(self):
        with self.assertRaises(ValueError):
            self.go('--verify')
        self.requests.assert_not_called()

    def test_create_and_idempotence(self):
        self.go()
        self.assertEqual((self.root / 'index.html').read_text(), 'Kapukai')
        ino = h.identity(self.target)
        self.assertIn('Already installed', self.go())
        self.assertIn('verified', self.go('--verify'))
        self.assertEqual(h.identity(self.target), ino)
        for p in self.target.rglob('*'):
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o755 if p.is_dir() else 0o644)
        urls = [a[0][0] for a in self.requests.call_args_list]
        for base in [V, h.LIVE]:
            self.assertIn(base + '?brief=1', urls)
            self.assertIn(base + 'channel/civic-voices.flac', urls)
            self.assertIn(base + 'channel/screen.js?v=' + self.m['files']['channel/screen.js'], urls)

    def test_different_site(self):
        (self.root / 'index.html').write_text('Unrelated')
        with self.assertRaises(ValueError):
            self.go()
        self.requests.assert_not_called()

    def test_symlinks(self):
        self.target.symlink_to(self.work / 'missing')
        with self.assertRaises(ValueError):
            self.go()
        self.target.unlink()
        self.go()
        (self.target / 'channel' / 'x').symlink_to(self.root)
        with self.assertRaises(ValueError):
            self.go()
        self.assertTrue((self.target / 'channel' / 'x').is_symlink())

    def test_home_symlink(self):
        (self.root / 'index.html').rename(self.work / 'home')
        (self.root / 'index.html').symlink_to(self.work / 'home')
        with self.assertRaises(ValueError):
            self.go()

    def test_different_content(self):
        self.target.mkdir()
        f = self.target / 'index.html'
        f.write_text('another file')
        with self.assertRaises(ValueError):
            self.go()
        self.assertEqual(f.read_text(), 'another file')

    def test_origin_and_paths(self):
        for value in ['https://test.vercel.app/court-report/../', V.replace('https:', 'http:'),
                      V.replace('.app/', '.app.example.org/'), V + '?private=1']:
            with self.assertRaises(ValueError):
                h.validate(dict(self.m, vercel_url=value))
        for path in ['index.php', 'channel/../file.js', '/channel/b.js', 'fonts/.htaccess', 'channel/a.js?v=1']:
            with self.assertRaises(ValueError):
                h.validate(dict(self.m, files={**self.m['files'], path: '1' * 64}))
        with self.assertRaises(ValueError):
            h.validate(dict(self.m, canonical_url='https://other.example/'))

    def test_missing_handler(self):
        self.data['channel/player.js'] = b'// no handler'
        self.set_hashes()
        with self.assertRaisesRegex(ValueError, 'Music control'):
            self.go()
        self.assertFalse(self.target.exists())

    def test_mismatched_edition(self):
        self.data['channel/screen.js'] = b'new edition'
        self.set_hashes()
        with self.assertRaisesRegex(ValueError, 'Edition hash'):
            self.go()
        self.assertFalse(self.target.exists())

    def test_corrupt_source(self):
        self.data['channel/civic-voices.flac'] = b'broken audio'
        with self.assertRaisesRegex(ValueError, 'Checksum'):
            self.go()
        self.assertFalse(self.target.exists())

    def test_no_replace_race(self):
        original = h.move_new
        def race(a, b):
            b.mkdir()
            original(a, b)
        with patch.object(h, 'move_new', side_effect=race), self.assertRaises(FileExistsError):
            self.go()
        self.assertTrue(self.target.is_dir())
        self.assertEqual(list(self.target.iterdir()), [])

    def test_rollback_on_failed_live_audio(self):
        def read(url, *args, **kwargs):
            if url == h.LIVE + 'channel/civic-voices.flac':
                return b'corrupted'
            return self.read(url, *args, **kwargs)
        self.requests.side_effect = read
        with self.assertRaisesRegex(RuntimeError, 'Removed this new release only'):
            self.go()
        self.assertFalse(self.target.exists())
        self.assertEqual(list(self.work.iterdir()), [self.root])

    def test_rollback_does_not_remove_foreign_changes(self):
        def read(url, *args, **kwargs):
            if url == h.LIVE + '?brief=1':
                (self.target / 'extra').write_text('someone else')
                raise TimeoutError()
            return self.read(url, *args, **kwargs)
        self.requests.side_effect = read
        with self.assertRaisesRegex(RuntimeError, 'Rollback blocked'):
            self.go()
        self.assertEqual((self.target / 'extra').read_text(), 'someone else')

    def test_existing_not_rolled_back_on_outage(self):
        self.go()
        self.requests.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.go()
        self.assertEqual(h.state(self.target, self.m['files']), 'exact')

    def test_shell_no_remote_connection(self):
        # Substitute a local isolated interpreter and in-memory HTTPS stub for SSH.
        here = Path(__file__).resolve().parent
        shell = (here / 'install.sh').read_text()
        self.assertIn('-o StrictHostKeyChecking=yes', shell)
        script = self.work / 'install.sh'
        script.write_text(shell[:shell.index('/usr/bin/ssh')] + 'python3 -I -B -u - ' + shell[shell.index('| tee'):])
        helper = (here / 'host_install.py').read_text()
        helper = helper.replace('root=ROOT', 'root=Path(' + repr(str(self.root)) + ')')
        helper += '\nfake = %r\ndef fetch(url,name,absent=False): return None if absent else fake[name]\n' % self.data
        (self.work / 'host_install.py').write_text(helper)
        (self.work / 'release-manifest.json').write_text(json.dumps(self.m))
        for options in ([], ['--publish'], ['--verify']):
            run = subprocess.run(['bash', str(script)] + options, env=dict(os.environ, HOME=str(self.work)),
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
            self.assertIn(b'PASS ', run.stdout)
            self.assertEqual(self.target.exists(), bool(options))

    def test_actual_artifact_if_available(self):
        base = Path(__file__).resolve().parent
        root = next((p / 'public/court-report' for p in [base, base.parent / 'court-report']
                     if (p / 'public/court-report/index.html').is_file()), None)
        if not root:
            self.skipTest('No static artifact in this standalone installer package')
        self.data = {f.relative_to(root).as_posix(): f.read_bytes() for f in root.rglob('*') if f.is_file()}
        self.set_hashes()
        self.go()
        self.go('--verify')


class TestFetch(unittest.TestCase):
    def test_mime_and_response(self):
        for kind, ok in [('application/javascript', True), ('text/html', False), ('application/octet-stream', False)]:
            response = io.BytesIO(b'hello')
            response.status = 200
            response.geturl = lambda: V
            response.headers = Message()
            response.headers['Content-Type'] = kind
            with patch('urllib.request.OpenerDirector.open', return_value=response):
                if ok:
                    self.assertEqual(h.fetch(V, 'channel/player.js'), b'hello')
                else:
                    with self.assertRaises(ValueError):
                        h.fetch(V, 'channel/player.js')

    def test_absence_only_if_404_or_410(self):
        for code in [200, 301, 401, 403, 404, 410, 500]:
            with patch('urllib.request.OpenerDirector.open',
                       side_effect=urllib.error.HTTPError(h.LIVE, code, 'test', {}, None)):
                if code in (404, 410):
                    self.assertIsNone(h.fetch(h.LIVE, 'index.html', absent=True))
                else:
                    with self.assertRaises(ValueError):
                        h.fetch(h.LIVE, 'index.html', absent=True)


if __name__ == '__main__':
    unittest.main()
