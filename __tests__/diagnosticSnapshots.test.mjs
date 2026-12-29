import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {VIEWER_SNAPSHOTS} from '../src/js/shared/diagnosticSnapshots.js';
test('pinned comparison assets match manifest hashes and source revisions',()=>{const root=path.resolve('.'),manifest=JSON.parse(fs.readFileSync(path.join(root,'dist/diagnostics/manifest.json'),'utf8'));for(const item of manifest.snapshots){expect(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'dist/diagnostics',item.file))).digest('hex')).toBe(item.sha256);expect(VIEWER_SNAPSHOTS[item.variant].revision).toBe(item.revision);}const normalize=s=>s.replace(/\/\*! For license information please see .*? \*\//,'').replace(/\r\n/g,'\n');expect(normalize(fs.readFileSync(VIEWER_SNAPSHOTS.current.asset,'utf8'))).toBe(normalize(fs.readFileSync('dist/bundle.js','utf8')));});
