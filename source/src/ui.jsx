// Small shared building blocks. Tap targets are at least 44px; spacing sits on the 4/8 grid.
import React, { useEffect, useMemo, useState } from 'react';

const base = 'inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-2xl font-bold text-body transition active:scale-[.97] disabled:opacity-40 disabled:active:scale-100 no-underline';
const kinds = {
  primary: 'bg-accent text-[#22120a] shadow-cta',
  secondary: 'bg-accent/10 text-accent border border-accent/20',
  quiet: 'bg-ink/5 text-ink border border-ink/10',
  light: 'bg-ink text-base',
};
export function Button({ kind = 'primary', className = '', as: Tag = 'button', children, ...rest }) {
  return <Tag className={`${base} ${kinds[kind]} ${className}`} {...rest}>{children}</Tag>;
}

export function Card({ className = '', children, ...rest }) {
  return <div className={`rounded-3xl bg-raised/70 border border-ink/5 p-4 shadow-card ${className}`} {...rest}>{children}</div>;
}

export function Eyebrow({ className = '', children, ...rest }) {
  return <div className={`text-cap uppercase font-bold text-ink/60 ${className}`} {...rest}>{children}</div>;
}

export function Toggle({ id, label, hint, checked, onChange }) {
  return (
    <label className="flex items-center justify-between gap-4 py-3 min-h-[56px]">
      <span>
        <span className="block text-body text-ink">{label}</span>
        {hint && <span className="block text-cap normal-case tracking-normal text-ink/60">{hint}</span>}
      </span>
      <input id={id} type="checkbox" className="peer sr-only" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span aria-hidden="true" className="relative flex-none w-12 h-7 rounded-full bg-ink/15 transition peer-checked:bg-good after:content-[''] after:absolute after:left-1 after:top-1 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
    </label>
  );
}

// Bottom sheet modal: content scrolls, actions stay in the thumb zone.
export function Modal({ id, label, children, footer }) {
  return (
    <div id={id} className="fixed inset-0 z-20 flex items-end justify-center bg-[#030816]/70 backdrop-blur-sm">
      <div role="dialog" aria-label={label} className="w-full max-w-[560px] max-h-[92dvh] flex flex-col bg-surface rounded-t-3xl shadow-sheet animate-rise">
        <div className="flex-1 overflow-y-auto p-6 pb-4">{children}</div>
        {footer && <div className="flex-none flex flex-wrap gap-2 px-6 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))] border-t border-ink/5">{footer}</div>}
      </div>
    </div>
  );
}

// A short burst for peak moments: a bullseye or a strong session.
export function Confetti({ burst }) {
  const bits = useMemo(() => Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.4, d = 70 + Math.random() * 90;
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 40, rot: (Math.random() * 540 - 270) + 'deg', c: ['#ff8a3d', '#2fbf71', '#38bdf8', '#facc15', '#f472b6'][i % 5], delay: Math.random() * 0.12 };
  }), [burst]);
  if (!burst) return null;
  return (
    <div key={burst} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-10">
      {bits.map((b, i) => (
        <span key={i} className="absolute block w-2 h-3 rounded-sm animate-confetti" style={{ background: b.c, '--dx': b.dx + 'px', '--dy': b.dy + 'px', '--rot': b.rot, animationDelay: b.delay + 's' }} />
      ))}
    </div>
  );
}

// Counts a number up when `value` or `runKey` changes.
export function CountUp({ value, runKey, ms = 500 }) {
  const [n, setN] = useState(value);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { setN(value); return; }
    let raf = 0; const t0 = performance.now();
    const step = now => { const t = Math.min(1, (now - t0) / ms); setN(Math.round(value * t)); if (t < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, runKey, ms]);
  return <>{n}</>;
}

export function Board({ id, rows }) {
  return (
    <ul id={id} className="m-0 p-0 list-none">
      {rows.map((r, i) => (
        <li key={i} className="flex items-center justify-between gap-3 py-2 text-body">
          <span className="flex items-center gap-2 min-w-0">
            <span className="flex-none w-6 h-6 rounded-full grid place-items-center text-cap tracking-normal font-bold" style={{ background: r.color || 'rgb(236 241 248 / .1)', color: r.color ? '#0a1120' : undefined }}>{i + 1}</span>
            <span className="truncate">{r.name}</span>
          </span>
          <span className="num font-bold">{r.total}</span>
        </li>
      ))}
    </ul>
  );
}
