import { useEffect } from 'react';
import { rememberMode, useApp, type AppMode, type ViewMode } from './state/store';
import { machine, onMachineUi, startMachineLoop } from './app/machine';
import { TopBar } from './ui/TopBar';
import { RoomView } from './ui/RoomView';
import { ViewerWorkspace } from './ui/viewer/ViewerWorkspace';
import { PhysicsView } from './ui/physics/PhysicsView';
import { FormationView } from './ui/formation/FormationView';
import { StatusBar } from './ui/StatusBar';
import { Glossary } from './ui/Glossary';
import { EasyHead } from './easy/ui/Head';
import { EasyPanel } from './easy/ui/Panel';
import { EasyStage, easyRoomVisible } from './easy/ui/Stage';
import { useEasy } from './easy/store';
import * as flow from './easy/flow';
import * as controller from './app/controller';
import * as data from './app/data';
import './easy/easy.css';

// Otomasyon/test kancası (konsoldan erişim için)
(window as unknown as Record<string, unknown>).__simct = { useApp, useEasy, machine, controller, data, flow };

/** Modlar arasında geçiş: hasta, ön görüntü ve çekimler korunur. */
export function switchMode(mode: AppMode, view?: ViewMode) {
  const s = useApp.getState();
  machine.timeScale = 1;
  machine.manualH = 0;
  if (mode === 'pro') {
    controller.setAutoSkipWait(false);
    machine.cover = 'opaque';
  }
  s.set({ mode, view: view ?? (mode === 'pro' && s.series.length ? 'viewer' : 'room') });
  rememberMode(mode);
}

export default function App() {
  const view = useApp((s) => s.view);
  const mode = useApp((s) => s.mode);
  const topoDone = useApp((s) => s.topo.status === 'done');
  const step = useEasy((s) => s.step);
  const tab = useEasy((s) => s.tab);
  const parts = useEasy((s) => s.parts);
  const glossary = useEasy((s) => s.glossary);
  useEffect(() => {
    startMachineLoop();
    return onMachineUi(() => {
      const m = machine;
      useApp.setState({
        hw: { tableH: m.tableH, tableT: m.tableT, rotor: m.rotorSpeed, beam: m.beam, lasers: m.lasers, cover: m.cover, interlock: m.interlockMsg, patientT: m.patientT },
      });
    });
  }, []);
  const easy = mode === 'easy';
  const room = easy ? easyRoomVisible(step, topoDone) : view === 'room';
  return (
    <div className={'app' + (easy ? ` easy at-${step} tab-${tab}${parts ? ' parts' : ''}` : '')}>
      {easy ? <EasyHead toPro={() => switchMode('pro')} /> : <TopBar toEasy={() => switchMode('easy')} />}
      <div className="main">
        <div style={{ position: 'absolute', inset: 0, visibility: room ? 'visible' : 'hidden' }}>
          <RoomView active={room} easy={easy} />
        </div>
        {easy && (
          <div className="ez-over">
            <EasyStage />
          </div>
        )}
        {!easy && view === 'viewer' && (
          <div style={{ position: 'absolute', inset: 0 }}>
            <ViewerWorkspace />
          </div>
        )}
        {!easy && view === 'physics' && (
          <div style={{ position: 'absolute', inset: 0 }}>
            <PhysicsView />
          </div>
        )}
        {!easy && view === 'formation' && (
          <div style={{ position: 'absolute', inset: 0 }}>
            <FormationView />
          </div>
        )}
      </div>
      {easy ? <EasyPanel toPro={(v) => switchMode('pro', v)} /> : <StatusBar />}
      {glossary !== null && <Glossary focus={glossary} onClose={() => useEasy.getState().set({ glossary: null })} />}
    </div>
  );
}
