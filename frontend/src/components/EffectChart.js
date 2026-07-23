import React from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid,
  ReferenceLine, Tooltip, ResponsiveContainer,
} from "recharts";

const fmt = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}pp`);

function EffectTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0].payload;
  return (
    <div className="panel p-3 font-mono text-xs" data-testid="effect-tooltip">
      <div className="text-gray-400 mb-1">n = {d.n}</div>
      <div className="text-white">estimate {fmt(d.delta)}</div>
      <div className="text-emerald-400">
        always-valid [{fmt(d.mlo)}, {fmt(d.mhi)}]
      </div>
      <div className="text-blue-400">
        naive 95% [{fmt(d.nlo)}, {fmt(d.nhi)}]
      </div>
    </div>
  );
}

export default function EffectChart({ timeline, trueEffect }) {
  const data = timeline.map((d) => ({
    n: d.n,
    delta: d.delta * 100,
    mlo: d.msprt_lo * 100,
    mhi: d.msprt_hi * 100,
    nlo: d.naive_lo * 100,
    nhi: d.naive_hi * 100,
    mband: [d.msprt_lo * 100, d.msprt_hi * 100],
    nband: [d.naive_lo * 100, d.naive_hi * 100],
  }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis
          dataKey="n" stroke="#71717a" tick={{ fontSize: 11, fontFamily: "JetBrains Mono" }}
          tickLine={false} axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
        />
        <YAxis
          stroke="#71717a" tick={{ fontSize: 11, fontFamily: "JetBrains Mono" }}
          tickLine={false} axisLine={false} width={48}
          tickFormatter={(v) => `${v.toFixed(1)}`}
        />
        <Tooltip content={<EffectTooltip />} />
        <Area
          type="monotone" dataKey="nband" stroke="none"
          fill="#3b82f6" fillOpacity={0.12} isAnimationActive={false} name="naive"
        />
        <Area
          type="monotone" dataKey="mband" stroke="#10b981" strokeOpacity={0.4}
          fill="#10b981" fillOpacity={0.14} isAnimationActive={false} name="always-valid"
        />
        <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" strokeDasharray="2 2" />
        <ReferenceLine
          y={trueEffect * 100} stroke="#eab308" strokeDasharray="5 4"
          label={{ value: `truth ${(trueEffect * 100).toFixed(1)}pp`, fill: "#eab308", fontSize: 10, position: "insideTopRight" }}
        />
        <Line
          type="monotone" dataKey="delta" stroke="#ffffff" strokeWidth={2}
          dot={false} isAnimationActive={false} name="estimate"
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
