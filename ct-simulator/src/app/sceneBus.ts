/** 3B sahneye arayüzden komut göndermek için küçük köprü (sahne React ağacının başka yerinde). */
import type { CameraPreset, SceneController } from '../scene/SceneController';

let ctrl: SceneController | null = null;
let pending: CameraPreset | null = null;

export function bindScene(c: SceneController | null) {
  ctrl = c;
  if (c && pending) {
    c.setPreset(pending);
    pending = null;
  }
}
export function cameraPreset(p: CameraPreset) {
  if (ctrl) ctrl.setPreset(p);
  else pending = p;
}
/** Cihaz parçalarının ekrandaki konumları (öğretici etiketler için). */
export const sceneAnchors = () => ctrl?.anchors() ?? [];
