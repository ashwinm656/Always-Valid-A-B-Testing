import React from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  ReferenceLine, Tooltip, ResponsiveContainer,
} from "recharts";

function PTooltip({ active, payload, alpha }) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0].payload;
  return (
    <div className="panel p-3 font-mono text-xs">
      <div className="text-gray-400 mb-1">n = {d.n}</div>
      <div className="text-blue-400">naive p = {d.naive_p.toFixed(4)}</div>
      <div className="text-emerald-400">always-valid p = {d.msprt_p.toFixed(4)}</div>
      <div className="text-gray-500">α = {alpha}</div>
    </div>
  );
}

export default function PValueChart({ timeline, alpha }) {
  const data = timeline.map((d) => ({
    n: d.n,
    naive_p: Math.min(1, d.naive_p),
    msprt_p: Math.min(1, d.msprt_p),
  }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis
          dataKey="n" stroke="#71717a" tick={{ fontSize: 11, fontFamily: "JetBrains Mono" }}
          tickLine={false} axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
        />
        <YAxis
          domain={[0, 1]} stroke="#71717a" width={40}
          tick={{ fontSize: 11, fontFamily: "JetBrains Mono" }}
          tickLine={false} axisLine={false}
        />
        <Tooltip content={<PTooltip alpha={alpha} />} />
        <ReferenceLine
          y={alpha} stroke="#ef4444" strokeDasharray="5 4"
          label={{ value: `α=${alpha}`, fill: "#ef4444", fontSize: 10, position: "insideBottomRight" }}
        />
        <Line type="monotone" dataKey="naive_p" stroke="#3b82f6" strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line type="monotone" dataKey="msprt_p" stroke="#10b981" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
