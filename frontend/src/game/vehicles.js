// SELU ParkSim — 13-Vehicle Registry, Cosmetics, Unlocks & Loadout Persistence

export const PAINT_PRESETS = [
  { id: 'signature', label: 'Signature', hex: null, swatch: 'linear-gradient(135deg, #00573D 0%, #FFC72C 50%, #dc2626 100%)', desc: 'Original factory / preset finish' },
  { id: 'selu_green', label: 'SELU Green', hex: '#00573D', swatch: '#00573D' },
  { id: 'lion_gold', label: 'Lion Gold', hex: '#D9A404', swatch: '#FFC72C' },
  { id: 'victory_red', label: 'Victory Red', hex: '#B91C1C', swatch: '#DC2626' },
  { id: 'pearl_white', label: 'Pearl White', hex: '#E5E7EB', swatch: '#F8FAFC' },
  { id: 'midnight_navy', label: 'Midnight Navy', hex: '#1E3A8A', swatch: '#1D4ED8' },
  { id: 'obsidian', label: 'Obsidian Black', hex: '#1E293B', swatch: '#0F172A' },
  { id: 'silver_ice', label: 'Silver Ice', hex: '#94A3B8', swatch: '#CBD5E1' },
  { id: 'bayou_teal', label: 'Bayou Teal', hex: '#0F766E', swatch: '#14B8A6' },
  { id: 'cajun_orange', label: 'Cajun Orange', hex: '#C2410C', swatch: '#F97316' },
  { id: 'mardi_purple', label: 'Mardi Purple', hex: '#6D28D9', swatch: '#8B5CF6' },
  { id: 'rose_quartz', label: 'Rose Quartz', hex: '#BE185D', swatch: '#EC4899' }
];

export const DECAL_PRESETS = [
  { id: 'none', label: 'Clean', desc: 'No stripes or decals' },
  { id: 'dual_gold', label: 'SELU Gold Stripes', color: '#FFC72C', desc: 'Twin campus racing stripes' },
  { id: 'dual_white', label: 'Rally White Stripes', color: '#F8FAFC', desc: 'Twin white sport stripes' },
  { id: 'dual_black', label: 'Stealth Black Stripes', color: '#0F172A', desc: 'Matte black twin stripes' },
  { id: 'center_stripe', label: 'Center Track Stripe', color: '#FFC72C', desc: 'Bold single center stripe' },
  { id: 'selu_badge', label: 'Lion Roof Crest', color: '#FFC72C', desc: 'SELU gold diamond crest on roof' }
];

export const UNDERGLOW_PRESETS = [
  { id: 'none', label: 'Off', color: null, swatch: '#1e293b' },
  { id: 'selu_gold', label: 'Lion Gold', color: '#FFC72C', swatch: '#FFC72C' },
  { id: 'selu_green', label: 'SELU Emerald', color: '#10B981', swatch: '#10B981' },
  { id: 'cyan_flux', label: 'Flux Cyan', color: '#38BDF8', swatch: '#38BDF8' },
  { id: 'crimson', label: 'Crimson', color: '#EF4444', swatch: '#EF4444' },
  { id: 'mardi_violet', label: 'Mardi Violet', color: '#A855F7', swatch: '#A855F7' },
  { id: 'hot_pink', label: 'Neon Pink', color: '#EC4899', swatch: '#EC4899' }
];

export const HORN_PRESETS = [
  { id: 'default', label: 'Vehicle Default' },
  { id: 'standard', label: 'Standard Dual-Tone' },
  { id: 'truck_air', label: 'Truck Air Horn' },
  { id: 'bus_air', label: 'Shuttle Diesel Horn' },
  { id: 'siren', label: 'UPD Chirp Siren' },
  { id: 'chime', label: 'Golf Cart Chime' },
  { id: 'musical', label: 'La Cucaracha / Van' },
  { id: 'meep', label: 'Compact Meep-Meep' },
  { id: 'flux', label: 'Flux Capacitor Zap' },
  { id: 'lion_roar', label: 'SELU Lion Roar' }
];

export const VEHICLES = [
  // ===================== GENERAL CAMPUS RIDES (7) =====================
  {
    id: 'cat_eye_silverado',
    name: '2004 "Cat-Eye" Silverado',
    shortName: 'Cat-Eye Silverado',
    category: 'general',
    badge: 'Requested Preset',
    tagline: 'Lowered single-cab short-bed, sun-faded roof clearcoat, blacked-out grille & cammed LS V8.',
    bodyType: 'pickup',
    defaultColor: '#B91C1C',
    accentColor: '#111827',
    signatureDetails: { fadedRoof: true, bedStrap: true, blackGrille: true },
    engineType: 'v8_cammed',
    defaultHorn: 'truck_air',
    specs: {
      length: 33.5,
      width: 15.8,
      wheelBase: 22.8,
      maxSpeedForward: 235,
      accelRate: 145,
      brakeRate: 310,
      maxSteerAngle: 0.55
    },
    ratings: { speed: 4, agility: 3, size: 4 },
    sprites: {
      topDown: '/assets/vehicles/cat_eye_silverado_topdown.png',
      showroom: '/assets/vehicles/cat_eye_silverado_showroom.png',
      mask: '/assets/vehicles/cat_eye_silverado_mask.png',
      spec: '/assets/vehicles/cat_eye_silverado_spec.png'
    }
  },
  {
    id: 'corolla_hybrid',
    name: '2021 Toyota Corolla Hybrid',
    shortName: 'Corolla Hybrid',
    category: 'general',
    badge: 'Requested Preset',
    tagline: 'Whisper-quiet EV crawl in parking lots that smoothly transitions into an I4 engine on N. Oak St.',
    bodyType: 'hybrid_sedan',
    defaultColor: '#E2E8F0',
    accentColor: '#38BDF8',
    engineType: 'hybrid',
    defaultHorn: 'standard',
    specs: {
      length: 29.0,
      width: 14.0,
      wheelBase: 20.0,
      maxSpeedForward: 225,
      accelRate: 132,
      brakeRate: 340,
      maxSteerAngle: 0.61
    },
    ratings: { speed: 3, agility: 5, size: 2 },
    sprites: {
      topDown: '/assets/vehicles/corolla_hybrid_topdown.png',
      showroom: '/assets/vehicles/corolla_hybrid_showroom.png',
      mask: '/assets/vehicles/corolla_hybrid_mask.png',
      spec: '/assets/vehicles/corolla_hybrid_spec.png'
    }
  },
  {
    id: 'lion_cruiser',
    name: 'SELU Lion Cruiser',
    shortName: 'Lion Cruiser',
    category: 'general',
    badge: 'Campus Default',
    tagline: 'Balanced Southeastern Green & Gold sporty campus sedan built for everyday commuter runs.',
    bodyType: 'sedan',
    defaultColor: '#00573D',
    accentColor: '#FFC72C',
    engineType: 'i4_sport',
    defaultHorn: 'standard',
    specs: {
      length: 30.0,
      width: 14.5,
      wheelBase: 20.5,
      maxSpeedForward: 225,
      accelRate: 135,
      brakeRate: 320,
      maxSteerAngle: 0.58
    },
    ratings: { speed: 3, agility: 4, size: 3 },
    sprites: {
      topDown: '/assets/vehicles/lion_cruiser_topdown.png',
      showroom: '/assets/vehicles/lion_cruiser_showroom.png',
      mask: '/assets/vehicles/lion_cruiser_mask.png',
      spec: '/assets/vehicles/lion_cruiser_spec.png'
    }
  },
  {
    id: 'commuter_beater',
    name: '2009 Commuter Beater',
    shortName: 'Commuter Beater',
    category: 'general',
    badge: 'Campus Staple',
    tagline: 'Battle-tested student sedan with a mismatched fender, zippy turn-in, and zero fear of door dings.',
    bodyType: 'beater',
    defaultColor: '#64748B',
    accentColor: '#334155',
    engineType: 'i4_beater',
    defaultHorn: 'meep',
    specs: {
      length: 28.5,
      width: 13.8,
      wheelBase: 19.6,
      maxSpeedForward: 220,
      accelRate: 128,
      brakeRate: 305,
      maxSteerAngle: 0.62
    },
    ratings: { speed: 3, agility: 4, size: 2 },
    sprites: {
      topDown: '/assets/vehicles/commuter_beater_topdown.png',
      showroom: '/assets/vehicles/commuter_beater_showroom.png',
      mask: '/assets/vehicles/commuter_beater_mask.png',
      spec: '/assets/vehicles/commuter_beater_spec.png'
    }
  },
  {
    id: 'compact_hatch',
    name: 'Compact Campus Hatchback',
    shortName: 'Compact Hatch',
    category: 'general',
    badge: 'Tight-Stall King',
    tagline: 'Shortest wheelbase in the standard class — glides effortlessly into narrow Union & Fayard stalls.',
    bodyType: 'hatchback',
    defaultColor: '#2563EB',
    accentColor: '#0F172A',
    engineType: 'i4_zippy',
    defaultHorn: 'meep',
    specs: {
      length: 25.0,
      width: 13.4,
      wheelBase: 17.2,
      maxSpeedForward: 215,
      accelRate: 134,
      brakeRate: 345,
      maxSteerAngle: 0.66
    },
    ratings: { speed: 3, agility: 5, size: 1 },
    sprites: {
      topDown: '/assets/vehicles/compact_hatch_topdown.png',
      showroom: '/assets/vehicles/compact_hatch_showroom.png',
      mask: '/assets/vehicles/compact_hatch_mask.png',
      spec: '/assets/vehicles/compact_hatch_spec.png'
    }
  },
  {
    id: 'muscle_coupe',
    name: 'Campus Muscle Coupe',
    shortName: 'Muscle Coupe',
    category: 'general',
    badge: 'V8 Coupe',
    tagline: 'Long hood, wide rear haunches, throaty V8 rumble, and lively tail-out slides in Level 3 rain.',
    bodyType: 'coupe',
    defaultColor: '#C2410C',
    accentColor: '#0F172A',
    engineType: 'v8_muscle',
    defaultHorn: 'standard',
    specs: {
      length: 31.2,
      width: 15.2,
      wheelBase: 21.0,
      maxSpeedForward: 245,
      accelRate: 162,
      brakeRate: 330,
      maxSteerAngle: 0.56
    },
    ratings: { speed: 5, agility: 3, size: 3 },
    sprites: {
      topDown: '/assets/vehicles/muscle_coupe_topdown.png',
      showroom: '/assets/vehicles/muscle_coupe_showroom.png',
      mask: '/assets/vehicles/muscle_coupe_mask.png',
      spec: '/assets/vehicles/muscle_coupe_spec.png'
    }
  },
  {
    id: 'campus_suv',
    name: 'Campus Full-Size SUV',
    shortName: 'Campus SUV',
    category: 'general',
    badge: 'Heavyweight',
    tagline: 'Tall, wide three-row cruiser — extra challenge squeezing between parked cars on exam day.',
    bodyType: 'suv',
    defaultColor: '#F1F5F9',
    accentColor: '#1E293B',
    engineType: 'v6_suv',
    defaultHorn: 'standard',
    specs: {
      length: 33.0,
      width: 16.2,
      wheelBase: 22.5,
      maxSpeedForward: 220,
      accelRate: 125,
      brakeRate: 295,
      maxSteerAngle: 0.53
    },
    ratings: { speed: 3, agility: 2, size: 4 },
    sprites: {
      topDown: '/assets/vehicles/campus_suv_topdown.png',
      showroom: '/assets/vehicles/campus_suv_showroom.png',
      mask: '/assets/vehicles/campus_suv_mask.png',
      spec: '/assets/vehicles/campus_suv_spec.png'
    }
  },

  // ===================== EASTER EGG RIDES (6) =====================
  {
    id: 'golf_cart',
    name: 'SELU Grounds Golf Cart',
    shortName: 'SELU Golf Cart',
    category: 'easter_egg',
    badge: 'Easter Egg',
    tagline: 'Tiny Green & Gold campus utility cart — fits in any stall sideways and turns on a dime.',
    bodyType: 'golf_cart',
    defaultColor: '#00573D',
    accentColor: '#FFC72C',
    engineType: 'golf_cart',
    defaultHorn: 'chime',
    unlockHint: 'Complete any 1 mission — or enter vanity plate ROOMIE',
    secretPlate: 'ROOMIE',
    unlockCheck: (stats, runs) => (stats?.runs_played || 0) >= 1 || runs.some((r) => r.result === 'parked'),
    specs: {
      length: 19.5,
      width: 10.8,
      wheelBase: 13.2,
      maxSpeedForward: 175,
      accelRate: 148,
      brakeRate: 370,
      maxSteerAngle: 0.72
    },
    ratings: { speed: 2, agility: 5, size: 1 },
    sprites: {
      topDown: '/assets/vehicles/golf_cart_topdown.png',
      showroom: '/assets/vehicles/golf_cart_showroom.png',
      mask: '/assets/vehicles/golf_cart_mask.png',
      spec: '/assets/vehicles/golf_cart_spec.png'
    }
  },
  {
    id: 'upd_cruiser',
    name: 'UPD Parking Enforcement',
    shortName: 'UPD Cruiser',
    category: 'easter_egg',
    badge: 'Easter Egg',
    tagline: 'Black & white campus patrol interceptor with working flashing red/blue lightbar & chirp siren.',
    bodyType: 'police',
    defaultColor: '#0F172A',
    accentColor: '#F8FAFC',
    hasLightbar: true,
    engineType: 'v8_muscle',
    defaultHorn: 'siren',
    unlockHint: 'Park cleanly with 0 strikes — or enter vanity plate UPD911',
    secretPlate: 'UPD911',
    unlockCheck: (_stats, runs) => runs.some((r) => r.result === 'parked' && (r.strikes || 0) === 0),
    specs: {
      length: 31.5,
      width: 15.0,
      wheelBase: 21.5,
      maxSpeedForward: 245,
      accelRate: 155,
      brakeRate: 345,
      maxSteerAngle: 0.58
    },
    ratings: { speed: 5, agility: 4, size: 3 },
    sprites: {
      topDown: '/assets/vehicles/upd_cruiser_topdown.png',
      showroom: '/assets/vehicles/upd_cruiser_showroom.png',
      mask: '/assets/vehicles/upd_cruiser_mask.png',
      spec: '/assets/vehicles/upd_cruiser_spec.png'
    }
  },
  {
    id: 'lion_trax',
    name: 'Lion Trax Shuttle Bus',
    shortName: 'Lion Trax Bus',
    category: 'easter_egg',
    badge: 'Hard Mode',
    tagline: 'Full-length Southeastern campus shuttle bus with diesel air-brakes. Good luck parking this!',
    bodyType: 'bus',
    defaultColor: '#F8FAFC',
    accentColor: '#00573D',
    engineType: 'diesel_bus',
    defaultHorn: 'bus_air',
    unlockHint: 'Score 1,200+ pts in any run — or enter vanity plate LIONTRAX',
    secretPlate: 'LIONTRAX',
    unlockCheck: (stats, runs) => (stats?.best_score || 0) >= 1200 || runs.some((r) => (r.score || 0) >= 1200),
    specs: {
      length: 46.0,
      width: 17.2,
      wheelBase: 30.5,
      maxSpeedForward: 190,
      accelRate: 92,
      brakeRate: 255,
      maxSteerAngle: 0.48
    },
    ratings: { speed: 2, agility: 1, size: 5 },
    sprites: {
      topDown: '/assets/vehicles/lion_trax_topdown.png',
      showroom: '/assets/vehicles/lion_trax_showroom.png',
      mask: '/assets/vehicles/lion_trax_mask.png',
      spec: '/assets/vehicles/lion_trax_spec.png'
    }
  },
  {
    id: 'time_machine',
    name: 'Time Machine Coupe',
    shortName: 'Time Machine',
    category: 'easter_egg',
    badge: 'Easter Egg',
    tagline: 'Brushed stainless steel gullwing coupe with glowing cyan flux vents & electric blue drift sparks.',
    bodyType: 'delorean',
    defaultColor: '#CBD5E1',
    accentColor: '#38BDF8',
    blueSparks: true,
    engineType: 'synth_flux',
    defaultHorn: 'flux',
    unlockHint: 'Park during the Level 3 Thunderstorm — or enter vanity plate OUTATIME',
    secretPlate: 'OUTATIME',
    unlockCheck: (_stats, runs) => runs.some((r) => r.result === 'parked' && r.difficulty === 3),
    specs: {
      length: 29.8,
      width: 14.6,
      wheelBase: 20.0,
      maxSpeedForward: 250,
      accelRate: 165,
      brakeRate: 340,
      maxSteerAngle: 0.60
    },
    ratings: { speed: 5, agility: 4, size: 3 },
    sprites: {
      topDown: '/assets/vehicles/time_machine_topdown.png',
      showroom: '/assets/vehicles/time_machine_showroom.png',
      mask: '/assets/vehicles/time_machine_mask.png',
      spec: '/assets/vehicles/time_machine_spec.png'
    }
  },
  {
    id: 'mystery_van',
    name: 'Retro Mystery Van',
    shortName: 'Mystery Van',
    category: 'easter_egg',
    badge: 'Easter Egg',
    tagline: 'Groovy 70s campus road-trip van with roof luggage rack and musical horn.',
    bodyType: 'van',
    defaultColor: '#14B8A6',
    accentColor: '#84CC16',
    engineType: 'v6_suv',
    defaultHorn: 'musical',
    unlockHint: 'Play 3 campus missions — or enter vanity plate SCOOBY',
    secretPlate: 'SCOOBY',
    unlockCheck: (stats, runs) => (stats?.runs_played || 0) >= 3 || runs.length >= 3,
    specs: {
      length: 33.5,
      width: 15.6,
      wheelBase: 22.0,
      maxSpeedForward: 210,
      accelRate: 118,
      brakeRate: 285,
      maxSteerAngle: 0.54
    },
    ratings: { speed: 3, agility: 2, size: 4 },
    sprites: {
      topDown: '/assets/vehicles/mystery_van_topdown.png',
      showroom: '/assets/vehicles/mystery_van_showroom.png',
      mask: '/assets/vehicles/mystery_van_mask.png',
      spec: '/assets/vehicles/mystery_van_spec.png'
    }
  },
  {
    id: 'bayou_mud_truck',
    name: 'Hammond Bayou Mud Truck',
    shortName: 'Bayou Mud Truck',
    category: 'easter_egg',
    badge: 'Louisiana Special',
    tagline: 'Sky-high lifted mud-tire rig with roaring V8 and oversized treads built for Tangipahoa Parish.',
    bodyType: 'mud_truck',
    defaultColor: '#15803D',
    accentColor: '#F59E0B',
    offroadGrip: true,
    engineType: 'v8_cammed',
    defaultHorn: 'truck_air',
    unlockHint: 'Score 1,500+ pts or play 5 runs — or enter vanity plate BAYOU',
    secretPlate: 'BAYOU',
    unlockCheck: (stats, runs) => (stats?.best_score || 0) >= 1500 || (stats?.runs_played || 0) >= 5 || runs.length >= 5,
    specs: {
      length: 35.5,
      width: 17.2,
      wheelBase: 23.8,
      maxSpeedForward: 230,
      accelRate: 150,
      brakeRate: 295,
      maxSteerAngle: 0.52
    },
    ratings: { speed: 4, agility: 2, size: 5 },
    sprites: {
      topDown: '/assets/vehicles/bayou_mud_truck_topdown.png',
      showroom: '/assets/vehicles/bayou_mud_truck_showroom.png',
      mask: '/assets/vehicles/bayou_mud_truck_mask.png',
      spec: '/assets/vehicles/bayou_mud_truck_spec.png'
    }
  },

  // ===================== LEVEL-ONLY VEHICLES (not shown in the garage) =====================
  {
    id: 'moving_truck',
    name: 'Lion Movers Box Truck',
    shortName: 'Moving Truck',
    category: 'level',
    badge: 'Move-In Day',
    tagline: 'A rented 16-foot box truck full of dorm furniture. Wide, long and slow to turn.',
    bodyType: 'box_truck',
    defaultColor: '#F8FAFC',
    accentColor: '#EA580C',
    engineType: 'v6_suv',
    defaultHorn: 'truck_air',
    specs: {
      length: 42.0,
      width: 18.0,
      wheelBase: 29.0,
      maxSpeedForward: 185,
      accelRate: 92,
      brakeRate: 235,
      maxSteerAngle: 0.44
    },
    ratings: { speed: 1, agility: 1, size: 5 }
  }
];

export const VEHICLE_MAP = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));

export const DEFAULT_LOADOUT = {
  vehicleId: 'cat_eye_silverado',
  paintId: 'signature',
  customHex: '#B91C1C',
  decalId: 'none',
  underglowId: 'none',
  plateText: 'LIONUP',
  hornId: 'default',
  demoUnlockAll: false,
  secretUnlocked: []
};

const STORAGE_KEY = 'selu_parksim_vehicle_loadout_v1';

export function getVehicleById(id) {
  return VEHICLE_MAP[id] || VEHICLE_MAP.lion_cruiser;
}

export function resolvePaintHex(loadout, vehicle) {
  if (!loadout || loadout.paintId === 'signature') {
    return vehicle?.defaultColor || '#00573D';
  }
  if (loadout.paintId === 'custom' && loadout.customHex) {
    return loadout.customHex;
  }
  const preset = PAINT_PRESETS.find((p) => p.id === loadout.paintId);
  return preset?.hex || vehicle?.defaultColor || '#00573D';
}

export function resolveHornType(loadout, vehicle) {
  if (!loadout || !loadout.hornId || loadout.hornId === 'default') {
    return vehicle?.defaultHorn || 'standard';
  }
  return loadout.hornId;
}

export function isVehicleUnlocked(vehicle, loadout, playerStats, recentRuns = []) {
  if (!vehicle || vehicle.category !== 'easter_egg') return true;
  if (loadout?.demoUnlockAll) return true;
  if (Array.isArray(loadout?.secretUnlocked) && loadout.secretUnlocked.includes(vehicle.id)) {
    return true;
  }
  if (typeof vehicle.unlockCheck === 'function') {
    return Boolean(vehicle.unlockCheck(playerStats, recentRuns));
  }
  return false;
}

export function checkSecretPlateUnlock(plateText) {
  const clean = (plateText || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return null;
  if (clean === 'SELUALL' || clean === 'LIONMODE') return '__ALL__';
  const match = VEHICLES.find((v) => v.secretPlate && v.secretPlate === clean);
  return match ? match.id : null;
}

export function loadSavedLoadout() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOADOUT };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_LOADOUT,
      ...parsed,
      secretUnlocked: Array.isArray(parsed.secretUnlocked) ? parsed.secretUnlocked : []
    };
  } catch {
    return { ...DEFAULT_LOADOUT };
  }
}

export function saveLoadoutLocal(loadout) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(loadout));
  } catch {
    // ignore storage quota errors
  }
}
