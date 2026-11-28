const BASE_URL = '/api';

export async function fetchPlayer() {
  try {
    const res = await fetch(`${BASE_URL}/player`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch player');
    return await res.json();
  } catch (err) {
    console.warn('API error (fetchPlayer):', err);
    return { id: 'offline-guest', created_at: new Date().toISOString(), runs_played: 0, best_score: 0 };
  }
}

export async function fetchMap(mapId = 'selu_campus') {
  const res = await fetch(`${BASE_URL}/maps/${mapId}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load map: ${mapId}`);
  return await res.json();
}

export async function fetchPermitsConfig() {
  try {
    const res = await fetch(`${BASE_URL}/maps/config/permits`);
    if (!res.ok) throw new Error('Failed to load permits');
    return await res.json();
  } catch {
    return { permits: {} };
  }
}

export async function fetchDifficultyConfig() {
  try {
    const res = await fetch(`${BASE_URL}/maps/config/difficulty`);
    if (!res.ok) throw new Error('Failed to load difficulty');
    return await res.json();
  } catch {
    return { levels: {} };
  }
}

export async function savePlayerVehicle(vehicleConfig) {
  try {
    const res = await fetch(`${BASE_URL}/player/vehicle`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ vehicle_config: vehicleConfig })
    });
    if (!res.ok) throw new Error('Failed to save vehicle config');
    return await res.json();
  } catch (err) {
    console.warn('Vehicle config saved locally only:', err);
    return { status: 'local_only' };
  }
}

export async function startRun({ mapId, permitType, difficulty, destinationBuilding, vehicleId, vehiclePlate }) {
  try {
    const res = await fetch(`${BASE_URL}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        map_id: mapId,
        permit_type: permitType,
        difficulty,
        destination_building: destinationBuilding,
        vehicle_id: vehicleId || null,
        vehicle_plate: vehiclePlate || null
      })
    });
    if (!res.ok) throw new Error('Failed to start run');
    return await res.json();
  } catch (err) {
    console.warn('Fallback local run ID:', err);
    return { id: Date.now(), player_id: 'offline', map_id: mapId, permit_type: permitType, difficulty, vehicle_id: vehicleId };
  }
}

export async function finishRun(runId, { result, timeToPark, strikes, alignmentOffset }) {
  try {
    const res = await fetch(`${BASE_URL}/runs/${runId}/finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        result,
        time_to_park: timeToPark,
        strikes,
        alignment_offset: alignmentOffset
      })
    });
    if (!res.ok) throw new Error('Failed to finish run');
    return await res.json();
  } catch (err) {
    console.warn('Finish run offline calculation:', err);
    return { id: runId, result, score: result === 'parked' ? 1250 - (strikes * 200) : 0 };
  }
}

export async function sendTelemetryBatch(runId, samples) {
  if (!samples || samples.length === 0) return;
  try {
    await fetch(`${BASE_URL}/runs/${runId}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ samples })
    });
  } catch (err) {
    // Non-blocking telemetry batch drop
  }
}

export async function logEvent(runId, t, eventType, details = null) {
  try {
    await fetch(`${BASE_URL}/runs/${runId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ t, event_type: eventType, details })
    });
  } catch {
    // Non-blocking
  }
}

export async function fetchRecentRuns(limit = 6) {
  try {
    const res = await fetch(`${BASE_URL}/runs?limit=${limit}`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch runs');
    return await res.json();
  } catch (err) {
    console.warn('API error (fetchRecentRuns):', err);
    return [];
  }
}

export async function saveMapStalls(mapId, lots) {
  const payloadLots = lots.map((lot) => ({
    id: lot.id,
    stalls: (lot.stalls || []).map((s) => ({
      id: s.id,
      lot_id: s.lot_id || lot.id,
      x: Number(s.x),
      y: Number(s.y),
      width: Number(s.width),
      height: Number(s.height),
      angle: Number(s.angle || 0),
      stall_type: s.stall_type || 'commuter',
      ...(s.facing_angle != null ? { facing_angle: Number(s.facing_angle) } : {}),
      ...(s.parking_mode ? { parking_mode: s.parking_mode } : {})
    }))
  }));
  const res = await fetch(`${BASE_URL}/maps/${mapId}/stalls`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lots: payloadLots })
  });
  if (!res.ok) throw new Error('Failed to save map stalls');
  return await res.json();
}

export function getExportCsvUrl(runId) {
  return `${BASE_URL}/runs/${runId}/export.csv`;
}
