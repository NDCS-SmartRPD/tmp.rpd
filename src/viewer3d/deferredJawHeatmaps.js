import * as THREE from 'three';
import { occlusionColorArray, surveyColorArray } from './vertexColors.js';

// Preserve the displayed mesh, vertex order, transforms, visibility and controls.
// Only update colour variants after native results are ready; never reparse STL.
export function applyDeferredJawHeatmaps(mesh, variants, surface) {
  const base = variants?.[0];
  const count = base?.attributes?.position?.count;
  if (!count || !surface) return false;
  let applied = false;
  for (const [field, index, decode] of [
    ['occlusion_values', 1, occlusionColorArray], ['surveying_values', 2, surveyColorArray],
  ]) {
    const bytes = surface[field]?.data;
    if (!bytes?.length) continue;
    if (bytes.length !== count * 16) {
      console.warn(`[viewer3D] ${field} vertex count mismatch; retaining scan colours`);
      continue;
    }
    const geometry = variants[index] || (variants[index] = base.clone());
    geometry.setAttribute('color', new THREE.BufferAttribute(decode(count, bytes), 3));
    applied = true;
  }
  return applied;
}
