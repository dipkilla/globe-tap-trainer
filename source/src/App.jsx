// App shell: the globe stays mounted while the panels around it change with the screen.
import React, { useEffect, useRef, useState } from 'react';
import { Settings as Gear, Target, Users, Compass, ChartColumn, Mountain, Plus, Minus } from 'lucide-react';
import { useUI } from './store.js';
import * as G from './game.js';
import Home, { Streak } from './Home.jsx';
import { Hud, GameSheet, ExploreSheet, Summary, PassPlaySetup, Settings, Story, Library, Landing } from './Game.jsx';
import { Eyebrow } from './ui.jsx';

const TABS = [['play', 'Play', Target], ['friends', 'Friends', Users], ['explore', 'Explore', Compass], ['progress', 'Progress', ChartColumn]];
const glass = 'w-11 h-11 rounded-2xl grid place-items-center border border-white/15 bg-[#121b2d]/80 text-white backdrop-blur';

export default function App() {
  const ui = useUI();
  const stage = useRef(null), map = useRef(null), gl = useRef(null);
  const [tab, setTab] = useState('play'), [pp, setPP] = useState(false), [settings, setSettings] = useState(false), [lib, setLib] = useState(false);
  useEffect(() => { G.mount(map.current, gl.current, stage.current); }, []);
  const home = ui.screen === 'home', explore = ui.screen === 'explore', game = ui.screen === 'game';
  const go = t => { if (t === 'explore') G.openExplore(); else { if (!home) G.goHome(); setTab(t); } };
  const active = explore ? 'explore' : tab;

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-base text-ink">
      {!home && <Hud ui={ui} />}
      <main ref={stage} id="stage" className={`relative space ${home ? 'flex-none h-[34dvh] min-h-[200px]' : 'flex-1 min-h-0'}`}>
        <canvas ref={gl} id="gl" aria-hidden="true" hidden className="absolute inset-0 w-full h-full block pointer-events-none" />
        <canvas ref={map} id="map" aria-label="Globe. Drag to spin, pinch to zoom, tap to drop a pin." className="absolute inset-0 w-full h-full block touch-none" />
        {ui.loading && <div id="loading" className="absolute inset-0 grid place-items-center text-body text-ink/60">{ui.loadError ? 'The map could not load. Check your connection and reopen the page.' : 'Spinning up the globe…'}</div>}
        {home && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
            <div className="[text-shadow:0_2px_12px_rgb(5_10_19_/_0.9)]">
              <Eyebrow className="whitespace-nowrap !text-ink/80">Cartography &amp; Geography</Eyebrow>
              <h1 className="m-0 text-display font-bold">Carty G</h1>
              <div className="mt-2"><Streak streak={G.homeData().streak} /></div>
            </div>
            <div className="pointer-events-auto flex-none">
              <button id="settingsBtn" aria-label="Settings" onClick={() => setSettings(true)} className={glass}><Gear size={20} /></button>
            </div>
          </div>
        )}
        {!home && (
          <div id="zoom" className="absolute right-3 bottom-9 flex flex-col gap-2">
            <button id="topoBtn" aria-label="Show terrain" aria-pressed={!!G.set.topo} onClick={() => G.setTopo(!G.set.topo)} className={`${glass} ${G.set.topo ? '!bg-accent !border-accent !text-[#22120a]' : ''}`}><Mountain size={20} /></button>
            <button id="zin" aria-label="Zoom in" onClick={() => G.zoomBy(1.7)} className={glass}><Plus size={20} /></button>
            <button id="zout" aria-label="Zoom out" onClick={() => G.zoomBy(1 / 1.7)} className={glass}><Minus size={20} /></button>
          </div>
        )}
        <div id="toast" role="status" className={`pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 max-w-[88%] rounded-2xl border border-white/15 bg-[#121b2d]/90 px-4 py-2 text-center text-body text-white backdrop-blur transition-opacity duration-300 ${ui.toast.on ? 'opacity-100' : 'opacity-0'}`}>{ui.toast.msg}</div>
      </main>

      {home && <Home tab={tab} setTab={setTab} openPP={() => setPP(true)} openLib={() => setLib(true)} />}
      {game && <GameSheet ui={ui} />}
      {explore && <ExploreSheet ui={ui} />}

      {!game && (
        <nav id="tabs" aria-label="Sections" className="relative z-[2] flex-none grid grid-cols-4 bg-surface border-t border-ink/5 pb-[env(safe-area-inset-bottom)]">
          {TABS.map(([v, label, Icon]) => (
            <button key={v} id={'tab-' + v} aria-current={active === v ? 'page' : undefined} onClick={() => go(v)} className={`min-h-[56px] flex flex-col items-center justify-center gap-1 text-cap tracking-normal font-bold transition ${active === v ? 'text-accent' : 'text-ink/60'}`}>
              <Icon size={22} strokeWidth={active === v ? 2.6 : 2} />{label}
            </button>
          ))}
        </nav>
      )}

      {ui.summary && <Summary s={ui.summary} />}
      {pp && <PassPlaySetup close={() => setPP(false)} />}
      {settings && <Settings close={() => setSettings(false)} />}
      {lib && <Library close={() => setLib(false)} />}
      {ui.story && <Story s={ui.story} />}
      {ui.landing && home && <Landing l={ui.landing} />}
    </div>
  );
}
