import json
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
PUBLIC_FILES = {
    "index.html", "deadlines.html", "manifest.webmanifest", "sw.js",
    "console.css", "dashboard.js", "theme.js", "terminal.js", "terminal.css",
    "command.js", "command.css", "release.js", "release.css",
    "playback.js", "playback.css", "motion.js", "motion.css",
    "operations.css", "weekly.js", "weekly.css", "matrix.js", "matrix.css",
    "favicon.ico", "favicon.svg", "favicon-16.png", "favicon-32.png",
    "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png",
    "fonts/fonts.css", "fonts/ibm-plex-mono-OFL.txt", "fonts/oswald-OFL.txt",
    "fonts/ibm-plex-mono-cyrillic.woff2", "fonts/ibm-plex-mono-latin.woff2",
    "fonts/oswald-cyrillic.woff2", "fonts/oswald-latin.woff2",
}


class SiteAssetsTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.site = Path(temp.name) / "vor2026-dashboard"
        subprocess.run(["bash", "scripts/build_site.sh", str(self.site)], cwd=ROOT, check=True)

    def test_only_public_assets_are_deployed(self):
        files = {f.relative_to(self.site).as_posix() for f in self.site.rglob("*") if f.is_file()}
        self.assertEqual(files - {"robots.txt"}, PUBLIC_FILES)
        manifest = json.loads((self.site / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(manifest["start_url"], "./")
        self.assertEqual(manifest["scope"], "./")
        self.assertEqual(manifest["theme_color"], "#090607")
        self.assertEqual(manifest["background_color"], "#090607")
        for icon in manifest["icons"]:
            self.assertIn(icon["src"], files)

    def test_installed_worker_serves_each_page_and_its_assets_offline(self):
        # Exercise the deployed worker in a subdirectory, as on GitHub Pages.
        script = """
        const fs = require('node:fs');
        const vm = require('node:vm');
        const assert = require('node:assert/strict');
        const base = new URL('https://example.test/vor2026-dashboard/');
        const handlers = {};
        const store = new Map();
        const key = request => new URL(request.url || request, base).href;
        const cache = {
          async addAll(items) {
            for (const item of items) {
              const url = key(item);
              assert.ok(url.startsWith(base.href));
              const file = url.slice(base.href.length) || 'index.html';
              assert.ok(fs.statSync(file).size > 0);
              store.set(url, file);
            }
          },
          async match(request) { return store.get(key(request)); }
        };
        vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), {
          URL, location: base, caches: { open: async () => cache, match: cache.match },
          fetch: async () => { throw new Error('offline'); },
          self: { addEventListener(name, fn) { handlers[name] = fn; }, skipWaiting() {} }
        });
        (async () => {
          await new Promise(resolve => handlers.install({ waitUntil: resolve }));
          for (const [url, file] of store) {
            const request = { url, method: 'GET', mode: file.endsWith('.html') ? 'navigate' : 'cors' };
            const response = await new Promise(resolve => handlers.fetch({request, respondWith: resolve}));
            assert.equal(response, file, url);
          }
          console.log(JSON.stringify(Array.from(store.keys(), url => url.slice(base.href.length) || './')));
        })().catch(error => { console.error(error); process.exitCode = 1; });
        """
        urls = json.loads(subprocess.check_output(["node", "-e", script], cwd=self.site, text=True))
        self.assertEqual(set(urls), (PUBLIC_FILES - {"sw.js"}) | {"./"})


if __name__ == "__main__":
    unittest.main()
