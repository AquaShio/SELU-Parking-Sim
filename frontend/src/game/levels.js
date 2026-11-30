// Per-level gameplay settings. The level number is what gets saved with each run
// (and what backend/data/config/difficulty.json is keyed by), so keep them stable.

export const LEVELS = {
  1: {
    name: 'Morning Commute',
    desc: '42% lot fullness, light pedestrian flow',
    occupancy: 0.42,
  },
  2: {
    name: 'Midday Class Rush',
    desc: '58% lot fullness, active pedestrian crosswalks',
    occupancy: 0.58,
  },
  3: {
    name: 'Final Exam Rush',
    desc: '72% full, heavy traffic, thunderstorm & slick roads',
    occupancy: 0.72,
    rain: true,
    startToast: 'Storm warning: wet roads — brake early, the car will slide',
  },
  4: {
    name: 'Night Class',
    desc: 'Pitch dark campus — you only see what your headlights hit',
    occupancy: 0.5,
    night: true,
    startToast: 'Night class: it is dark out there — watch for students in your headlights',
  },
  5: {
    name: 'Lions Game Day',
    desc: 'Stadium-side lots taken by tailgaters, crowds everywhere',
    occupancy: 0.78,
    gameDay: true,
    extraPedestriansPerPath: 2,
    startToast: 'Game Day! Stadium and Cook Field lots are packed with tailgaters',
  },
  6: {
    name: 'Move-In Day',
    desc: 'You are driving a big, slow moving truck — find a stall it fits',
    occupancy: 0.6,
    forcedVehicleId: 'moving_truck',
    startToast: 'Move-In Day: you are in the moving truck — wide turns and early braking',
  },
};

// Lots that tailgaters take over on Game Day (matched by lot name)
export const TAILGATE_LOT_PATTERN = /stadium|cook field|driving range|gate [0-9]/i;

export function getLevel(level) {
  return LEVELS[level] || LEVELS[1];
}
