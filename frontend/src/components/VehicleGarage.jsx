import React, { useEffect, useRef, useState } from "react";
import {
  Car,
  Sparkles,
  Lock,
  Unlock,
  Volume2,
  Palette,
  Check,
  ShieldAlert,
  KeyRound,
} from "lucide-react";
import {
  VEHICLES,
  PAINT_PRESETS,
  DECAL_PRESETS,
  UNDERGLOW_PRESETS,
  HORN_PRESETS,
  getVehicleById,
  isVehicleUnlocked,
  resolveHornType,
  checkSecretPlateUnlock,
} from "../game/vehicles";
import {
  drawLightbar,
  drawProceduralVehicle,
  drawVehicleDecals,
  drawVehicleUnderglow,
  getVehicleTopDownSprite,
} from "../game/spriteManager";
import { sounds } from "../game/sound";

function StatBar({ label, value, max = 5, accent = "bg-amber-400" }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-14 text-slate-300 uppercase tracking-wider font-semibold">
        {label}
      </span>
      <div className="flex-1 flex gap-1">
        {Array.from({ length: max }).map((_, idx) => (
          <div
            key={idx}
            className={`h-1.5 flex-1 rounded-full ${
              idx < value ? accent : "bg-emerald-950/90 border border-white/10"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function LiveTopDownPreview({ vehicle, loadout }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let rafId = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const draw = (nowMs) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle asphalt showroom grid
      ctx.fillStyle = "#0b1714";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255, 199, 44, 0.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Spotlight
      const spot = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, w * 0.45);
      spot.addColorStop(0, "rgba(255, 199, 44, 0.14)");
      spot.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2, h / 2);
      const scale = vehicle.id === "lion_trax" ? 2.5 : 3.2;
      ctx.scale(scale, scale);
      ctx.rotate(Math.sin(nowMs / 1800) * 0.12);

      const L = vehicle.specs.length;
      const W = vehicle.specs.width;
      drawVehicleUnderglow(ctx, L, W, loadout);

      const sprite = getVehicleTopDownSprite(vehicle, loadout);
      if (sprite) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
        ctx.beginPath();
        ctx.roundRect(-L / 2 + 2.4, -W / 2 + 2.4, L, W, 4);
        ctx.fill();
        ctx.drawImage(sprite, -L / 2 - 2.5, -W / 2 - 2.5, L + 5, W + 5);
        drawVehicleDecals(ctx, L, W, loadout);
        if (vehicle.hasLightbar) {
          drawLightbar(ctx, L * 0.02, W, nowMs);
        }
      } else {
        drawProceduralVehicle(ctx, vehicle, loadout, {
          length: L,
          width: W,
          steerAngle: Math.sin(nowMs / 950) * 0.25,
          isBraking: false,
          gear: "D",
          nowMs,
        });
      }
      ctx.restore();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [vehicle, loadout]);

  return (
    <canvas
      ref={canvasRef}
      width={260}
      height={130}
      className="w-full h-[130px] rounded-xl border border-amber-400/25 shadow-inner"
    />
  );
}

export function VehicleGarage({
  loadout,
  onChangeLoadout,
  playerStats,
  recentRuns = [],
}) {
  const [activeTab, setActiveTab] = useState("general");
  const [showroomFailed, setShowroomFailed] = useState({});
  const [unlockBanner, setUnlockBanner] = useState(null);

  const selectedVehicle = getVehicleById(loadout.vehicleId);
  const filteredVehicles = VEHICLES.filter((v) => v.category === activeTab);

  const updateLoadout = (patch) => {
    onChangeLoadout({ ...loadout, ...patch });
  };

  const handlePlateChange = (raw) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9 -]/g, "").slice(0, 8);
    const secretHit = checkSecretPlateUnlock(clean);
    if (secretHit === "__ALL__") {
      updateLoadout({ plateText: clean, demoUnlockAll: true });
      setUnlockBanner("Secret plate activated: All Easter Egg vehicles unlocked!");
    } else if (secretHit && !(loadout.secretUnlocked || []).includes(secretHit)) {
      const unlockedCar = getVehicleById(secretHit);
      updateLoadout({
        plateText: clean,
        secretUnlocked: [...(loadout.secretUnlocked || []), secretHit],
      });
      setUnlockBanner(`Secret plate unlocked: ${unlockedCar.name}!`);
    } else {
      updateLoadout({ plateText: clean });
    }
  };

  const handleTestHorn = () => {
    sounds.init();
    sounds.playHorn(resolveHornType(loadout, selectedVehicle));
  };

  const hasShowroomImg =
    Boolean(selectedVehicle.sprites?.showroom) && !showroomFailed[selectedVehicle.id];

  return (
    <div className="flex flex-col gap-5">
      {/* Header + Demo Unlock Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase font-bold text-amber-400 tracking-widest mb-1">
            Step 2 of 4 • Campus Garage & Customization
          </div>
          <h2
            className="text-2xl sm:text-3xl font-bold font-chakra text-white"
            style={{ letterSpacing: "0.05em" }}
          >
            Build Your Campus Ride
          </h2>
        </div>

        <button
          type="button"
          onClick={() => updateLoadout({ demoUnlockAll: !loadout.demoUnlockAll })}
          className={`px-3.5 py-2 rounded-xl border text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
            loadout.demoUnlockAll
              ? "bg-amber-400/20 border-amber-400 text-amber-300"
              : "bg-emerald-950/80 border-white/20 text-slate-300 hover:border-amber-400/50"
          }`}
          title="Instantly unlock all Easter Egg vehicles for demos & testing"
        >
          {loadout.demoUnlockAll ? (
            <Unlock className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <KeyRound className="w-3.5 h-3.5 text-slate-400" />
          )}
          <span>{loadout.demoUnlockAll ? "Demo Unlock: ON" : "Demo Unlock All"}</span>
        </button>
      </div>

      {unlockBanner && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-400/15 border border-amber-400/50 text-amber-200 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400 flex-shrink-0" />
            {unlockBanner}
          </span>
          <button
            type="button"
            onClick={() => setUnlockBanner(null)}
            className="text-amber-300 hover:text-white text-[11px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 2-Column Garage Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: Vehicle Roster Picker (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("general")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === "general"
                  ? "bg-amber-400 text-emerald-950 border-amber-300 shadow"
                  : "bg-emerald-950/75 text-slate-300 border-white/15 hover:border-amber-400/40"
              }`}
            >
              <Car className="w-3.5 h-3.5" />
              Campus Rides (7)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("easter_egg")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === "easter_egg"
                  ? "bg-amber-400 text-emerald-950 border-amber-300 shadow"
                  : "bg-emerald-950/75 text-slate-300 border-white/15 hover:border-amber-400/40"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Easter Eggs (6)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
            {filteredVehicles.map((v) => {
              const unlocked = isVehicleUnlocked(v, loadout, playerStats, recentRuns);
              const isSelected = loadout.vehicleId === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => unlocked && updateLoadout({ vehicleId: v.id })}
                  className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 ${
                    !unlocked
                      ? "bg-slate-950/55 border-white/10 opacity-65 cursor-not-allowed"
                      : isSelected
                        ? "bg-emerald-900/80 border-amber-400 ring-2 ring-amber-400/60 shadow-lg cursor-pointer"
                        : "bg-emerald-950/75 border-white/15 hover:border-amber-400/45 hover:bg-emerald-900/45 cursor-pointer"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white leading-tight truncate">
                        {v.name}
                      </div>
                      <div className="text-[10px] uppercase tracking-wider text-amber-300/90 font-semibold mt-0.5">
                        {v.badge}
                      </div>
                    </div>
                    {!unlocked ? (
                      <Lock className="w-4 h-4 text-slate-400 flex-shrink-0" />
                    ) : isSelected ? (
                      <span className="w-5 h-5 rounded-full bg-amber-400 text-emerald-950 flex items-center justify-center flex-shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    ) : (
                      <span
                        className="w-4 h-4 rounded-full border border-white/40 flex-shrink-0"
                        style={{ backgroundColor: v.defaultColor }}
                      />
                    )}
                  </div>

                  <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">
                    {unlocked ? v.tagline : v.unlockHint}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Live Showroom Preview & Mod Controls (5 cols) */}
        <div className="lg:col-span-5 bg-emerald-950/85 border border-amber-400/30 rounded-2xl p-4 flex flex-col gap-3.5">
          {/* Showroom 3/4 Card (if generated) + Live Top-Down Canvas */}
          <div className="flex flex-col gap-2">
            {hasShowroomImg && (
              <div className="relative rounded-xl overflow-hidden border border-amber-400/30 bg-slate-950/70 h-32 flex items-center justify-center">
                <img
                  src={selectedVehicle.sprites.showroom}
                  alt={selectedVehicle.name}
                  onError={() =>
                    setShowroomFailed((prev) => ({ ...prev, [selectedVehicle.id]: true }))
                  }
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            )}
            <LiveTopDownPreview vehicle={selectedVehicle} loadout={loadout} />
          </div>

          {/* Vehicle Specs */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold font-chakra text-amber-300">
                {selectedVehicle.name}
              </span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-emerald-900/90 border border-emerald-600/40 text-emerald-200">
                {selectedVehicle.engineType.replace("_", " ")}
              </span>
            </div>
            <StatBar label="Speed" value={selectedVehicle.ratings.speed} />
            <StatBar label="Agility" value={selectedVehicle.ratings.agility} accent="bg-emerald-400" />
            <StatBar label="Size" value={selectedVehicle.ratings.size} accent="bg-sky-400" />
          </div>

          {/* Paint Swatches */}
          <div className="flex flex-col gap-1.5">
            <div className="text-[10px] uppercase font-bold tracking-widest text-slate-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Palette className="w-3 h-3 text-amber-400" /> Paint Finish
              </span>
              <label className="text-[10px] text-amber-300 cursor-pointer flex items-center gap-1">
                <span>Custom</span>
                <input
                  type="color"
                  value={loadout.customHex || selectedVehicle.defaultColor}
                  onChange={(e) =>
                    updateLoadout({ paintId: "custom", customHex: e.target.value })
                  }
                  className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PAINT_PRESETS.map((p) => {
                const active = loadout.paintId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.label}
                    onClick={() => updateLoadout({ paintId: p.id })}
                    style={{ background: p.swatch }}
                    className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                      active
                        ? "border-amber-300 scale-110 ring-2 ring-amber-400/60"
                        : "border-white/30 hover:scale-105"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Decals & Underglow */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-300 mb-1">
                Stripes / Decal
              </label>
              <select
                value={loadout.decalId || "none"}
                onChange={(e) => updateLoadout({ decalId: e.target.value })}
                className="w-full bg-emerald-950 border border-white/20 rounded-lg px-2 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
              >
                {DECAL_PRESETS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-300 mb-1">
                Underglow Neon
              </label>
              <select
                value={loadout.underglowId || "none"}
                onChange={(e) => updateLoadout({ underglowId: e.target.value })}
                className="w-full bg-emerald-950 border border-white/20 rounded-lg px-2 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
              >
                {UNDERGLOW_PRESETS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Louisiana Vanity Plate + Horn Picker */}
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-300 mb-1">
                LA Vanity Plate
              </label>
              <div className="bg-slate-100 rounded-lg border-2 border-blue-900 px-2 py-1 flex flex-col items-center">
                <span className="text-[7px] font-bold uppercase tracking-widest text-blue-900 leading-none">
                  Louisiana
                </span>
                <input
                  type="text"
                  value={loadout.plateText || ""}
                  maxLength={8}
                  placeholder="LIONUP"
                  onChange={(e) => handlePlateChange(e.target.value)}
                  className="w-full text-center font-mono font-extrabold text-sm tracking-widest text-slate-900 bg-transparent outline-none uppercase"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-widest text-slate-300 mb-1">
                Horn (Press H)
              </label>
              <div className="flex gap-1.5">
                <select
                  value={loadout.hornId || "default"}
                  onChange={(e) => updateLoadout({ hornId: e.target.value })}
                  className="flex-1 min-w-0 bg-emerald-950 border border-white/20 rounded-lg px-2 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
                >
                  {HORN_PRESETS.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleTestHorn}
                  title="Test Horn"
                  className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/50 text-amber-300 cursor-pointer flex items-center justify-center"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {selectedVehicle.id === "lion_trax" && (
            <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-2.5 py-1.5 flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
              <span>Hard Mode: Wide turning radius — swing wide into lots!</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
