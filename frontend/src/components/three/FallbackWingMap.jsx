import React, { useState, useMemo } from "react";
import { motion } from "motion/react";
import StatusBadge from "../ui/StatusBadge.jsx";
import {
  Building2,
  Box,
  Layers,
  Search,
  Filter,
  Flame,
  Sun,
  Waves,
  ShieldCheck,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import { isRefugeFloor } from "./SocietyTower3D.jsx";

export function FallbackWingMap({ flats = [], onSelectFlat, selectedFlat, onSwitchTo3D }) {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedTier, setSelectedTier] = useState("ALL"); // 'ALL' | 'LOW' (1-10) | 'MID' (11-20) | 'HIGH' (21-30) | 'PENTHOUSE' (31+)
  const [searchQuery, setSearchQuery] = useState("");
  const [floorSearch, setFloorSearch] = useState("");

  // Group flats dynamically by wing and then by floor (descending)
  const { wingsData, wingKeys, counts, maxFloor } = useMemo(() => {
    const wingsMap = {};
    const stats = { PAID: 0, PENDING: 0, OVERDUE: 0, VACANT: 0 };
    let highestFloor = 1;

    flats.forEach((f) => {
      const wKey = f.wing || f.wing_name || "A";
      const isVacant = f.occupancy_type === "VACANT";
      const statusVal = f.bill_status || f.status || (isVacant ? "VACANT" : "PAID");

      if (isVacant) stats.VACANT++;
      else if (statusVal === "PAID") stats.PAID++;
      else if (statusVal === "OVERDUE") stats.OVERDUE++;
      else stats.PENDING++;

      if (!wingsMap[wKey]) {
        wingsMap[wKey] = {
          code: wKey,
          floors: {},
          allFlats: [],
        };
      }

      wingsMap[wKey].allFlats.push(f);
      const floorNum = Number(f.floor) || 1;
      if (floorNum > highestFloor) highestFloor = floorNum;

      if (!wingsMap[wKey].floors[floorNum]) {
        wingsMap[wKey].floors[floorNum] = [];
      }
      wingsMap[wKey].floors[floorNum].push(f);
    });

    const keys = Object.keys(wingsMap).sort();

    // Sort flats within each floor by number
    keys.forEach((w) => {
      const floors = wingsMap[w].floors;
      Object.keys(floors).forEach((fNum) => {
        floors[fNum].sort((a, b) =>
          String(a.number).localeCompare(String(b.number), undefined, { numeric: true })
        );
      });
    });

    return { wingsData: wingsMap, wingKeys: keys, counts: stats, maxFloor: highestFloor };
  }, [flats]);

  return (
    <div className="w-full h-full flex flex-col justify-between p-5 bg-[var(--bg-card)] rounded-3xl border border-[var(--border-subtle)] shadow-xl transition-colors duration-200 overflow-hidden">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#F59E0B]" />
              2D High-Rise Architectural Elevation & Floorplate
            </h4>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#14B8A6]/15 text-[#14B8A6] font-semibold border border-[#14B8A6]/30">
              {maxFloor >= 20 ? "30+ SKYSCRAPER" : "FLOORPLATE"}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
            {flats.length} total units across {wingKeys.length} wing(s) · Up to {maxFloor} Floors with NBC Fire Refuge
          </p>
        </div>

        {/* Right Action Controls: High-Rise Tier Filter & 3D Switch */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* High-Rise Tier Selector */}
          {maxFloor >= 15 && (
            <div className="flex items-center gap-1 bg-black/5 dark:bg-white/5 p-1 rounded-xl border border-[var(--border-subtle)] text-xs font-mono">
              <span className="text-[10px] text-slate-400 pl-1">Tier:</span>
              {[
                { id: "ALL", label: "All" },
                { id: "LOW", label: "1-10" },
                { id: "MID", label: "11-20" },
                { id: "HIGH", label: "21-30" },
                { id: "PENTHOUSE", label: "Skydeck" },
              ].map((tier) => (
                <button
                  key={tier.id}
                  onClick={() => setSelectedTier(tier.id)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] transition ${
                    selectedTier === tier.id
                      ? "bg-[#14B8A6] text-white font-bold shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-white"
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          )}

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-black/5 dark:bg-white/5 p-1 rounded-xl border border-[var(--border-subtle)] text-xs font-mono">
            {["ALL", "PAID", "PENDING", "OVERDUE", "VACANT"].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2 py-0.5 rounded-lg text-[10px] transition ${
                  statusFilter === st
                    ? "bg-[#F59E0B] text-[#0B0F17] font-bold shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {onSwitchTo3D && (
            <button
              onClick={onSwitchTo3D}
              className="px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] font-bold text-xs flex items-center gap-1.5 transition shadow-md shadow-[#F59E0B]/20 cursor-pointer"
            >
              <Box className="w-3.5 h-3.5" />
              Switch to 3D Twin
            </button>
          )}
        </div>
      </div>

      {/* Main Floor-by-Floor Architectural Grid */}
      <div
        className={`grid gap-6 flex-1 overflow-y-auto py-3 pr-1 ${
          wingKeys.length === 1
            ? "grid-cols-1"
            : wingKeys.length === 2
            ? "grid-cols-1 md:grid-cols-2"
            : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
        }`}
      >
        {wingKeys.map((wKey, idx) => {
          const wing = wingsData[wKey];
          const wingThemeColor = idx % 2 === 0 ? "text-[#F59E0B]" : "text-[#14B8A6]";
          const wingBorderColor = idx % 2 === 0 ? "border-[#F59E0B]/20" : "border-[#14B8A6]/20";

          // Get sorted floors descending (highest floor on top)
          let floorNumbersDesc = Object.keys(wing.floors)
            .map(Number)
            .sort((a, b) => b - a);

          // Apply Tier Filter
          if (selectedTier === "LOW") floorNumbersDesc = floorNumbersDesc.filter((f) => f >= 1 && f <= 10);
          else if (selectedTier === "MID") floorNumbersDesc = floorNumbersDesc.filter((f) => f >= 11 && f <= 20);
          else if (selectedTier === "HIGH") floorNumbersDesc = floorNumbersDesc.filter((f) => f >= 21 && f <= 30);
          else if (selectedTier === "PENTHOUSE") floorNumbersDesc = floorNumbersDesc.filter((f) => f > 30);

          return (
            <div
              key={wKey}
              className={`p-4 rounded-2xl bg-[var(--bg-surface-elevated)] border ${wingBorderColor} space-y-3 flex flex-col`}
            >
              {/* Wing Header */}
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold tracking-wider uppercase font-mono ${wingThemeColor}`}>
                    Wing {wKey}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    ({wing.allFlats.length} Flats · {floorNumbersDesc.length} Visible Floors)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Dual Lifts Active</span>
                </div>
              </div>

              {/* Skydeck Banner (If viewing top tier or all) */}
              {(selectedTier === "ALL" || selectedTier === "PENTHOUSE") && (
                <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/30 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-sky-400 font-mono text-[11px] font-semibold">
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span>Rooftop Skydeck & 45kW Solar PV Array</span>
                  </div>
                  <span className="text-[10px] font-mono text-sky-300">Level {maxFloor + 1}</span>
                </div>
              )}

              {/* Floor Plates Stacked Architecturally (Top floor on top) */}
              <div className="space-y-2.5 overflow-y-auto flex-1 max-h-[380px] pr-1">
                {floorNumbersDesc.map((floorNum) => {
                  const floorFlats = wing.floors[floorNum] || [];
                  const isRefuge = isRefugeFloor(floorNum, maxFloor);

                  return (
                    <div
                      key={floorNum}
                      className={`p-2.5 rounded-xl border space-y-2 transition ${
                        isRefuge
                          ? "bg-orange-950/20 border-orange-500/40"
                          : "bg-[var(--bg-card)] border-[var(--border-subtle)]"
                      }`}
                    >
                      {/* Floor Header with Refuge Indicator */}
                      <div className="flex items-center justify-between text-[11px] font-mono pb-1 border-b border-[var(--border-subtle)]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            Floor {floorNum}
                          </span>
                          {isRefuge && (
                            <span className="px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-400 border border-orange-500/30 text-[9px] font-bold flex items-center gap-1">
                              <Flame className="w-2.5 h-2.5" />
                              NBC REFUGE BALCONY
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-500">{floorFlats.length} Flats</span>
                      </div>

                      {/* Flats on this floor (Clean multi-column layout for 4, 6, 8 flats) */}
                      <div
                        className={`grid gap-2 ${
                          floorFlats.length <= 2
                            ? "grid-cols-2"
                            : floorFlats.length <= 4
                            ? "grid-cols-2 sm:grid-cols-2"
                            : "grid-cols-2 sm:grid-cols-3"
                        }`}
                      >
                        {floorFlats.map((flat) => {
                          const isSelected = selectedFlat?.id === flat.id;
                          const isVacant = flat.occupancy_type === "VACANT";
                          const statusVal =
                            flat.bill_status || flat.status || (isVacant ? "VACANT" : "PAID");

                          const isMatchingFilter =
                            statusFilter === "ALL" ||
                            (statusFilter === "VACANT"
                              ? isVacant
                              : statusVal === statusFilter);

                          const statusStyle = isVacant
                            ? "border-slate-500/30 bg-slate-500/10 hover:border-slate-400 text-slate-400"
                            : statusVal === "PAID"
                            ? "border-[#14B8A6]/30 bg-[#14B8A6]/10 hover:border-[#14B8A6] text-[#14B8A6]"
                            : statusVal === "OVERDUE"
                            ? "border-[#E11D48]/30 bg-[#E11D48]/10 hover:border-[#E11D48] text-[#E11D48]"
                            : "border-[#F59E0B]/30 bg-[#F59E0B]/10 hover:border-[#F59E0B] text-[#F59E0B]";

                          const ownerDisplay =
                            flat.resident_name ||
                            flat.owner ||
                            (isVacant ? "Vacant Unit" : `Resident (${flat.number})`);

                          const amountDisplay =
                            flat.unpaid_amount !== undefined && Number(flat.unpaid_amount) > 0
                              ? `₹${Number(flat.unpaid_amount).toLocaleString("en-IN")}`
                              : flat.latest_bill_amount !== undefined && Number(flat.latest_bill_amount) > 0
                              ? `₹${Number(flat.latest_bill_amount).toLocaleString("en-IN")}`
                              : flat.amount ||
                                (flat.area_sqft
                                  ? `₹${(Number(flat.area_sqft) * 5.5).toLocaleString("en-IN")}`
                                  : "₹7,500");

                          return (
                            <motion.button
                              key={flat.id}
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() =>
                                onSelectFlat &&
                                onSelectFlat({
                                  ...flat,
                                  wing: wKey,
                                  owner: ownerDisplay,
                                  amount: amountDisplay,
                                  status: statusVal,
                                })
                              }
                              className={`p-2 rounded-xl border text-left transition relative cursor-pointer ${statusStyle} ${
                                isSelected ? "ring-2 ring-[#F59E0B] shadow-lg shadow-[#F59E0B]/20" : ""
                              } ${!isMatchingFilter ? "opacity-25" : "opacity-100"}`}
                            >
                              <div className="flex justify-between items-start">
                                <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                                  {wKey}-{flat.number}
                                </span>
                                <span className="text-[9px] text-slate-500 font-mono truncate max-w-[50px]">
                                  {flat.bhk}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-700 dark:text-slate-300 truncate mt-0.5 font-medium">
                                {ownerDisplay}
                              </div>
                              <div className="flex justify-between items-center mt-1.5 pt-1 border-t border-[var(--border-subtle)] text-[10px] font-mono">
                                <StatusBadge status={statusVal} className="text-[8px] px-1 py-0" />
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {amountDisplay}
                                </span>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Podium Amenities Footer */}
              {(selectedTier === "ALL" || selectedTier === "LOW") && (
                <div className="p-2.5 rounded-xl bg-teal-950/30 border border-teal-500/30 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-teal-400 font-mono text-[11px] font-semibold">
                    <Waves className="w-4 h-4 text-[#14B8A6]" />
                    <span>Podium Level: Pool, Clubhouse & EV Bays</span>
                  </div>
                  <span className="text-[10px] font-mono text-teal-300">Level 0 (G)</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend Footer */}
      <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 flex-wrap gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#14B8A6]" /> Paid ({counts.PAID})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Pending ({counts.PENDING})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E11D48]" /> Overdue ({counts.OVERDUE})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#64748B]" /> Vacant ({counts.VACANT})
          </span>
          <span className="text-slate-400">|</span>
          <span className="flex items-center gap-1 text-orange-400 font-mono text-[11px]">
            <Flame className="w-3 h-3 text-orange-400" /> Refuge Balconies (Fl 7, 14, 21, 28)
          </span>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          Indian NBC 2016 Fire Safety & High-Rise Floorplate Compliant
        </span>
      </div>
    </div>
  );
}

export default FallbackWingMap;