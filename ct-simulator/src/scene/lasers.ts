/**
 * Konumlandırma lazerleri: üstten gelen eksenel ve orta hat çizgisi, yanlardan gelen eksenel ve
 * yükseklik çizgisi, açıklığın içindeki tarama düzlemi çizgisi. Malzeme gölgelendiricisine dünya
 * koordinatında düzlem–yüzey kesişimi olarak eklenir; yalnızca lazer kaynağına bakan yüzeyler
 * aydınlanır, böylece çizgi vücudun kıvrımını gerçekteki gibi izler.
 */
import * as THREE from 'three';
import { H_ISO, LASER_EXT_Z } from './dims';

export const laserUniforms = {
  uLaserOn: { value: 1 },
  uLaserZ: { value: LASER_EXT_Z },
  uIsoY: { value: H_ISO },
  uInternal: { value: 0 },
};

export function withLasers<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, laserUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLaserW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLaserW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vLaserW;
uniform float uLaserOn; uniform float uLaserZ; uniform float uIsoY; uniform float uInternal;
// ince çekirdek + çevresinde zayıf hale; uzaktan bakınca kaybolmadan incelir
vec2 laserLine(float d){
  float w = 0.0008, fw = max(fwidth(d), 1e-5), a = abs(d);
  float core = clamp((w + fw * 0.6 - a) / fw, 0.0, 1.0) * clamp(2.6 * w / fw, 0.5, 1.0);
  return vec2(core, exp(-a / 0.0045) * 0.3);
}`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
if (uLaserOn > 0.5) {
  vec3 Nw = inverseTransformDirection(normal, viewMatrix);
  float top = smoothstep(0.03, 0.3, dot(Nw, normalize(vec3(0.0, uIsoY + 0.85, uLaserZ) - vLaserW)));
  float side = smoothstep(0.03, 0.3, dot(Nw, normalize(vec3(sign(vLaserW.x) * 0.8, uIsoY, uLaserZ) - vLaserW)));
  float dz = vLaserW.z - uLaserZ;
  float reach = smoothstep(-0.02, 0.0, dz) * (1.0 - smoothstep(0.45, 0.95, dz)) * step(0.35, vLaserW.y);
  vec2 l = laserLine(dz) * max(top, side) * step(abs(vLaserW.x), 0.5) * step(0.45, vLaserW.y);
  l = max(l, laserLine(vLaserW.x) * top * reach);
  l = max(l, laserLine(vLaserW.y - uIsoY) * side * reach);
  l = max(l, uInternal * laserLine(vLaserW.z) * step(length(vLaserW.xy - vec2(0.0, uIsoY)), 0.41) * max(clamp(Nw.y, 0.0, 1.0), abs(Nw.x)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.16, 0.12), l.x * 0.95);
  gl_FragColor.rgb += vec3(0.75, 0.05, 0.03) * l.y;
}`,
      );
  };
  return m;
}
