// Rebuild the archived viewer with paint-observation hooks only. No loading changes.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  cp = require('node:child_process');
const root = path.resolve(process.argv[2] || ''),
  destination = path.resolve(__dirname, '../dist/diagnostics');
const revision = '27e17c3557bcde0208078bc4c6b4bfdd25eb9c55';
if (cp.execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8'
}).trim() !== revision) throw Error('Exact archived revision required');
const source = path.join(root, 'src/viewer3d/index.js'),
  original = fs.readFileSync(source, 'utf8');
const needle = '    rebuildObjectsPanel();\n  }\n\n  // Fetches the four slots';
const hook = `    rebuildObjectsPanel();
    // Observation-only hook for the signed-in diagnostic comparison iframe.
    if (window.__networkDiagnosticsEnabled) {
      renderer.render(scene, camera);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const vertices = parentObject.children.filter(mesh => mesh.isMesh && !mesh.userData?.isDesignSlot && !mesh.name?.includes('surface'))
        .reduce((total, mesh) => total + (mesh.geometry?.attributes?.position?.count || 0), 0);
      addViewerLoadTiming('first scan frame', performance.now() - window.__diagnosticScanStartedAt);
      window.dispatchEvent(new CustomEvent('smartrpd:scan-visible', {detail:{vertices}}));
    }
  }

  // Fetches the four slots`;
const normalized = original.replace(/\r\n/g, '\n');
if (!normalized.includes(needle)) throw Error('Archived observation point changed');
try {
  fs.writeFileSync(source, normalized.replace(needle, hook));
  cp.execFileSync(process.execPath, [require.resolve('webpack/bin/webpack.js', {
    paths: [root]
  }), '--mode', 'production'], {
    cwd: root,
    stdio: 'inherit'
  });
  fs.mkdirSync(destination, {
    recursive: true
  });
  const name = 'before-27e17c3.js';
  fs.writeFileSync(path.join(destination, name), fs.readFileSync(path.join(root, 'dist/bundle.js'), 'utf8').replace('bundle.js.LICENSE.txt', name + '.LICENSE.txt'));
  fs.copyFileSync(path.join(root, 'dist/bundle.js.LICENSE.txt'), path.join(destination, name + '.LICENSE.txt'));
  console.log('Archived asset SHA-256: ' + crypto.createHash('sha256').update(fs.readFileSync(path.join(destination, name))).digest('hex'));
} finally {
  fs.writeFileSync(source, original);
}
