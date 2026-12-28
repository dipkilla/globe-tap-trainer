// Home tabs: Play, Friends and Progress. Each tab leads with its one primary action.
import React, { Suspense, lazy, useState } from 'react';
import { Flag, Landmark, Building2, MountainSnow, Shuffle, ChevronRight, Crosshair, CircleHelp, MessageSquare, Users, Sparkles, Flame, Hand, MapPin, Target, Copy, Send, Globe, ScrollText, Hourglass, BookOpen, Map as MapIcon, MapPinned, Radar, Route, Share2, Star } from 'lucide-react';
import { Button, Card, Eyebrow, Board } from './ui.jsx';
import * as G from './game.js';

const Chart = lazy(() => import('./ProgressChart.jsx'));

const CATS = [
  { v: 'country', label: 'Countries', Icon: Flag, tint: 'bg-sky-400/15 text-sky-300' },
  { v: 'capital', label: 'Capitals', Icon: Landmark, tint: 'bg-violet-400/15 text-violet-300' },
  { v: 'state', label: 'States', Icon: MapIcon, tint: 'bg-teal-400/15 text-teal-300' },
  { v: 'scap', label: 'State capitals', Icon: Star, tint: 'bg-fuchsia-400/15 text-fuchsia-300' },
  { v: 'city', label: 'Cities', Icon: Building2, tint: 'bg-amber-400/15 text-amber-300' },
  { v: 'place', label: 'Landmarks', Icon: MountainSnow, tint: 'bg-emerald-400/15 text-emerald-300' },
  { v: 'mix', label: 'Mix', Icon: Shuffle, tint: 'bg-rose-400/15 text-rose-300' },
];
const REGIONS = [['ALL', 'World'], ['AF', 'Africa'], ['AS', 'Asia'], ['EU', 'Europe'], ['NA', 'N. America'], ['SA', 'S. America'], ['OC', 'Oceania']];

function copyText(text, done) {
  const fail = () => G.toast('Copying is blocked here. Use Text it instead.');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail); else fail();
}

function Challenge({ c }) {
  if (!c) return null;
  return (
    <Card id="incoming" className="!bg-accent/10 !border-accent/20 animate-rise">
      <Eyebrow id="inEy" className="!text-accent">{c.eyebrow}</Eyebrow>
      <div className="mt-1 text-title font-bold" id="inT">{c.title}</div>
      <div className="text-body text-ink/60">{c.note}</div>
      {c.board.length > 0 && <div className="mt-2"><Board id="inBoard" rows={c.board} /></div>}
      <div className="mt-4 flex gap-2">
        <Button kind="quiet" id="inX" onClick={G.dismissChallenge}>Dismiss</Button>
        {c.played
          ? <Button as="a" id="inText" href={c.textHref} className="flex-1"><Send size={18} />Text the scoreboard</Button>
          : <Button id="acceptBtn" className="flex-1" onClick={G.acceptChallenge}>{c.cta}</Button>}
      </div>
    </Card>
  );
}

function Daily({ d }) {
  const [copied, setCopied] = useState(false);
  if (!d.done) {
    return (
      <Card className="flex items-center gap-4">
        <div className="flex-1 min-w-0">
          <Eyebrow>Daily five · {d.date}</Eyebrow>
          <div className="mt-1 text-title font-bold">Today's five places</div>
          <div className="text-body text-ink/60">The same five for everyone, once a day.</div>
        </div>
        <Button id="dailyBtn" onClick={G.startDaily} className="flex-none">Play</Button>
      </Card>
    );
  }
  const text = G.shareText(d.data);
  return (
    <Card>
      <Eyebrow>Daily five · {d.date}</Eyebrow>
      <div className="mt-1 flex items-baseline gap-2"><span className="text-display font-bold num">{d.total}</span><span className="text-body text-ink/60 num">/ 500</span></div>
      <div className="text-body text-ink/60">Done for today. Five new places land tomorrow.</div>
      <div className="mt-4 flex gap-2">
        <Button kind="quiet" id="dailyBtn" className="flex-1" onClick={() => copyText(text, () => setCopied(true))}><Copy size={18} />{copied ? 'Copied' : 'Copy result'}</Button>
        <Button as="a" kind="secondary" className="flex-1" href={G.SMS + encodeURIComponent(text)}><Send size={18} />Text it</Button>
      </div>
    </Card>
  );
}

function PracticePicker() {
  const s = G.set;
  return (
    <>
      <div id="cats" className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4" role="group" aria-label="What to study">
        {CATS.map(({ v, label, Icon, tint }) => (
          <button key={v} data-v={v} aria-pressed={s.cat === v} onClick={() => G.setSetting('cat', v)}
            className={`flex-none w-[88px] h-[88px] rounded-2xl flex flex-col items-center justify-center gap-2 border transition ${s.cat === v ? 'bg-accent/10 border-accent' : 'bg-ink/5 border-ink/5'}`}>
            <span className={`w-10 h-10 rounded-xl grid place-items-center ${tint}`}><Icon size={20} /></span>
            <span className={`text-cap tracking-normal font-bold text-center leading-tight ${s.cat === v ? 'text-ink' : 'text-ink/60'}`}>{label}</span>
          </button>
        ))}
      </div>
      {G.isStateCat(s.cat) ? (
        <div id="ccs" className="mt-3 flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4" role="group" aria-label="Country">
          {Object.entries(G.COUNTRY_SETS).map(([v, label]) => (
            <button key={v} data-v={v} aria-pressed={s.cc === v} onClick={() => G.setSetting('cc', v)}
              className={`flex-none min-h-[44px] px-4 rounded-full border text-body font-bold transition ${s.cc === v ? 'bg-ink text-base border-ink' : 'bg-transparent text-ink/60 border-ink/10'}`}>{label}</button>
          ))}
        </div>
      ) : (
        <div id="regs" className="mt-3 flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4" role="group" aria-label="Region">
          {REGIONS.map(([v, label]) => (
            <button key={v} data-v={v} aria-pressed={s.region === v} onClick={() => G.setSetting('region', v)}
              className={`flex-none min-h-[44px] px-4 rounded-full border text-body font-bold transition ${s.region === v ? 'bg-ink text-base border-ink' : 'bg-transparent text-ink/60 border-ink/10'}`}>{label}</button>
          ))}
        </div>
      )}
      <div id="rnds" className="mt-3 grid grid-cols-3 gap-1 p-1 rounded-2xl bg-ink/5" role="group" aria-label="Rounds">
        {[5, 10, 20].map(n => (
          <button key={n} data-v={n} aria-pressed={s.rounds === n} onClick={() => G.setSetting('rounds', n)}
            className={`min-h-[44px] rounded-xl text-body font-bold transition ${s.rounds === n ? 'bg-raised text-ink shadow-card' : 'text-ink/60'}`}><span className="num">{n}</span> rounds</button>
        ))}
      </div>
    </>
  );
}

function Row({ id, Icon, title, note, onClick }) {
  return (
    <button id={id} onClick={onClick} className="w-full min-h-[64px] flex items-center gap-3 text-left py-2">
      <span className="flex-none w-10 h-10 rounded-xl grid place-items-center bg-ink/5 text-ink/80"><Icon size={20} /></span>
      <span className="flex-1 min-w-0"><span className="block text-body font-bold">{title}</span><span className="block text-cap normal-case tracking-normal text-ink/60">{note}</span></span>
      <ChevronRight size={20} className="text-ink/40" />
    </button>
  );
}

function PlayTab({ h, openLib }) {
  const st = G.isStateCat(G.set.cat);
  return (
    <>
      <div className="space-y-4 pb-4">
        {h.stage === 'new' && (
          <div className="grid grid-cols-3 gap-2 text-center">
            {[[Hand, 'Spin the globe'], [MapPin, 'Drop your pin'], [Target, 'Score by distance']].map(([Icon, t], i) => (
              <div key={i} className="rounded-2xl bg-ink/5 py-3 px-2"><Icon size={20} className="mx-auto text-accent" /><div className="mt-2 text-cap normal-case tracking-normal text-ink/80">{t}</div></div>
            ))}
          </div>
        )}
        <Daily d={h.daily} />
        <Challenge c={h.incoming} />
        <div>
          <Eyebrow className="mb-2">Practice</Eyebrow>
          <PracticePicker />
        </div>
        <div className="divide-y divide-ink/5">
          <Row id="nameBtn" Icon={CircleHelp} title={st ? `Name the ${G.UNIT[G.set.cc]}` : 'Name the country'} note={st ? `One lights up in ${G.COUNTRY_SETS[G.set.cc]}. Pick its name.` : 'A country lights up. Pick its name.'} onClick={() => G.startName()} />
          <Row id="capBtn" Icon={Landmark} title="Name the capital" note={st ? `Match each ${G.UNIT[G.set.cc]} in ${G.COUNTRY_SETS[G.set.cc]} to its capital.` : 'Match each country to its capital.'} onClick={() => G.startName('capital')} />
          {h.weakCount > 0 && <Row id="weakBtn" Icon={Crosshair} title={`Drill my weak spots (${h.weakCount})`} note="Only the places you keep missing." onClick={G.startWeak} />}
        </div>
        <div>
          <Eyebrow className="mb-1">Globe games</Eyebrow>
          <div className="divide-y divide-ink/5">
            <Row id="mysBtn" Icon={Radar} title="Mystery country" note={h.mini.mystery ? `Today's found in ${h.mini.mystery}. Tap for another.` : "Guess by tapping. Each guess shows how warm you are."} onClick={() => G.startMystery()} />
            <Row id="runBtn" Icon={Route} title="Border run" note={h.mini.run ? `Today's done in ${h.mini.run} taps. Tap for another.` : 'Get from one country to another, border by border.'} onClick={() => G.startRun()} />
          </div>
        </div>
        <div>
          <Eyebrow className="mb-1">History, honestly</Eyebrow>
          <div className="divide-y divide-ink/5">
            <Row id="histBtn" Icon={ScrollText} title="History's bad ideas" note="Pin where a famous plan fell apart." onClick={G.startHistory} />
            <Row id="firstBtn" Icon={Hourglass} title="Which came first?" note="Two events. One was earlier. Probably." onClick={G.startFirst} />
            <Row id="libBtn" Icon={BookOpen} title="Story library" note={`${h.stories.got} of ${h.stories.total} full stories unlocked.`} onClick={openLib} />
          </div>
        </div>
      </div>
      <div className="sticky bottom-0 -mx-4 px-4 pt-6 pb-4 bg-gradient-to-t from-surface via-surface to-transparent">
        <Button id="startBtn" className="w-full" onClick={G.startPractice}>Start practice</Button>
      </div>
    </>
  );
}

function FriendsTab({ h, openPP, goPlay }) {
  const s = G.set, summary = `${G.CATS[s.cat]} · ${G.isStateCat(s.cat) ? G.COUNTRY_SETS[s.cc] : s.region === 'ALL' ? 'World' : G.REGION[s.region]} · ${s.rounds} rounds`;
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const shareInvite = () => navigator.share({ text: h.invite.text }).then(G.challengeSent, () => {});
  return (
    <div className="space-y-4 pb-6">
      <Challenge c={h.incoming} />
      <Card>
        <div className="flex items-center gap-3">
          <span className="flex-none w-10 h-10 rounded-xl grid place-items-center bg-accent/15 text-accent"><MessageSquare size={20} /></span>
          <div><div className="text-title font-bold">Challenge by text</div><div className="text-body text-ink/60">Same places, best score wins.</div></div>
        </div>
        <ol className="mt-4 m-0 p-0 list-none space-y-3">
          {['A text draft opens. Add your contact and send.', 'You both play the same places.', 'Scores come back by text on one scoreboard.'].map((t, i) => (
            <li key={i} className="flex gap-3 text-body text-ink/80"><span className="flex-none w-6 h-6 rounded-full bg-ink/10 grid place-items-center text-cap tracking-normal font-bold num">{i + 1}</span>{t}</li>
          ))}
        </ol>
        <button onClick={goPlay} className="mt-4 w-full min-h-[44px] flex items-center justify-between rounded-2xl bg-ink/5 px-4 text-body"><span className="text-ink/80">{summary}</span><span className="text-accent font-bold">Change</span></button>
        <input id="pname" type="text" maxLength={14} autoComplete="off" placeholder="Your name (optional)" aria-label="Your name" defaultValue={s.name || ''} onChange={e => G.setSetting('name', e.target.value)}
          className="mt-2 w-full min-h-[48px] rounded-2xl bg-ink/5 border border-ink/10 px-4 text-body text-ink placeholder:text-ink/40 outline-none focus:border-accent" />
        <Eyebrow className="mt-4 mb-2">Message style</Eyebrow>
        <div id="tones" className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-ink/5" role="group" aria-label="Message style">
          {Object.entries(G.TONES).map(([v, label]) => (
            <button key={v} data-v={v} aria-pressed={s.tone === v} onClick={() => G.setSetting('tone', v)} className={`min-h-[44px] rounded-xl text-body font-bold transition ${s.tone === v ? 'bg-raised text-ink shadow-card' : 'text-ink/60'}`}>{label}</button>
          ))}
        </div>
        <div id="invitePreview" className="mt-2 rounded-2xl bg-ink/5 px-4 py-3 text-body text-ink/80 break-words">{h.invite.text.replace(/https:\/\/\S+$/, '').trim()} <span className="text-accent">link</span></div>
        <Button as="a" id="chBtn" href={h.invite.href} onClick={G.challengeSent} className="mt-4 w-full"><Send size={18} />Challenge by text</Button>
        {canShare && <Button kind="quiet" id="shareInvite" className="mt-2 w-full" onClick={shareInvite}><Share2 size={18} />Send another way</Button>}
      </Card>
      <Card>
        <div className="flex items-center gap-3">
          <span className="flex-none w-10 h-10 rounded-xl grid place-items-center bg-sky-400/15 text-sky-300"><Users size={20} /></span>
          <div><div className="text-title font-bold">Pass &amp; play</div><div className="text-body text-ink/60">Two to four teams take turns on this phone.</div></div>
        </div>
        <Button kind="secondary" id="ppBtn" className="mt-4 w-full" onClick={openPP}>Set up teams</Button>
      </Card>
    </div>
  );
}

function ProgressTab({ h }) {
  if (h.stage === 'new') {
    return (
      <div className="py-8 text-center">
        <div className="mx-auto w-20 h-20 rounded-3xl bg-accent/10 grid place-items-center text-accent"><Globe size={36} /></div>
        <div className="mt-4 text-title font-bold">Nothing to chart yet</div>
        <div className="mt-1 text-body text-ink/60">Play one round and your progress shows up here.</div>
        <Button className="mt-6" onClick={G.startDaily}>Play today's five</Button>
      </div>
    );
  }
  return (
    <div className="space-y-4 pb-6">
      {h.insight && (
        <Card className="!bg-accent/10 !border-accent/20 flex items-center gap-3">
          <span className="flex-none w-10 h-10 rounded-xl grid place-items-center bg-accent/20 text-accent"><Sparkles size={20} /></span>
          <div><div className="text-title font-bold">You know {h.insight.region} best</div><div className="text-body text-ink/60">Averaging <span className="num text-ink">{h.insight.score}</span> points there.</div></div>
        </Card>
      )}
      <div className="grid grid-cols-3 gap-2">
        {[[h.streak, 'Day streak'], [h.seen, 'Places seen'], [h.weakCount, 'Weak spots']].map(([v, l], i) => (
          <div key={i} className="rounded-2xl bg-ink/5 p-3"><div className="text-title font-bold num">{v}</div><div className="text-cap normal-case tracking-normal text-ink/60">{l}</div></div>
        ))}
      </div>
      {h.log.length >= 2 && (
        <Card>
          <Eyebrow>Recent sessions</Eyebrow>
          <Suspense fallback={<div className="h-36" />}><Chart data={h.log} /></Suspense>
        </Card>
      )}
      <Card id="prog">
        <Eyebrow className="mb-2">Mastered</Eyebrow>
        {h.cats.map(c => (
          <div key={c.name} className="py-2">
            <div className="flex items-baseline justify-between"><span className="text-body text-ink/80">{c.name}</span><span className="num"><span className="text-body font-bold">{c.got}</span><span className="text-cap tracking-normal text-ink/60"> / {c.total}</span></span></div>
            <div className="mt-2 h-2 rounded-full bg-ink/10 overflow-hidden"><div className="h-full rounded-full bg-good transition-all" style={{ width: (c.total ? c.got / c.total * 100 : 0) + '%' }} /></div>
          </div>
        ))}
      </Card>
      {h.weak.length > 0 && (
        <Card>
          <Eyebrow className="mb-2">Keeps getting away</Eyebrow>
          {h.weak.map(w => <div key={w.name} className="flex justify-between py-2 text-body"><span className="text-ink/80 truncate">{w.name}</span><span className="num font-bold text-warn">{w.avg}</span></div>)}
          <Button kind="secondary" className="mt-2 w-full" onClick={G.startWeak}><Crosshair size={18} />Drill my weak spots</Button>
        </Card>
      )}
    </div>
  );
}

export function HomeHeader({ streak }) {
  if (!streak) return null;
  return <span id="streak" className="inline-flex items-center gap-1 whitespace-nowrap min-h-[32px] px-3 rounded-full bg-[#2a1a10] border border-accent/30 text-accent [text-shadow:none] text-cap tracking-normal font-bold"><Flame size={14} /><span className="num">{`${streak}-day streak`}</span></span>;
}

export default function Home({ tab, setTab, openPP, openLib }) {
  const h = G.homeData();
  return (
    <section id="home" className="relative z-[1] -mt-6 flex-1 min-h-0 overflow-y-auto rounded-t-3xl bg-surface shadow-sheet px-4 pt-4">
      <div className="mx-auto max-w-[560px]">
        {tab === 'play' && <PlayTab h={h} openLib={openLib} />}
        {tab === 'friends' && <FriendsTab h={h} openPP={openPP} goPlay={() => setTab('play')} />}
        {tab === 'progress' && <ProgressTab h={h} />}
      </div>
    </section>
  );
}
export { HomeHeader as Streak };
