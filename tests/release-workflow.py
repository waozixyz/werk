"""Exercise the release gates without fetching, signing or publishing anything."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'release'))
import assets
import publish
import source
import version


class Release(unittest.TestCase):
    held = '## Unreleased\n\n- Pending\n\n## [1.2.3]\n\n- Candidate\n'
    ready = '## [1.2.3] - 2026-11-23\n\n- Ready\n\n## [1.2.2]\n- Old'

    def test_android_signer_formats(self):
        checks = runpy.run_path(str(Path(__file__).with_name('signed-upgrade.py')))
        from apk_signer import SIGNER, certificate_digest
        for label in ('Signer #1', 'V2 Signer:', 'V3.0 Signer:', 'V3.1 Signer:'):
            row = f'{label} certificate SHA-256 digest: {SIGNER}'
            self.assertEqual(certificate_digest(row), SIGNER)
            with patch.object(subprocess, 'check_output', return_value=row):
                checks['verify_apk'](Path('fixture.apk'))
            for invalid in ('', row[:-1], row + '\n' + row, row.replace(SIGNER, '0' * 64),
                            row.replace(label, 'Unknown:'), row.replace('certificate', 'public key')):
                with patch.object(subprocess, 'check_output', return_value=invalid), self.assertRaises(SystemExit):
                    checks['verify_apk'](Path('fixture.apk'))

    def test_reject_other_signer_before_reading_apk(self):
        script = Path(__file__).resolve().parents[1] / 'packaging/android/sign.sh'
        with tempfile.TemporaryDirectory() as tmp:
            store = Path(tmp) / 'fixture.p12'
            output = Path(tmp) / 'output.apk'
            env = dict(os.environ, KEY_ALIAS='fixture', KEYSTORE_PASSWORD='synthetic',
                       WERK_RELEASE_KEYSTORE=str(store))
            subprocess.run(['keytool', '-genkeypair', '-keystore', store, '-storepass:env',
                            'KEYSTORE_PASSWORD', '-alias', 'fixture', '-keyalg', 'EC',
                            '-dname', 'CN=Fixture'], env=env, check=True)
            result = subprocess.run(['sh', script, 'absent.apk', output], env=env,
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('differs from public Pass', result.stderr)
            self.assertFalse(output.exists())

    def test_reject_substituted_baseline(self):
        checks = runpy.run_path(str(Path(__file__).with_name('signed-upgrade.py')))
        with self.assertRaisesRegex(SystemExit, 'checksum'):
            checks['check_baseline'](Path(__file__))

    def test_release_transition(self):
        self.assertEqual(version.new_tag('', self.held, '1.2.3'), '')
        self.assertEqual(version.new_tag(self.held, self.ready, '1.2.3'), 'v1.2.3')
        self.assertEqual(version.new_tag(self.ready, '## Unreleased\n- Change\n' + self.ready, '1.2.3'), '')
        self.assertEqual(version.release_notes(self.ready, '1.2.3'), '- Ready')
        with self.assertRaises(ValueError):
            version.new_tag(self.ready, self.ready.replace('1.2.3', '1.2.1'), '1.2.1')
        for invalid in [self.held, self.ready.replace('11-23', '11-31'), self.ready.replace('- Ready', ''),
                        self.ready.replace('1.2.3', '1.2.4')]:
            with self.assertRaises(ValueError):
                version.release_notes(invalid, '1.2.3')

    def test_corrected_release_needs_explicit_matching_request(self):
        self.assertEqual(version.new_tag(self.ready, self.ready, '1.2.3'), '')
        self.assertEqual(version.new_tag(self.ready, self.ready, '1.2.3', 'v1.2.3'), 'v1.2.3')
        with self.assertRaises(ValueError):
            version.new_tag(self.ready, self.ready, '1.2.3', 'v1.2.4')
        with self.assertRaises(ValueError):
            version.new_tag(self.held, self.held, '1.2.3', 'v1.2.3')

    def test_version_update_increments_android_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'version.ts').write_text('export const version = "1.2.2";\n')
            (root / 'Makefile').write_text('VERSION_CODE ?= 42\n')
            (root / 'CHANGELOG.md').write_text(self.held)
            with self.assertRaises(ValueError):
                version.update_version(root)
            self.assertEqual(version.app_version(root), '1.2.2')
            (root / 'CHANGELOG.md').write_text(self.ready)
            version.update_version(root)
            version.update_version(root)
            self.assertEqual(version.app_version(root), '1.2.3')
            self.assertEqual((root / 'Makefile').read_text(), 'VERSION_CODE ?= 43\n')

    def test_only_the_same_tag_on_both_servers(self):
        sha = 'a' * 40
        ref = 'refs/tags/v1.2.3'
        event = dict(GITHUB_EVENT_NAME='push', GITHUB_REPOSITORY='waozixyz/werk', GITHUB_SHA=sha, GITHUB_REF=ref)
        with patch.dict(os.environ, event), patch.object(version, 'app_version', return_value='1.2.3'), \
                patch.object(Path, 'read_text', return_value=self.ready), patch.object(version, 'git') as git:
            git.side_effect = [sha, f'{sha}\t{ref}', f'{"b" * 40}\t{ref}\n{sha}\t{ref}^{{}}']
            self.assertEqual(version.verify_tag(), ('1.2.3', '- Ready'))
            for answers in [[sha, ''], [sha, f'{sha}\t{ref}', f'{"b" * 40}\t{ref}'], ['c' * 40]]:
                git.side_effect = answers
                with self.assertRaises(ValueError):
                    version.verify_tag()
            for key, value in [('GITHUB_EVENT_NAME', 'pull_request'), ('GITHUB_REF', 'refs/heads/master'),
                               ('GITHUB_REPOSITORY', 'other/werk'), ('GITHUB_REF', 'refs/tags/v1.2.4')]:
                with patch.dict(os.environ, {key: value}), self.assertRaises(ValueError):
                    version.verify_tag()

    def test_dated_master_requires_matching_release_intent_and_both_tips(self):
        sha = 'a' * 40
        ref = 'refs/heads/master'
        event = dict(GITHUB_EVENT_NAME='push', GITHUB_REPOSITORY='waozixyz/werk', GITHUB_SHA=sha,
                     GITHUB_REF=ref, RELEASE_TAG='v1.2.3')
        with patch.dict(os.environ, event), patch.object(version, 'app_version', return_value='1.2.3'), \
                patch.object(Path, 'read_text', return_value=self.ready), patch.object(version, 'git') as git:
            git.side_effect = [sha, f'{sha}\t{ref}', f'{sha}\t{ref}']
            self.assertEqual(version.verify_tag(), ('1.2.3', '- Ready'))
            git.side_effect = [sha, f'{sha}\t{ref}', f'{"b" * 40}\t{ref}']
            with self.assertRaises(ValueError):
                version.verify_tag()
            with patch.dict(os.environ, RELEASE_TAG='v1.2.4'), self.assertRaises(ValueError):
                version.verify_tag()

    def test_prepare_portable_keys_before_install(self):
        script = Path(source.__file__).with_name('prepare.py')
        sdk = script.parents[3] / source.SDK
        with patch.object(subprocess, 'run', side_effect=RuntimeError('stop before install')) as run:
            with self.assertRaisesRegex(RuntimeError, 'stop before install'):
                runpy.run_path(str(script))
        run.assert_called_once_with(['sh', 'modules/oqs/prepare.sh'], cwd=sdk, check=True)

    def test_one_fetch_per_dependency(self):
        tree = '160000 commit old\tmodules/ui\n160000 commit fixed\tsrc/compiler'
        modules = '''[submodule "modules/ui"]
path = modules/ui
url = https://git.waozi.xyz/ziran/ui.git
[submodule "src/compiler"]
path = src/compiler
url = https://git.waozi.xyz/ziran/ziran-compiler.git'''
        packages = {'ziran/ui': {'commit': 'new'}, 'ziran/spreadsheet': {'commit': 'sheet'}}
        plan = source.dependencies(tree, modules, {'waozi/auth': 'auth'}, packages)
        self.assertEqual(plan, {'ziran/ziran/modules/ui': ('ziran/ui', 'new'), 'ziran/ziran/src/compiler': ('ziran/ziran-compiler', 'fixed'),
                                'ziran/ziran/modules/spreadsheet': ('ziran/spreadsheet', 'sheet'), 'waozi/auth': ('waozi/auth', 'auth')})
        with self.assertRaises(ValueError):
            source.dependencies(tree, modules, {'waozi/werkzeug': 'stale'}, packages)

    def test_compiler_checkout_uses_pinned_frontends_and_shared_jvm(self):
        tree = '160000 commit abc\tfrontends/c99\n160000 commit def\tshared/jvm'
        modules = ('[submodule "frontends/c99"]\npath = frontends/c99\n'
                   'url = https://git.waozi.xyz/ziran/ziran-compiler-c99.git\n'
                   '[submodule "shared/jvm"]\npath = shared/jvm\nurl = ../ziran-compiler-jvm.git')
        self.assertEqual(source.compiler_parts(tree, modules), {
            'frontends/c99': ('ziran/ziran-compiler-c99', 'abc'), 'shared/jvm': ('ziran/ziran-compiler-jvm', 'def')})
        with self.assertRaises(ValueError):
            source.compiler_parts(tree, modules.replace('path = shared/jvm', 'path = ../other'))
        with self.assertRaises(ValueError):
            source.compiler_parts(tree, modules.split('[submodule "shared/jvm"]')[0])

    def test_shared_module_keeps_guest_trees(self):
        current, older, second = 'a' * 40, 'b' * 40, 'c' * 40
        locks = [{'packages': {'ziran/json': {'commit': sha, 'source': '../../ziran/ziran/modules/json'}}}
                 for sha in [older, older, second, current]]
        with tempfile.TemporaryDirectory() as tmp, patch.object(source, 'git', return_value=current) as git:
            source.take(Path(tmp), 'ziran/json', current, source.guest_revisions(locks)['ziran/json'])
            fetch, = [call.args for call in git.call_args_list if call.args[1] == 'fetch']
            self.assertEqual(fetch[-3:], (current, older, second))
            git.assert_any_call(Path(tmp), 'checkout', '-q', '--detach', current)
            for sha in [older, second]:
                git.assert_any_call(Path(tmp), 'cat-file', '-e', sha + '^{tree}')

    def test_guest_must_use_assembled_sdk(self):
        lock = {'packages': {'ziran/app': {'commit': 'a' * 40, 'source': '../../ziran/modules/app'}}}
        with self.assertRaisesRegex(ValueError, 'ziran/ziran/modules/app'):
            source.guest_revisions([lock])

    def test_draft_release_is_explicit_and_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(publish, 'verify_files'), \
                patch.object(publish, 'verify_tag', return_value=('1.2.3', 'notes')), \
                patch.object(publish, 'git') as git, patch.object(publish.subprocess, 'run') as run:
            run.return_value.returncode = 1
            for trailer in ('true', ''):
                git.return_value = trailer
                publish.publish(Path(tmp))
                command = run.call_args.args[0]
                self.assertEqual(command[:4], ['gh', 'release', 'create', 'v1.2.3'])
                self.assertEqual('--draft' in command, bool(trailer))
            git.return_value = 'invalid'
            with self.assertRaises(ValueError):
                publish.publish(Path(tmp))

    def test_release_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for name in assets.names:
                (folder / name).write_bytes(name.encode())
            with patch.object(assets, 'release_notes', return_value='Example'), patch.object(sys, 'argv', ['assets', tmp]):
                assets.main()
            publish.verify_files(folder)
            self.assertEqual(len(list(folder.iterdir())), 23)
            for edition in ('', '-fdroid', '-gplay', '-arm64-v8a', '-armeabi-v7a'):
                self.assertIn(f'werk-android{edition}.apk', assets.names)
                self.assertIn(f'werk-{assets.version}{edition}.apk', assets.names)
            cast = json.loads((folder / 'appcast.json').read_text())
            for channel, name in assets.channels.items():
                self.assertEqual(cast['channels'][channel]['sha256'], assets.digest(folder / name))
            target = folder / 'werk.zx'
            target.write_bytes(b'changed')
            with self.assertRaises(ValueError):
                publish.verify_files(folder)
            target.unlink()
            with self.assertRaises(ValueError):
                publish.verify_files(folder)


if __name__ == '__main__':
    unittest.main()
