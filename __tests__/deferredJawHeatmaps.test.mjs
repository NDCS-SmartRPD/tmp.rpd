import * as THREE from 'three';
import { applyDeferredJawHeatmaps } from '../src/viewer3d/deferredJawHeatmaps.js';
function geometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  return g;
}
test('late heatmaps preserve the displayed geometry, transforms and vertex order', () => {
  const base = geometry(), mesh = new THREE.Mesh(base), variants = [base, base.clone()];
  mesh.position.set(7, 8, 9); mesh.visible = false;
  const rgba = Array.from(new Uint8Array(new Float32Array([1,1,1,1,1,0,0,1,0,1,0,1]).buffer));
  expect(applyDeferredJawHeatmaps(mesh, variants, { surveying_values: { data: rgba } })).toBe(true);
  expect(mesh.geometry).toBe(base); expect(mesh.visible).toBe(false);
  expect(mesh.position.toArray()).toEqual([7, 8, 9]);
  expect(variants[2].attributes.position.array).toEqual(base.attributes.position.array);
  expect(variants[2].attributes.color.count).toBe(3);
});
test('mismatched heatmap vertices never alter the scan', () => {
  const base = geometry(), mesh = new THREE.Mesh(base), variants = [base];
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  expect(applyDeferredJawHeatmaps(mesh, variants, { occlusion_values: { data: [1,2,3,4] } })).toBe(false);
  expect(variants).toHaveLength(1); expect(mesh.geometry).toBe(base); warn.mockRestore();
});
