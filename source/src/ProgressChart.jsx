// Recent session scores as a small area chart. Loaded only when the Progress tab needs it.
import React from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

function Tip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload;
  return <div className="rounded-xl bg-base border border-ink/10 px-3 py-2 text-cap normal-case tracking-normal"><div className="text-ink/60">{p.label}</div><div className="num font-bold text-ink">{p.pct}%</div></div>;
}

export default function ProgressChart({ data }) {
  return (
    <div className="h-36 mt-2 -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <defs>
            <linearGradient id="fillScore" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ff8a3d" stopOpacity={0.45} />
              <stop offset="100%" stopColor="#ff8a3d" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgb(236 241 248 / 0.06)" vertical={false} />
          <XAxis dataKey="i" tick={{ fill: 'rgb(236 241 248 / 0.5)', fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fill: 'rgb(236 241 248 / 0.5)', fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip content={<Tip />} cursor={{ stroke: 'rgb(236 241 248 / 0.2)' }} />
          <Area type="monotone" dataKey="pct" stroke="#ff8a3d" strokeWidth={2.5} fill="url(#fillScore)" dot={{ r: 3, fill: '#ff8a3d', strokeWidth: 0 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
