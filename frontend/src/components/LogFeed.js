import React from "react";
import { AnimatePresence, motion } from "framer-motion";

export default function LogFeed({ log }) {
  return (
    <div className="log-scroll h-full overflow-y-auto" data-testid="log-feed">
      <div className="flex label-mono px-3 py-2 border-b border-white/10 sticky top-0 bg-[#121212] z-10">
        <span className="w-16">user</span>
        <span className="w-14">arm</span>
        <span className="w-16">conv</span>
        <span className="flex-1 text-right">nbr%</span>
      </div>
      <AnimatePresence initial={false}>
        {log.map((e) => (
          <motion.div
            key={e.user_id}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="flex items-center font-mono text-xs px-3 py-2 border-b border-white/5"
            data-testid="log-row"
          >
            <span className="w-16 text-gray-500">#{e.user_id}</span>
            <span className="w-14">
              <span
                className={`px-1.5 py-0.5 text-[10px] ${
                  e.treatment ? "bg-emerald-500/15 text-emerald-400" : "bg-white/10 text-gray-300"
                }`}
              >
                {e.treatment ? "T" : "C"}
              </span>
            </span>
            <span className={`w-16 ${e.converted ? "text-white" : "text-gray-600"}`}>
              {e.converted ? "✓ 1" : "· 0"}
            </span>
            <span className="flex-1 text-right text-gray-400">
              {(e.neighbor_frac * 100).toFixed(0)}%
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
