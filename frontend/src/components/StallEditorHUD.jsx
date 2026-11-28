import React from "react";
import {
  RotateCw,
  FlipHorizontal2,
  Plus,
  Trash2,
  Save,
  X,
  Crosshair,
  Layers,
} from "lucide-react";

const STALL_TYPES = [
  { id: "freshman", label: "Freshman (Brown)" },
  { id: "upperclass", label: "Upperclass (Yellow)" },
  { id: "faculty", label: "Faculty (Red)" },
  { id: "resident", label: "Resident (Burgundy)" },
  { id: "visitor", label: "Visitor (Green)" },
];

const PARKING_MODES = [
  { id: "aisle", label: "Aisle (Pull-In)" },
  { id: "parallel", label: "Parallel (Flow)" },
  { id: "any", label: "Any Direction" },
];

export function StallEditorHUD({
  selectedStall,
  selectedCount = 0,
  selectedLot,
  resolvedRule,
  dirtyCount,
  isSaving,
  onUpdateStall,
  onFlipStall,
  onFlipLot,
  onCopyStall,
  onPasteStall,
  hasCopiedStall,
  copiedCount = 0,
  onClearSelection,
  onAddStallAtCar,
  onDeleteStall,
  onSaveAll,
  onClose,
}) {
  const effectiveFacing =
    selectedStall?.facing_angle != null
      ? Math.round(selectedStall.facing_angle)
      : resolvedRule?.requiredAngleRad != null
        ? Math.round((((resolvedRule.requiredAngleRad * 180) / Math.PI) % 360 + 360) % 360)
        : Math.round(selectedStall?.angle || 0);

  const effectiveMode = selectedStall?.parking_mode || resolvedRule?.mode || "aisle";

  return (
    <div className="fixed top-20 right-4 z-40 w-80 bg-slate-950/92 backdrop-blur-md border-2 border-cyan-400/70 rounded-2xl shadow-2xl text-slate-100 p-4 flex flex-col gap-3 pointer-events-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5">
        <div>
          <div className="text-[10px] uppercase font-extrabold tracking-widest text-cyan-300 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            Stall Level Editor (F2)
          </div>
          <div className="text-[11px] text-slate-300 mt-0.5">
            Click / Shift+Click · Drag empty area to box-select
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          title="Exit Level Editor (F2)"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onAddStallAtCar}
          className="px-3 py-2 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add At Car
        </button>
        <button
          type="button"
          onClick={onSaveAll}
          disabled={isSaving}
          className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            dirtyCount > 0
              ? "bg-amber-400 hover:bg-amber-300 text-emerald-950 border-amber-200 shadow"
              : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/15"
          }`}
        >
          <Save className="w-3.5 h-3.5" />
          {isSaving ? "Saving..." : dirtyCount > 0 ? `Save (${dirtyCount})` : "Save JSON"}
        </button>
      </div>

      {/* Selected Stall Inspector */}
      {!selectedStall ? (
        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4 text-center text-xs text-slate-300 flex flex-col items-center gap-2">
          <Crosshair className="w-6 h-6 text-cyan-400" />
          <div>
            Click any parking stall on the map to edit its position, angle,
            permit type, or plate-facing arrow.
          </div>
          <div className="text-[10px] text-slate-400">
            Shortcuts: <kbd className="px-1 py-0.5 bg-slate-800 rounded">C/V</kbd> Copy/Paste ·{" "}
            <kbd className="px-1 py-0.5 bg-slate-800 rounded">F</kbd> Flip 180° ·{" "}
            <kbd className="px-1 py-0.5 bg-slate-800 rounded">Q/E</kbd> Rotate ·{" "}
            <kbd className="px-1 py-0.5 bg-slate-800 rounded">Del</kbd> Delete ·{" "}
            <kbd className="px-1 py-0.5 bg-slate-800 rounded">Ctrl+S</kbd> Save
          </div>
          {hasCopiedStall && (
            <button
              type="button"
              onClick={onPasteStall}
              className="mt-1 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-200 text-xs font-bold cursor-pointer"
            >
              Paste Copied Stall (V)
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 bg-slate-900/80 border border-cyan-400/30 rounded-xl p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-cyan-300 truncate">
                {selectedCount > 1 ? `${selectedCount} Stalls Selected (Batch)` : selectedStall.id}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {selectedLot?.name || selectedStall.lot_id}
                {selectedCount > 1 && onClearSelection && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      onClick={onClearSelection}
                      className="text-cyan-300 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDeleteStall}
              className="p-1.5 rounded-lg bg-red-950/80 hover:bg-red-900 border border-red-400/40 text-red-300 cursor-pointer"
              title={selectedCount > 1 ? `Delete ${selectedCount} Stalls (Del)` : "Delete Stall (Del)"}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Copy / Paste & Flip Controls */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCopyStall}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/20 text-slate-100 text-xs font-bold cursor-pointer"
            >
              {selectedCount > 1 ? `Copy ${selectedCount} (C)` : "Copy (C)"}
            </button>
            <button
              type="button"
              disabled={!hasCopiedStall}
              onClick={onPasteStall}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                hasCopiedStall
                  ? "bg-emerald-700/80 hover:bg-emerald-600 border-emerald-400/50 text-white cursor-pointer"
                  : "bg-slate-900 border-white/10 text-slate-500 cursor-not-allowed"
              }`}
            >
              {copiedCount > 1 ? `Paste ${copiedCount} (V)` : "Paste (V)"}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onFlipStall}
              className="px-2.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Flip 180° (F)
            </button>
            <button
              type="button"
              onClick={onFlipLot}
              className="px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              title="Flip the facing direction of every stall in this lot"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Flip Lot
            </button>
          </div>

          {/* Angle & Facing readout */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                Stall Angle ({Math.round(selectedStall.angle || 0)}°)
              </label>
              <input
                type="range"
                min={0}
                max={359}
                value={Math.round(((selectedStall.angle || 0) % 360 + 360) % 360)}
                onChange={(e) => {
                  const nextAngle = Number(e.target.value);
                  const delta = nextAngle - (selectedStall.angle || 0);
                  onUpdateStall({
                    angle: nextAngle,
                    facing_angle: ((effectiveFacing + delta) % 360 + 360) % 360,
                  });
                }}
                className="w-full accent-cyan-400"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                Nose Arrow ({effectiveFacing}°)
              </label>
              <input
                type="range"
                min={0}
                max={359}
                value={effectiveFacing}
                onChange={(e) =>
                  onUpdateStall({ facing_angle: Number(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </div>
          </div>

          {/* Size Controls */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                Width ({Number(selectedStall.width).toFixed(1)})
              </label>
              <input
                type="range"
                min={14}
                max={36}
                step={0.5}
                value={Number(selectedStall.width)}
                onChange={(e) => onUpdateStall({ width: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                Length ({Number(selectedStall.height).toFixed(1)})
              </label>
              <input
                type="range"
                min={24}
                max={60}
                step={0.5}
                value={Number(selectedStall.height)}
                onChange={(e) => onUpdateStall({ height: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </div>
          </div>

          {/* Mode & Permit Type */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                Plate Rule
              </label>
              <select
                value={effectiveMode}
                onChange={(e) => onUpdateStall({ parking_mode: e.target.value })}
                className="w-full bg-slate-950 border border-white/20 rounded-lg px-2 py-1 text-xs text-white"
              >
                {PARKING_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                Permit Zone
              </label>
              <select
                value={selectedStall.stall_type || "upperclass"}
                onChange={(e) => onUpdateStall({ stall_type: e.target.value })}
                className="w-full bg-slate-950 border border-white/20 rounded-lg px-2 py-1 text-xs text-white"
              >
                {STALL_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
