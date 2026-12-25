/** 3B sahneye arayüzden komut göndermek için küçük köprü (sahne React ağacının başka yerinde). */
import type { CameraPreset } from '../scene/SceneController';

type Fn = (p: CameraPreset) => void;
let fn: Fn | null = null;
let pending: CameraPreset | null = null;

export function bindCamera(f: Fn | null) {
  fn = f;
  if (f && pending) {
    f(pending);
    pending = null;
  }
}
export function cameraPreset(p: CameraPreset) {
  if (fn) fn(p);
  else pending = p;
}
