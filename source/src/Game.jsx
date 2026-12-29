// In-game pieces: the prompt bar, the bottom sheet for each round state, results, and the setup sheets.
import React, { useEffect, useRef, useState } from 'react';
import { X, Lightbulb, Copy, Send, Trophy, Search, Home as HomeIcon, RotateCcw, BookOpen, ChevronRight, ChevronLeft, Lock, Share2, Undo2, Flag, Swords } from 'lucide-react';
import { Button, Eyebrow, Modal, Confetti, CountUp, Board, Toggle } from './ui.jsx';
import * as G from './game.js';

const tierBg = { good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad' };
const tierText = { good: 'text-good', warn: 'text-warn', bad: 'text-bad' };

export function Hud({ ui }) {
  const explore = ui.screen === 'explore';
  return (
    <header id="hud" className="flex-none flex items-center gap-3 bg-surface px-4 pt-3 pb-3 border-b border-ink/5">
      {!explore && <button id="homeBtn" aria-label="Leave this game" onClick={G.goHome} className="flex-none w-11 h-11 rounded-2xl bg-ink/5 grid place-items-center text-ink/80"><X size={20} /></button>}
      <div className="flex-1 min-w-0" aria-live="polite">
        <div className="flex justify-between gap-3">
          <Eyebrow id="round" className="truncate">{explore ? 'Explore' : ui.hud.label}</Eyebrow>
          {!explore && <Eyebrow id="score" className="flex-none num !text-ink">{ui.hud.score}</Eyebrow>}
        </div>
        <div id="ask" className="mt-1 truncate text-title font-bold">
          {explore ? ui.exp.title : ui.ask.name
            ? <><span className="text-ink/60 font-normal">{ui.ask.pre} </span><span className="text-accent">{ui.ask.name}</span>{ui.ask.sub && <span className="text-body text-ink/60 font-normal"> {ui.ask.sub}</span>}</>
            : ui.ask.pre}
        </div>
        {!explore && <div className="mt-2 h-1 rounded-full bg-ink/10 overflow-hidden"><div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: ui.hud.progress * 100 + '%' }} /></div>}
      </div>
    </header>
  );
}

// Five sights from the place just revealed. Photos come from Wikimedia Commons; each one links to its own page there.
function Slideshow({ photos }) {
  const box = useRef(null), touched = useRef(false);
  const [i, setI] = useState(0), [bad, setBad] = useState({}), [ok, setOk] = useState(false);
  const list = photos.list.filter((p, j) => !bad[j]);
  const go = n => { const el = box.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  useEffect(() => {
    if (!ok || list.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!touched.current) go((i + 1) % list.length); }, 3600);
    return () => clearInterval(t);
  }, [ok, i, list.length]);
  if (!list.length) return null;
  const cur = Math.min(i, list.length - 1);
  return (
    <div id="shots" data-n={list.length} data-i={cur} className={`mt-3 pt-3 border-t border-ink/5 ${ok ? '' : 'hidden'}`}>
      <div className="flex items-center justify-between mb-2">
        <Eyebrow>Places to see · {photos.place}</Eyebrow>
        <Eyebrow id="shotN" className="num">{cur + 1} of {list.length}</Eyebrow>
      </div>
      <div className="relative">
        <div ref={box} id="shotBox" onPointerDown={() => { touched.current = true; }} onScroll={e => setI(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex overflow-x-auto snap-x snap-mandatory rounded-2xl bg-raised [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.list.map((p, j) => bad[j] ? null : (
            <figure key={p.src} className="relative flex-none w-full snap-center h-40 sm:h-48">
              <img src={p.src} alt={p.label} loading={j ? 'lazy' : 'eager'} decoding="async" referrerPolicy="no-referrer" onLoad={() => setOk(true)} onError={() => setBad(b => ({ ...b, [j]: true }))} className="absolute inset-0 w-full h-full object-cover" />
              <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pt-8 pb-2 bg-gradient-to-t from-black/75 to-transparent">
                <span className="text-body font-bold text-white truncate">{p.label}</span>
                <a href={p.page} target="_blank" rel="noopener noreferrer" className="flex-none text-cap normal-case tracking-normal text-white/70 underline">Photo credit</a>
              </figcaption>
            </figure>
          ))}
        </div>
        {list.length > 1 && <>
          <button id="shotPrev" aria-label="Previous photo" onClick={() => { touched.current = true; go((cur + list.length - 1) % list.length); }} className="absolute left-0 top-0 h-full w-11 grid place-items-center text-white/90"><ChevronLeft size={22} /></button>
          <button id="shotNext" aria-label="Next photo" onClick={() => { touched.current = true; go((cur + 1) % list.length); }} className="absolute right-0 top-0 h-[calc(100%-36px)] w-11 grid place-items-center text-white/90"><ChevronRight size={22} /></button>
        </>}
      </div>
    </div>
  );
}

function Result({ r }) {
  return (
    <div id="res">
      <div className="flex items-center gap-4">
        <div className="relative flex-none">
          <Confetti burst={r.peak ? r.key : 0} />
          <div key={r.key} id="pts" className={`w-16 h-16 rounded-full grid place-items-center text-title font-bold num text-[#07101f] animate-pop ${tierBg[r.tier]} ${r.peak ? 'shadow-[0_0_32px_rgb(47_191_113_/_0.7)]' : ''}`}><CountUp value={r.pts} runKey={r.key} /></div>
        </div>
        <div className="flex-1 min-w-0">
          <div className={`text-cap normal-case tracking-normal font-bold ${tierText[r.tier]}`}>{r.cheer}</div>
          <div id="resT" className="text-title font-bold truncate">{r.title}</div>
          <div id="resS" className="text-body text-ink/60 truncate">{r.sub}</div>
        </div>
        <Button id="next" className="flex-none" onClick={G.nextRound}>{r.next}</Button>
      </div>
      {r.fact && <div id="fact" className="mt-3 pt-3 border-t border-ink/5 text-body text-ink/60">{r.fact}</div>}
      {r.photos && <Slideshow key={r.key} photos={r.photos} />}
      {r.story && <Button kind="secondary" id="storyBtn" className="mt-3 w-full" onClick={() => G.openStory(r.story)}><BookOpen size={18} />Read the full story</Button>}
    </div>
  );
}

export function GameSheet({ ui }) {
  const on = id => ui.sheet.includes(id);
  return (
    <section id="sheet" className="relative z-[1] -mt-6 flex-none min-h-[112px] flex flex-col justify-center gap-3 rounded-t-3xl bg-surface shadow-sheet px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
      {on('idle') && (
        <div id="idle" className={ui.clue ? 'flex flex-col gap-3' : 'flex items-center gap-4'}>
          <div id="idleText" className={`flex-1 text-body ${ui.clue ? 'text-ink' : 'text-ink/60'}`}>{ui.idleText}</div>
          {!ui.hintHidden && <Button kind="secondary" id="hintBtn" disabled={ui.hintDisabled} onClick={G.useHint}><Lightbulb size={18} />Hint</Button>}
        </div>
      )}
      {on('placed') && (
        <div id="placed" className="animate-rise">
          {ui.clue && <div className="mb-3 text-body text-ink/80">{ui.idleText}</div>}
          <div className="flex items-center gap-4">
            <div className="flex-1"><div className="text-body font-bold">Pin placed</div><div className="text-body text-ink/60">Tap elsewhere to move it.</div></div>
            <Button id="lockBtn" className="flex-none min-w-[128px]" onClick={G.lockIn}>Lock in</Button>
          </div>
        </div>
      )}
      {on('pass') && (
        <div id="pass" className="flex items-center gap-4 animate-rise">
          <div className="flex-1"><div id="passT" className="text-title font-bold">Pass to {ui.passTo}</div><div className="text-body text-ink/60">Their pin is hidden. No peeking.</div></div>
          <Button id="readyBtn" className="flex-none min-w-[112px]" onClick={G.ready}>Ready</Button>
        </div>
      )}
      {on('mres') && ui.mres && (
        <div id="mres" className="flex items-end gap-4 animate-rise">
          <div className="flex-1 min-w-0">
            <div id="mresT" className="text-title font-bold">{ui.mres.title}</div>
            <ul id="mresL" className="m-0 mt-1 p-0 list-none">
              {ui.mres.rows.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-1 text-body">
                  <span className="flex items-center gap-2 min-w-0"><i className="flex-none w-3 h-3 rounded-full" style={{ background: r.color }} /><span className="truncate">{r.name}</span><span className="text-ink/60 truncate">{r.detail}</span></span>
                  <span className="num font-bold">+{r.pts}</span>
                </li>
              ))}
            </ul>
          </div>
          <Button id="mnext" className="flex-none" onClick={G.nextRound}>{ui.mres.next}</Button>
        </div>
      )}
      {on('mini') && ui.mini && (
        <div id="mini" className="space-y-3">
          <div><div id="miniT" className="text-title font-bold">{ui.mini.title}</div><div id="miniN" className="text-body text-ink/60">{ui.mini.note}</div></div>
          <div className="flex gap-2">
            {ui.mini.kind === 'mystery'
              ? <Button kind="secondary" id="miniHint" className="flex-1" disabled={ui.mini.hintUsed} onClick={G.miniHint}><Lightbulb size={18} />Hint</Button>
              : <Button kind="secondary" id="miniUndo" className="flex-1" disabled={!ui.mini.canUndo} onClick={G.miniUndo}><Undo2 size={18} />Undo</Button>}
            <Button kind="quiet" id="miniGiveUp" className="flex-1" onClick={G.miniGiveUp}><Flag size={18} />Give up</Button>
          </div>
        </div>
      )}
      {on('opts') && (
        <div id="opts" className={`grid gap-2 ${ui.optsWide ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {ui.opts.map((o, i) => (
            <button key={i} disabled={o.disabled} onClick={() => G.answerName(i)}
              className={`min-h-[48px] rounded-2xl border px-2 text-body font-bold transition ${o.cls === 'ok' ? 'bg-good border-good text-[#07101f]' : o.cls === 'no' ? 'bg-bad border-bad text-[#07101f]' : 'bg-ink/5 border-ink/10 text-ink'}`}>{o.name}{o.note && <span className="num font-normal opacity-80"> · {o.note}</span>}</button>
          ))}
        </div>
      )}
      {on('res') && ui.res && <Result r={ui.res} />}
    </section>
  );
}

export function ExploreSheet({ ui }) {
  const e = ui.exp;
  return (
    <section id="sheet" className="relative z-[1] -mt-6 flex-none rounded-t-3xl bg-surface shadow-sheet px-4 pt-4 pb-3 space-y-3">
      <div id="expInfo" className="text-body text-ink/60">{e.info}</div>
      {e.results.length > 0 && (
        <div>
          {e.suggested && <Eyebrow className="mb-2">Try one of these</Eyebrow>}
          <div id="results" className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
            {e.results.map((it, i) => <button key={it.k} onClick={() => G.pickResult(i)} className="flex-none min-h-[44px] px-4 rounded-full bg-ink/5 border border-ink/10 text-body font-bold">{it.name}</button>)}
          </div>
        </div>
      )}
      <label className="flex items-center gap-3 min-h-[48px] rounded-2xl bg-ink/5 border border-ink/10 px-4 focus-within:border-accent">
        <Search size={18} className="text-ink/60" />
        <input id="search" type="search" value={e.query} onChange={ev => G.search(ev.target.value)} placeholder="Search a country, city or landmark" autoComplete="off" aria-label="Search the globe" className="flex-1 min-w-0 bg-transparent outline-none text-body text-ink placeholder:text-ink/40" />
      </label>
    </section>
  );
}

function Ring({ pct, total, max }) {
  const r = 56, c = 2 * Math.PI * r, [p, setP] = useState(0);
  useEffect(() => { const t = setTimeout(() => setP(pct), 60); return () => clearTimeout(t); }, [pct]);
  return (
    <div className="relative w-36 h-36 mx-auto">
      <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="rgb(236 241 248 / 0.1)" strokeWidth="10" />
        <circle cx="64" cy="64" r={r} fill="none" stroke={pct >= .75 ? '#2fbf71' : pct >= .4 ? '#f5a524' : '#ef5a5a'} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: 'stroke-dashoffset .9s ease-out' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><div id="big" className="text-display font-bold num"><CountUp value={total} ms={900} /></div><div className="text-cap tracking-normal text-ink/60 num">of {max}</div></div></div>
    </div>
  );
}

function Draft({ text }) {
  const [val, setVal] = useState(text), [copied, setCopied] = useState(false);
  useEffect(() => { setVal(text); setCopied(false); }, [text]);
  const copy = () => {
    const fail = () => { const o = document.getElementById('shareOut'); o.focus(); o.select(); G.toast('Select and copy the draft.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(val).then(() => setCopied(true), fail); else fail();
  };
  return {
    box: (
      <div id="draft" className="mt-4">
        <Eyebrow className="mb-2">Text draft · edit before sending</Eyebrow>
        <textarea id="shareOut" aria-label="Text message draft" value={val} onChange={e => setVal(e.target.value)} className="w-full min-h-[104px] rounded-2xl bg-ink/5 border border-ink/10 p-3 text-body text-ink outline-none focus:border-accent resize-none" />
      </div>
    ),
    actions: (
      <>
        <Button kind="quiet" id="shareBtn" className="flex-1" onClick={copy}><Copy size={18} />{copied ? 'Copied' : 'Copy'}</Button>
        {typeof navigator !== 'undefined' && navigator.share && <Button kind="quiet" id="shareAny" className="flex-none" aria-label="Share another way" onClick={() => navigator.share({ text: val }).catch(() => {})}><Share2 size={18} /></Button>}
        <Button as="a" id="textBtn" className="flex-1" href={G.SMS + encodeURIComponent(val)}><Send size={18} />Text it</Button>
      </>
    ),
  };
}

export function Summary({ s }) {
  const draft = Draft({ text: s.share || '' });
  return (
    <Modal id="sum" label="Session results" footer={
      <>
        <Button kind="quiet" id="sumHome" className={s.share ? 'flex-none' : 'flex-1'} onClick={G.goHome} aria-label="Home"><HomeIcon size={18} />{!s.share && 'Home'}</Button>
        {s.canRetry && <Button kind="secondary" id="retry" className="flex-1" onClick={G.retryMisses}><RotateCcw size={18} />Retry misses</Button>}
        {s.canAgain && <Button id="again" kind={s.share ? 'secondary' : 'primary'} className="flex-1" onClick={G.again}>{s.againLabel}</Button>}
        {s.share && draft.actions}
        {s.rematchHref && <Button as="a" kind="secondary" id="rematchBtn" className="w-full" href={s.rematchHref} onClick={G.challengeSent}><Swords size={18} />Text a rematch with new places</Button>}
      </>
    }>
      <div className="relative text-center">
        <div className="absolute left-1/2 top-16"><Confetti burst={s.celebrate ? 1 : 0} /></div>
        <Eyebrow id="sumTitle">{s.eyebrow}</Eyebrow>
        {s.kind === 'solo'
          ? <div className="mt-4"><Ring pct={s.pct} total={s.total} max={s.max} /></div>
          : <div className="mt-4"><div className="mx-auto w-16 h-16 rounded-3xl bg-accent/15 text-accent grid place-items-center animate-pop"><Trophy size={32} /></div><div id="big" className="mt-3 text-display font-bold">{s.headline}</div></div>}
        <div id="verdict" className="mt-3 text-body text-ink">{s.verdict}</div>
        {s.nudge && <div className="mt-1 text-body text-ink/60">{s.nudge}</div>}
      </div>
      {s.board && <div className="mt-4 rounded-2xl bg-ink/5 px-4 py-2"><Board id="board" rows={s.board} /></div>}
      <ul id="list" className="m-0 mt-4 p-0 list-none divide-y divide-ink/5">
        {s.rows.map((r, i) => (
          <li key={i} className="flex justify-between gap-3 py-2 text-body">
            <span className="min-w-0 truncate"><span className="text-ink/80">{r.name}</span>{r.detail && <span className="text-ink/40"> · {r.detail}</span>}</span>
            <span className={`flex-none num font-bold ${tierText[r.tier] || ''}`}>{r.pts}</span>
          </li>
        ))}
      </ul>
      {s.share && draft.box}
    </Modal>
  );
}

export function Story({ s }) {
  return (
    <Modal id="story" label={s.title} footer={<Button id="storyClose" className="flex-1" onClick={G.closeStory}>Got it</Button>}>
      <Eyebrow>{s.place} · {s.when}</Eyebrow>
      <h2 className="m-0 mt-1 text-title font-bold">{s.title}</h2>
      <div className="mt-4 space-y-4 select-text">
        {s.paras ? s.paras.map((p, i) => <p key={i} className="m-0 text-body text-ink/80">{p}</p>) : <p className="m-0 text-body text-ink/60">Opening the history books…</p>}
      </div>
    </Modal>
  );
}

export function Library({ close }) {
  const lib = G.library(), locked = lib.total - lib.unlocked.length;
  return (
    <Modal id="library" label="Story library" footer={<Button kind="quiet" id="libClose" className="flex-1" onClick={close}>Close</Button>}>
      <div className="text-title font-bold">Story library</div>
      <div className="mt-1 text-body text-ink/60"><span className="num text-ink">{lib.unlocked.length}</span> of <span className="num">{lib.total}</span> unlocked. Play the history games to unlock the rest.</div>
      {lib.unlocked.length === 0 && <div className="mt-6 rounded-2xl bg-ink/5 p-4 text-body text-ink/80">Nothing here yet. Each event you meet in History's bad ideas or Which came first? adds its story.</div>}
      <div className="mt-4 divide-y divide-ink/5">
        {lib.unlocked.map(e => (
          <button key={e.title} data-story={e.title} onClick={() => G.openStory(e.title)} className="w-full min-h-[56px] flex items-center gap-3 py-2 text-left">
            <span className="flex-1 min-w-0"><span className="block text-body font-bold truncate">{e.title}</span><span className="block text-cap normal-case tracking-normal text-ink/60">{e.place} · {e.when}</span></span>
            <ChevronRight size={20} className="text-ink/40" />
          </button>
        ))}
        {locked > 0 && <div className="flex items-center gap-3 py-4 text-body text-ink/40"><Lock size={18} /><span><span className="num">{locked}</span> more to find</span></div>}
      </div>
    </Modal>
  );
}

// Shown when someone opens a challenge link: one clear thing to do.
export function Landing({ l }) {
  return (
    <Modal id="landing" label="Challenge" footer={<><Button kind="quiet" id="landLater" className="flex-none" onClick={G.dismissLanding}>Later</Button><Button id="landPlay" className="flex-1" onClick={G.acceptChallenge}>Play the challenge</Button></>}>
      <div className="text-center py-2">
        <div className="mx-auto w-16 h-16 rounded-3xl bg-accent/15 text-accent grid place-items-center animate-pop"><Swords size={32} /></div>
        <Eyebrow className="mt-4 !text-accent">Carty G challenge</Eyebrow>
        <div id="landT" className="mt-1 text-display font-bold">{l.by ? `${l.by} challenged you` : "You've been challenged"}</div>
        <div className="mt-2 text-body text-ink/80">{l.label} · {l.n} rounds · the same places for both of you</div>
        {l.beat != null && <div className="mt-4 inline-flex items-baseline gap-2 rounded-2xl bg-ink/5 px-4 py-3"><span className="text-body text-ink/60">Score to beat</span><span className="text-title font-bold num">{l.beat}</span><span className="text-cap tracking-normal text-ink/60 num">/ {l.max}</span></div>}
        <div className="mt-4 text-body text-ink/60">Spin the globe, drop a pin as close as you can, and text your score back.</div>
      </div>
    </Modal>
  );
}

export function PassPlaySetup({ close }) {
  const saved = G.savedSides(), [names, setNames] = useState([0, 1, 2, 3].map(i => saved[i] || ''));
  const start = () => { if (G.startPP(names)) close(); };
  return (
    <Modal id="pp" label="Pass and play setup" footer={<><Button kind="quiet" id="ppCancel" className="flex-1" onClick={close}>Cancel</Button><Button id="ppStart" className="flex-1" onClick={start}>Start game</Button></>}>
      <div className="text-title font-bold">Pass &amp; play</div>
      <div className="mt-1 text-body text-ink/60">Name two to four players or teams. Everyone pins the same place, then all pins are revealed.</div>
      <div className="mt-4 space-y-2">
        {names.map((n, i) => (
          <input key={i} id={'s' + (i + 1)} maxLength={14} value={n} onChange={e => setNames(names.map((x, j) => j === i ? e.target.value : x))} placeholder={`Team ${i + 1}${i > 1 ? ' (optional)' : ''}`} aria-label={`Side ${i + 1} name`}
            className="w-full min-h-[48px] rounded-2xl bg-ink/5 border border-ink/10 px-4 text-body text-ink placeholder:text-ink/40 outline-none focus:border-accent" />
        ))}
      </div>
    </Modal>
  );
}

export function Settings({ close }) {
  const s = G.set;
  return (
    <Modal id="settings" label="Settings" footer={<Button id="settingsDone" className="flex-1" onClick={close}>Done</Button>}>
      <div className="text-title font-bold">Settings</div>
      <div className="mt-2 divide-y divide-ink/5">
        <Toggle id="tTopo" label="Terrain" hint="Show mountains and relief on the land" checked={!!s.topo} onChange={v => G.setSetting('topo', v)} />
        <Toggle id="tConfirm" label="Confirm pin before scoring" hint="Tap to place, adjust, then lock in" checked={!!s.confirm} onChange={v => G.setSetting('confirm', v)} />
        <Toggle id="tHard" label="Hard mode" hint="Hide country borders on the globe" checked={!!s.hard} onChange={v => G.setSetting('hard', v)} />
        <Toggle id="tTiny" label="Include tiny countries" hint="Malta, Singapore, island nations" checked={!!s.tiny} onChange={v => G.setSetting('tiny', v)} />
        <Toggle id="tPhotos" label="Photos after each round" hint="A slideshow of sights from the place you just found" checked={s.photos !== false} onChange={v => G.setSetting('photos', v)} />
        <Toggle id="tMiles" label="Distances in miles" checked={!!s.miles} onChange={v => G.setSetting('miles', v)} />
      </div>
      <div id="ver" className="mt-4 text-cap normal-case tracking-normal text-ink/40">Carty G · Version {G.VERSION}</div>
      <div className="mt-1 text-cap normal-case tracking-normal text-ink/40">Satellite imagery: NASA Blue Marble, with close-ups from NASA's Global Imagery Browse Services (GIBS). Outlines and lakes: Natural Earth. Photos: Wikimedia Commons contributors, credited on each photo.</div>
    </Modal>
  );
}
