/** Sahne deneme sayfası: `npx vite --port 4181` → /scripts/lab/scene.html (yalnızca geliştirme). */
import { SceneController } from '../../src/scene/SceneController';
import { machine } from '../../src/app/machine';

const c = new SceneController(document.getElementById('h')!);
c.fixedScale = 1;
Object.assign(window as unknown as Record<string, unknown>, { ctrl: c, machine });
