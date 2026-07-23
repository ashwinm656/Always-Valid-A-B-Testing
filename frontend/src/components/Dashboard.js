import React, { useEffect, useRef, useState, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Play, Pause, RotateCcw, Activity, AlertTriangle, TrendingUp,
  Users, ShieldCheck, ShieldAlert, Gauge, Radio, ChevronRight,
} from "lucide-react";
import { createExperiment, advanceExperiment, resetExperiment } from "@/lib/api";
import EffectChart from "@/components/EffectChart";
import PValueChart from "@/components/PValueChart";
import LogFeed from "@/components/LogFeed";

const VARIANTS = [
  { key: "clean", label: "Clean", color: "#10b981", hint: "True +2pp lift" },
  { key: "interference", label: "Interference", color: "#ef4444", hint: "Cluster spillover" },
  { key: "null", label: "Null", color: "#eab308", hint: "Zero effect" },
];

const SPEEDS = [
  { label: "1×", steps: 20 },
  { label: "5×", steps: 80 },
  { label: "25×", steps: 300 },
];

const pp = (v) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(2)}pp`;

export default function Dashboard() {
  const [variant, setVariant] = useState("clean");
  const [state, setState] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [loading, setLoading] = useState(true);

  const idRef = useRef(null);
  const inFlight = useRef(false);
  const doneRef = useRef(false);

  const start = useCallback(async (v) => {
    setLoading(true);
    setPlaying(false);
    doneRef.current = false;
    const s = await createExperiment({ variant: v, n: 6000, n_clusters: 60 });
    idRef.current = s.id;
    setState(s);
    setLoading(false);
  }, []);

  useEffect(() => { start(variant); }, [variant, start]);

  useEffect(() => {
    if (!playing) return;
    const speed = SPEEDS[speedIdx].steps;
    const tick = async () => {
      if (inFlight.current || !idRef.current || doneRef.current) return;
      inFlight.current = true;
      try {
        const s = await advanceExperiment(idRef.current, speed);
        setState(s);
        if (s.done) { doneRef.current = true; setPlaying(false); }
      } finally {
        inFlight.current = false;
      }
    };
    const h = setInterval(tick, 350);
    return () => clearInterval(h);
  }, [playing, speedIdx]);

  const handleReset = async () => {
    if (!idRef.current) return;
    setPlaying(false);
    doneRef.current = false;
    const s = await resetExperiment(idRef.current);
    setState(s);
  };

  if (loading || !state) {
    return (
      <div className="h-screen flex items-center justify-center label-mono">
        initializing engine…
      </div>
    );
  }

  const cur = state.current;
  const inf = state.interference;
  const progress = state.total ? (state.cursor / state.total) * 100 : 0;
  const relLift = cur && cur.pC > 0 ? (cur.delta / cur.pC) * 100 : 0;

  const decisionMap = {
    winner: { text: "WINNER DETECTED", cls: "text-emerald-400 border-emerald-500/40 bg-emerald-500/10", Icon: TrendingUp },
    loser: { text: "NEGATIVE EFFECT", cls: "text-red-400 border-red-500/40 bg-red-500/10", Icon: TrendingUp },
    collecting: { text: "NO WINNER YET", cls: "text-gray-300 border-white/15 bg-white/5", Icon: Activity },
  };
  const dec = decisionMap[state.decision] || decisionMap.collecting;

  return (
    <div className="w-full max-w-[1600px] mx-auto p-4 md:p-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 label-mono mb-1">
            <Radio size={12} className="text-blue-400 live-dot" /> streaming causal inference engine
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tighter">
            Always-Valid A/B Testing
          </h1>
        </div>
        <div className="flex items-center gap-6 font-mono text-xs text-gray-400">
          <div><span className="label-mono block">α</span>{state.alpha}</div>
          <div><span className="label-mono block">mixture τ</span>{state.tau}</div>
          <div><span className="label-mono block">stream</span>{state.cursor}/{state.total}</div>
        </div>
      </header>

      {/* Control bar */}
      <div className="panel p-4 mb-4 flex flex-wrap items-center gap-4" data-testid="control-panel">
        <div className="flex items-center gap-2">
          {VARIANTS.map((v) => (
            <button
              key={v.key}
              data-testid={`variant-${v.key}`}
              onClick={() => setVariant(v.key)}
              className={`px-3 py-2 text-xs font-mono uppercase tracking-wider border transition-colors ${
                variant === v.key
                  ? "border-white/40 bg-white/10 text-white"
                  : "border-white/10 text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <span className="inline-block w-2 h-2 mr-2" style={{ background: v.color }} />
              {v.label}
            </button>
          ))}
        </div>

        <div className="h-6 w-px bg-white/10" />

        <button
          data-testid="play-pause-btn"
          onClick={() => setPlaying((p) => !p)}
          disabled={state.done}
          className="flex items-center gap-2 px-4 py-2 text-xs font-mono uppercase tracking-wider bg-white text-black hover:bg-gray-200 disabled:opacity-40 transition-colors"
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {playing ? "Pause" : state.done ? "Done" : "Stream"}
        </button>
        <button
          data-testid="reset-btn"
          onClick={handleReset}
          className="flex items-center gap-2 px-3 py-2 text-xs font-mono uppercase tracking-wider border border-white/10 text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
        >
          <RotateCcw size={14} /> Reset
        </button>

        <div className="flex items-center gap-1 ml-auto">
          <Gauge size={14} className="text-gray-500 mr-1" />
          {SPEEDS.map((s, i) => (
            <button
              key={s.label}
              data-testid={`speed-${i}`}
              onClick={() => setSpeedIdx(i)}
              className={`px-2.5 py-1.5 text-xs font-mono border transition-colors ${
                speedIdx === i ? "border-white/40 text-white bg-white/10" : "border-white/10 text-gray-500 hover:text-white"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="w-full h-1 bg-white/5 mt-1">
          <div className="h-full bg-blue-500 transition-all duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Interference banner */}
      {inf.flag && (
        <motion.div
          initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
          data-testid="interference-banner"
          className="mb-4 flex items-start gap-3 p-4 border border-red-500 bg-red-950/50 text-red-300"
        >
          <AlertTriangle size={20} className="shrink-0 mt-0.5 text-red-400" />
          <div className="text-sm">
            <div className="font-semibold text-red-200 uppercase tracking-wide">
              SUTVA violation — network interference detected
            </div>
            <div className="font-mono text-xs text-red-400/90 mt-1">
              neighbor-treatment coefficient β = {inf.coef.toFixed(4)} · t = {inf.tstat.toFixed(2)} · p = {inf.pvalue.toExponential(2)} · severity {inf.severity}
            </div>
            <div className="text-red-300/70 text-xs mt-1">
              Outcomes depend on peers' treatment. The reported effect is confounded by spillover — the naive lift is not causal.
            </div>
          </div>
        </motion.div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <StatCard testid="stat-lift" label="Estimated lift" icon={<TrendingUp size={14} />}
          value={cur ? pp(cur.delta) : "—"}
          sub={cur ? `${relLift >= 0 ? "+" : ""}${relLift.toFixed(1)}% relative · truth ${pp(state.true_effect)}` : ""}
          color={state.decision === "winner" ? "#10b981" : state.decision === "loser" ? "#ef4444" : "#ffffff"} />

        <StatCard testid="stat-decision" label="Always-valid decision" icon={<dec.Icon size={14} />}
          value={<span className={`text-lg px-2 py-1 border ${dec.cls}`}>{dec.text}</span>}
          sub={`min p (any-time) = ${state.running_min_p < 1 ? state.running_min_p.toFixed(4) : "—"}`}
          raw />

        <StatCard testid="stat-sample" label="Sample size" icon={<Users size={14} />}
          value={cur ? cur.n.toLocaleString() : "0"}
          sub={cur ? `T ${cur.nT.toLocaleString()} · C ${cur.nC.toLocaleString()}` : ""} />

        <StatCard testid="stat-interference" label="Interference" icon={inf.flag ? <ShieldAlert size={14} /> : <ShieldCheck size={14} />}
          value={<span className={inf.flag ? "text-red-400" : inf.tested ? "text-emerald-400" : "text-gray-400"}>
            {inf.flag ? "DETECTED" : inf.tested ? "CLEAR" : "PENDING"}
          </span>}
          sub={inf.tested ? `spillover t = ${inf.tstat.toFixed(2)}` : "need ≥200 obs"}
          raw />
      </div>

      {/* Charts + log */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 flex flex-col gap-4">
          <div className="panel p-4 h-[300px] flex flex-col" data-testid="effect-chart">
            <ChartHeader title="Treatment effect (pp)" >
              <Legend items={[
                { c: "#ffffff", t: "estimate" },
                { c: "#10b981", t: "always-valid CS" },
                { c: "#3b82f6", t: "naive 95%" },
              ]} />
            </ChartHeader>
            <div className="flex-1 min-h-0">
              <EffectChart timeline={state.timeline} trueEffect={state.true_effect} />
            </div>
          </div>

          <div className="panel p-4 h-[280px] flex flex-col" data-testid="pvalue-chart">
            <ChartHeader title="The peeking problem — p-value vs sample size">
              <Legend items={[
                { c: "#3b82f6", t: "naive p" },
                { c: "#10b981", t: "always-valid p" },
                { c: "#ef4444", t: `α=${state.alpha}` },
              ]} />
            </ChartHeader>
            <div className="flex-1 min-h-0">
              <PValueChart timeline={state.timeline} alpha={state.alpha} />
            </div>
            <div className="label-mono mt-2 flex gap-4">
              <span className={state.naive_ever_sig ? "text-red-400" : "text-gray-500"}>
                naive crossed α: {state.naive_ever_sig ? "yes ⚠" : "no"}
              </span>
              <span className={state.msprt_ever_sig ? "text-emerald-400" : "text-gray-500"}>
                always-valid significant: {state.msprt_ever_sig ? "yes" : "no"}
              </span>
            </div>
          </div>
        </div>

        <div className="panel flex flex-col h-[596px]" data-testid="feed-panel">
          <div className="p-4 border-b border-white/10 flex items-center gap-2">
            <ChevronRight size={14} className="text-blue-400" />
            <span className="label-mono">live event stream</span>
          </div>
          <div className="flex-1 min-h-0">
            <LogFeed log={state.log} />
          </div>
        </div>
      </div>

      <p className="label-mono mt-6 text-gray-600">{state.description}</p>
    </div>
  );
}

function StatCard({ label, value, sub, icon, color, raw, testid }) {
  return (
    <div className="panel p-4" data-testid={testid}>
      <div className="flex items-center justify-between mb-3">
        <span className="label-mono">{label}</span>
        <span className="text-gray-500">{icon}</span>
      </div>
      {raw ? (
        <div>{value}</div>
      ) : (
        <div className="font-mono text-3xl font-bold tracking-tight" style={{ color: color || "#fff" }}>
          {value}
        </div>
      )}
      {sub && <div className="font-mono text-[11px] text-gray-500 mt-2">{sub}</div>}
    </div>
  );
}

function ChartHeader({ title, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
      <span className="label-mono text-gray-400">{title}</span>
      {children}
    </div>
  );
}

function Legend({ items }) {
  return (
    <div className="flex items-center gap-3">
      {items.map((i) => (
        <span key={i.t} className="flex items-center gap-1.5 font-mono text-[10px] text-gray-400">
          <span className="w-3 h-0.5" style={{ background: i.c }} /> {i.t}
        </span>
      ))}
    </div>
  );
}
