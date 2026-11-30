import React, { useEffect, useRef, useState, useCallback } from 'react';
import { fetchMap, fetchPlayer, fetchPermitsConfig, fetchDifficultyConfig, fetchRecentRuns, saveMapStalls, savePlayerVehicle, startRun, finishRun, logEvent } from './services/api';
import { VehiclePhysics } from './game/physics';
import { GameRenderer } from './game/renderer';
import { getLevel } from './game/levels';
import { TelemetryCollector } from './game/telemetryCollector';
import { sounds } from './game/sound';
import {
  DEFAULT_LOADOUT,
  getVehicleById,
  loadSavedLoadout,
  resolveHornType,
  saveLoadoutLocal
} from './game/vehicles';
import { HUD } from './components/HUD';
import { MissionSelect } from './components/MissionSelect';
import { DebriefModal } from './components/DebriefModal';
import { StallEditorHUD } from './components/StallEditorHUD';

export default function App() {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const vehicleRef = useRef(new VehiclePhysics(9248.7, 9788.8, 50));
  const telemetryRef = useRef(new TelemetryCollector(null));

  // Game UI & State
  const [gameState, setGameState] = useState('menu'); // 'menu' | 'playing' | 'debrief'
  const [mapData, setMapData] = useState(null);
  const [playerStats, setPlayerStats] = useState(null);
  const [recentRuns, setRecentRuns] = useState([]);
  const [permitsConfig, setPermitsConfig] = useState(null);
  const [difficultyConfig, setDifficultyConfig] = useState(null);

  // Active Run Configuration
  const [activeRunId, setActiveRunId] = useState(null);
  const [activePermit, setActivePermit] = useState('freshman');
  const [activeDestination, setActiveDestination] = useState(null);
  const [activeDifficulty, setActiveDifficulty] = useState(1);
  const [isFreeDrive, setIsFreeDrive] = useState(false);
  const [editorMode, setEditorMode] = useState(false);
  const [selectedStallIds, setSelectedStallIds] = useState([]);
  const [editorVersion, setEditorVersion] = useState(0);
  const [editorDirtyCount, setEditorDirtyCount] = useState(0);
  const [isSavingStalls, setIsSavingStalls] = useState(false);
  const [copiedStalls, setCopiedStalls] = useState([]);
  const draggingStallsRef = useRef(null);
  const marqueeRef = useRef(null);
  const lastMouseClientRef = useRef(null);
  const [vehicleLoadout, setVehicleLoadout] = useState(() => loadSavedLoadout());
  const vehicleSaveTimerRef = useRef(null);

  // Live Simulation Reactive Stats
  const [speedMph, setSpeedMph] = useState(0);
  const [gear, setGear] = useState('D');
  const [speedLimit, setSpeedLimit] = useState(15);
  const [timeRemaining, setTimeRemaining] = useState(120);
  const [strikes, setStrikes] = useState(0);
  const [distanceToDest, setDistanceToDest] = useState(0);
  const [destAngleDeg, setDestAngleDeg] = useState(0);
  const [parkingProgress, setParkingProgress] = useState(0);
  const [alertToast, setAlertToast] = useState(null);
  const [cameraZoom, setCameraZoom] = useState(1.65);
  const [cameraMode, setCameraMode] = useState('dynamic');
  const [isCruiseActive, setIsCruiseActive] = useState(false);
  const [cruiseSpeedMph, setCruiseSpeedMph] = useState(0);
  const [isPrecisionMode, setIsPrecisionMode] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [finishedRunData, setFinishedRunData] = useState(null);

  // Touch control inputs
  const [showTouch, setShowTouch] = useState(false);
  const touchInputs = useRef({ throttle: 0, brake: 0, steer: 0 });
  const toastTimeoutRef = useRef(null);
  const timeRemainingRef = useRef(120);
  const strikesRef = useRef(0);
  const activeRunIdRef = useRef(null);
  const activeDestinationRef = useRef(null);

  const showToast = useCallback((message, severity = 'warning', durationMs = 2400) => {
    setAlertToast({ message, severity });
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setAlertToast(null);
    }, durationMs);
  }, []);

  // Load initial backend data
  useEffect(() => {
    async function initData() {
      try {
        const [p, m, perm, diff, runs] = await Promise.all([
          fetchPlayer(),
          fetchMap('selu_campus'),
          fetchPermitsConfig(),
          fetchDifficultyConfig(),
          fetchRecentRuns()
        ]);
        setPlayerStats(p);
        if (p?.vehicle_config && typeof p.vehicle_config === 'object') {
          setVehicleLoadout((prev) => {
            const merged = { ...DEFAULT_LOADOUT, ...prev, ...p.vehicle_config };
            saveLoadoutLocal(merged);
            return merged;
          });
        }
        setRecentRuns(runs);
        setMapData(m);
        setPermitsConfig(perm);
        setDifficultyConfig(diff);
      } catch (e) {
        console.warn('Initialization notice:', e);
      }
    }
    initData();
  }, []);

  const handleResetVehicle = useCallback(() => {
    const sp = activeDestination?.spawn || mapData?.spawn || { x: 9248.7, y: 9788.8, heading: 50 };
    vehicleRef.current.reset(sp.x, sp.y, sp.heading);
    setIsCruiseActive(false);
    if (rendererRef.current) {
      rendererRef.current.camera.x = sp.x;
      rendererRef.current.camera.y = sp.y;
      rendererRef.current.camera.heading = null;
    }
    showToast('Vehicle reset to campus road spawn', 'warning', 1600);
  }, [activeDestination, mapData, showToast]);

  const handleToggleCruise = useCallback(() => {
    const v = vehicleRef.current;
    if (!v) return;
    const active = v.toggleCruise();
    setIsCruiseActive(active);
    if (active) {
      const curMph = Math.round(v.getSpeedMph());
      setCruiseSpeedMph(curMph);
      showToast(`Cruise Control Engaged: ${curMph} MPH`, 'warning', 1600);
    } else {
      showToast('Cruise Control Disengaged', 'warning', 1200);
    }
  }, [showToast]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.camera.mode = cameraMode;
      rendererRef.current.camera.heading = null;
    }
  }, [cameraMode]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.editorMode = editorMode;
      rendererRef.current.selectedStallIds = new Set(selectedStallIds);
      rendererRef.current.selectedStallId = selectedStallIds[selectedStallIds.length - 1] || null;
      if (!editorMode) rendererRef.current.selectionBox = null;
    }
  }, [editorMode, selectedStallIds]);

  const handleToggleCameraMode = useCallback(() => {
    setCameraMode(prev => prev === 'dynamic' ? 'static' : 'dynamic');
  }, []);

  const handleCycleZoom = useCallback(() => {
    const levels = [1.3, 1.65, 2.1];
    setCameraZoom(prev => {
      const idx = levels.findIndex(z => Math.abs(z - prev) < 0.1);
      const next = levels[(idx + 1) % levels.length];
      if (rendererRef.current) {
        rendererRef.current.camera.zoom = next;
      }
      return next;
    });
  }, []);

  // Keyboard controls listener
  useEffect(() => {
    const keys = {};

    function handleKeyDown(e) {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      const key = e.key.toLowerCase();
      keys[key] = true;
      if (e.key === 'Shift') {
        setIsPrecisionMode(true);
      }
      updateVehicleInputs();

      if (key === 'h') {
        sounds.playHorn();
      } else if (key === 'c' && gameState === 'playing' && !editorMode) {
        handleToggleCruise();
      } else if (key === 'r' && gameState === 'playing') {
        handleResetVehicle();
      } else if ((e.key === 'F2' || (e.shiftKey && key === 'e')) && gameState === 'playing') {
        e.preventDefault();
        setEditorMode((prev) => {
          const next = !prev;
          showToast(
            next
              ? 'Level Editor ON — Click stalls to select, drag to move, F to flip 180°, Ctrl+S to save'
              : 'Level Editor OFF',
            'warning',
            2600
          );
          return next;
        });
      }
    }

    function handleKeyUp(e) {
      const key = e.key.toLowerCase();
      keys[key] = false;
      if (e.key === 'Shift') {
        setIsPrecisionMode(false);
      }
      updateVehicleInputs();
    }

    function updateVehicleInputs() {
      const v = vehicleRef.current;
      if (!v) return;

      const isUp = keys['arrowup'] || keys['w'];
      const isDown = keys['arrowdown'] || keys['s'];
      const isLeft = keys['arrowleft'] || keys['a'];
      const isRight = keys['arrowright'] || keys['d'];
      const isHandbrake = keys[' '];
      const isShift = keys['shift'] || Boolean(keys['shiftleft'] || keys['shiftright']);

      v.inputs.throttle = isUp ? 1 : touchInputs.current.throttle;
      v.inputs.brake = isDown ? 1 : touchInputs.current.brake;
      v.inputs.steer = (isLeft ? -1 : (isRight ? 1 : 0)) || touchInputs.current.steer;
      v.inputs.handbrake = isHandbrake;
      v.inputs.precisionMode = isShift;
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [gameState, editorMode, handleResetVehicle, handleToggleCruise]);

  // Window resize handler for canvas
  useEffect(() => {
    function handleResize() {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
    }
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleChangeVehicleLoadout = useCallback((nextLoadout) => {
    setVehicleLoadout(nextLoadout);
    saveLoadoutLocal(nextLoadout);
    if (vehicleSaveTimerRef.current) clearTimeout(vehicleSaveTimerRef.current);
    vehicleSaveTimerRef.current = setTimeout(() => {
      savePlayerVehicle(nextLoadout);
    }, 350);
  }, []);

  // Start Free Drive / Explore Mode (no timer, no strikeout, open lots)
  const handleStartFreeDrive = ({ permitType = 'faculty', vehicleLoadout: incomingLoadout } = {}) => {
    const activeLoadout = incomingLoadout || vehicleLoadout || DEFAULT_LOADOUT;
    const vehicleSpec = getVehicleById(activeLoadout.vehicleId);
    const hornType = resolveHornType(activeLoadout, vehicleSpec);

    sounds.init();
    sounds.setVehicleAudio(vehicleSpec.engineType, hornType);
    setIsFreeDrive(true);
    setEditorMode(false);
    setSelectedStallIds([]);
    setActivePermit(permitType || 'faculty');
    setActiveDestination(null);
    setActiveDifficulty(0);
    setAlertToast(null);
    setIsCruiseActive(false);

    timeRemainingRef.current = 9999;
    strikesRef.current = 0;
    activeDestinationRef.current = null;
    activeRunIdRef.current = null;
    setActiveRunId(null);
    setTimeRemaining(9999);
    setStrikes(0);
    setParkingProgress(0);

    const sp = mapData?.spawn || { x: 9248.7, y: 9788.8, heading: 50 };
    vehicleRef.current.applyVehicleSpec(vehicleSpec);
    vehicleRef.current.reset(sp.x, sp.y, sp.heading);
    vehicleRef.current.wet = false;

    if (!rendererRef.current && canvasRef.current) {
      rendererRef.current = new GameRenderer(canvasRef.current);
    }
    if (rendererRef.current) {
      rendererRef.current.onLightning = () => sounds.playThunder();
      rendererRef.current.setPlayerLoadout(activeLoadout);
      rendererRef.current.editorMode = false;
      rendererRef.current.selectedStallId = null;
    }
    if (rendererRef.current && mapData) {
      rendererRef.current.camera.zoom = cameraZoom;
      rendererRef.current.camera.mode = cameraMode;
      rendererRef.current.initEntities(mapData, 0, sp);
    }

    setGameState('playing');
    showToast('Free Drive Mode — Explore campus freely! Press F2 anytime to edit parking stalls', 'warning', 3200);
  };

  // Start Run callback
  const handleStartMission = async ({ permitType, destination, difficulty, vehicleLoadout: incomingLoadout }) => {
    const level = getLevel(difficulty);
    const chosenLoadout = incomingLoadout || vehicleLoadout || DEFAULT_LOADOUT;
    // Some levels hand you a specific vehicle (e.g. the Move-In Day truck) in its stock look
    const activeLoadout = level.forcedVehicleId
      ? { ...chosenLoadout, vehicleId: level.forcedVehicleId, paintId: 'signature', decalId: 'none', underglowId: 'none', hornId: 'default' }
      : chosenLoadout;
    const vehicleSpec = getVehicleById(activeLoadout.vehicleId);
    const hornType = resolveHornType(activeLoadout, vehicleSpec);

    sounds.init();
    sounds.setVehicleAudio(vehicleSpec.engineType, hornType);
    setIsFreeDrive(false);
    setEditorMode(false);
    setSelectedStallIds([]);
    setActivePermit(permitType);
    setActiveDestination(destination);
    setActiveDifficulty(difficulty);
    setAlertToast(null);
    setIsCruiseActive(false);

    const timeLimit = destination?.time_limit_s || 120;
    timeRemainingRef.current = timeLimit;
    strikesRef.current = 0;
    activeDestinationRef.current = destination;
    setTimeRemaining(timeLimit);
    setStrikes(0);
    setParkingProgress(0);

    const sp = destination?.spawn || mapData?.spawn || { x: 9248.7, y: 9788.8, heading: 50 };
    vehicleRef.current.applyVehicleSpec(vehicleSpec);
    vehicleRef.current.reset(sp.x, sp.y, sp.heading);
    vehicleRef.current.wet = Boolean(level.rain);

    if (!rendererRef.current && canvasRef.current) {
      rendererRef.current = new GameRenderer(canvasRef.current);
    }
    if (rendererRef.current) {
      rendererRef.current.onLightning = () => sounds.playThunder();
      rendererRef.current.setPlayerLoadout(activeLoadout);
    }
    if (rendererRef.current && mapData) {
      rendererRef.current.camera.zoom = cameraZoom;
      rendererRef.current.camera.mode = cameraMode;
      rendererRef.current.initEntities(mapData, difficulty, sp);
    }
    if (level.startToast) {
      showToast(level.startToast, 'warning', 3500);
    }

    const run = await startRun({
      mapId: 'selu_campus',
      permitType,
      difficulty,
      destinationBuilding: destination?.building_id,
      vehicleId: activeLoadout.vehicleId,
      vehiclePlate: activeLoadout.plateText
    });

    activeRunIdRef.current = run.id;
    setActiveRunId(run.id);
    telemetryRef.current.setRunId(run.id);

    setGameState('playing');
  };

  // End Run callback
  const handleEndRun = useCallback(async (result, stallResult = null) => {
    sounds.stopEngine();
    sounds.stopRain();
    const timeUsed = (activeDestinationRef.current?.time_limit_s || 120) - timeRemainingRef.current;

    await telemetryRef.current.flush();

    if (result === 'parked') {
      sounds.playVictoryFanfare();
    } else {
      sounds.playStrikeBuzzer();
    }

    const finishPayload = {
      result,
      timeToPark: Math.max(1, Math.round(timeUsed)),
      strikes: strikesRef.current,
      alignmentOffset: stallResult?.alignmentOffset || 0.0
    };

    const currentRunId = activeRunIdRef.current;
    if (currentRunId) {
      const finished = await finishRun(currentRunId, finishPayload);
      setFinishedRunData(finished);
    }

    const [updatedPlayer, runs] = await Promise.all([fetchPlayer(), fetchRecentRuns()]);
    setPlayerStats(updatedPlayer);
    setRecentRuns(runs);

    setGameState('debrief');
  }, []);

  // Main 60FPS Game Loop
  useEffect(() => {
    if (gameState !== 'playing') {
      sounds.stopEngine();
      sounds.stopRain();
      return;
    }
    if (getLevel(activeDifficulty).rain) sounds.startRain();

    let animId;
    let lastTime = performance.now();
    let simTime = 0;
    let holdParkTimer = 0;
    const PARK_HOLD_SECONDS = 2.5; // Time stopped in a stall for the parking meter to fill
    let lastUiSec = Math.ceil(timeRemainingRef.current);
    let collisionStrikeCooldown = 0;
    let offroadExcursion = false; // Strike already issued for the current trip off the pavement
    let onRoadTimer = 0;
    let wrongWayTimer = 0;
    let wrongWayWarned = false;
    let wrongWayStrikeCooldown = 0;
    let backedInTicketStallId = null;
    let backedInCooldown = 0;
    let eligibleStallFound = null;

    if (!rendererRef.current && canvasRef.current) {
      rendererRef.current = new GameRenderer(canvasRef.current);
      if (mapData) {
        const sp = activeDestination?.spawn || mapData?.spawn;
        rendererRef.current.initEntities(mapData, activeDifficulty, sp);
      }
    }

    const environment = {
      speedLimitMph: 20,
      getObstacleCarOBBs: (wx, wy, rad) => rendererRef.current.getObstacleCarOBBs(wx, wy, rad),
      checkTreeCollision: (wx, wy, rad) => rendererRef.current.checkTreeCollision(wx, wy, rad),
      checkFootprintCollision: (pts) => rendererRef.current.checkFootprintCollision(pts),
      countOffroadPoints: (pts) => rendererRef.current.countOffroadPoints(pts)
    };

    function issueStrike(eventType, details, message) {
      sounds.playStrikeBuzzer();
      if (isFreeDrive) {
        showToast(`[Free Drive] ${message}`, 'warning', 2400);
        return;
      }
      showToast(message, 'error', 2800);
      strikesRef.current += 1;
      const nextS = strikesRef.current;
      setStrikes(nextS);
      logEvent(activeRunIdRef.current, simTime, eventType, details);
      if (nextS >= 3) {
        sounds.stopEngine();
        handleEndRun('strikeout');
      }
    }

    function loop(currentTime) {
      const dt = Math.min((currentTime - lastTime) / 1000, 0.05);
      lastTime = currentTime;
      simTime += dt;

      if (collisionStrikeCooldown > 0) collisionStrikeCooldown = Math.max(0, collisionStrikeCooldown - dt);
      if (wrongWayStrikeCooldown > 0) wrongWayStrikeCooldown = Math.max(0, wrongWayStrikeCooldown - dt);
      if (backedInCooldown > 0) backedInCooldown = Math.max(0, backedInCooldown - dt);

      const v = vehicleRef.current;
      const renderer = rendererRef.current;
      const map = mapData;

      if (v && renderer && map) {
        // 1. Physics & Solid Collision Update
        const collisionEvent = v.update(dt, environment);
        renderer.updateEntities(dt, v);

        if (collisionEvent) {
          if (collisionEvent.type === 'tree') {
            renderer.triggerTreeImpactEffect(collisionEvent.x, collisionEvent.y);
            sounds.playTreeRustle();
            if (collisionStrikeCooldown <= 0) {
              collisionStrikeCooldown = 1.6;
              issueStrike(
                'tree_collision_strike',
                { impact_mph: Math.round(collisionEvent.impactMph) },
                'Tree Collision! Avoid campus landscaping — Strike Issued'
              );
            }
          } else if (collisionEvent.type === 'vehicle_collision') {
            renderer.triggerImpactEffect(collisionEvent.x, collisionEvent.y, collisionEvent.obstacleId);
            sounds.playCurbThud();
            if (collisionStrikeCooldown <= 0) {
              collisionStrikeCooldown = 1.6;
              issueStrike(
                'vehicle_collision_strike',
                { impact_mph: Math.round(collisionEvent.impactMph), obstacle: collisionEvent.obstacleId },
                'Vehicle Collision! Do not hit parked cars — Strike Issued'
              );
            }
          } else if (collisionEvent.type === 'building') {
            renderer.triggerImpactEffect(collisionEvent.x, collisionEvent.y);
            sounds.playCurbThud();
            if (collisionStrikeCooldown <= 0) {
              collisionStrikeCooldown = 1.6;
              issueStrike(
                'building_collision_strike',
                { impact_mph: Math.round(collisionEvent.impactMph) },
                'Building Collision! Stay on campus roadways — Strike Issued'
              );
            }
          }
        }

        // Off-road: driving on grass is allowed, but each trip off the pavement costs one strike.
        // The trip ends after 1s back on pavement, so skimming an edge doesn't stack strikes.
        if (v.isOffroad) {
          onRoadTimer = 0;
          if (!offroadExcursion) {
            offroadExcursion = true;
            issueStrike(
              'offroad_strike',
              { speed: Math.round(v.getSpeedMph()) },
              'Off-Road! Keep on paved roads and lots — Strike Issued'
            );
          }
        } else if (offroadExcursion) {
          onRoadTimer += dt;
          if (onRoadTimer >= 1.0) offroadExcursion = false;
        }

        // 2. Audio update
        sounds.updateEngine(v.getSpeedMph(), v.inputs.throttle, v.isBraking);

        // 3. Telemetry 10Hz sampling
        telemetryRef.current.update(dt, simTime, v);

        // 4. Countdown Timer update (skipped in Free Drive)
        if (!isFreeDrive) {
          timeRemainingRef.current = Math.max(0, timeRemainingRef.current - dt);
          const curSec = Math.ceil(timeRemainingRef.current);
          if (curSec !== lastUiSec) {
            lastUiSec = curSec;
            setTimeRemaining(curSec);
          }
          if (timeRemainingRef.current <= 0) {
            handleEndRun('timeout');
            return;
          }
        }

        // 5. Speed Zone check & Governor sync (10 MPH in parking lots, 15 MPH SELU campus default, 20-25 MPH arterials)
        let currentZoneLimit = 15;
        if (renderer.isPointInAnyParkingLot(v.x, v.y)) {
          currentZoneLimit = 10;
        } else if (map.speed_zones) {
          for (const sz of map.speed_zones) {
            const [zx, zy, zw, zh] = sz.rect;
            if (v.x >= zx && v.x <= zx + zw && v.y >= zy && v.y <= zy + zh) {
              currentZoneLimit = sz.limit_mph;
              break;
            }
          }
        }
        setSpeedLimit(currentZoneLimit);
        environment.speedLimitMph = currentZoneLimit;

        // 5a. One-Way Street Enforcement
        const oneWayCheck = renderer.checkOneWayViolation(v);
        if (oneWayCheck?.violated) {
          wrongWayTimer += dt;
          if (wrongWayTimer >= 0.7 && !wrongWayWarned) {
            wrongWayWarned = true;
            showToast(`WRONG WAY on ${oneWayCheck.routeName}! Follow the road arrows!`, 'error', 2400);
          }
          if (wrongWayTimer >= 2.0 && wrongWayStrikeCooldown <= 0) {
            wrongWayStrikeCooldown = 5.0;
            wrongWayTimer = 0;
            wrongWayWarned = false;
            issueStrike(
              'wrong_way_strike',
              { route: oneWayCheck.routeName, speed: Math.round(v.getSpeedMph()) },
              `One-Way Violation (${oneWayCheck.routeName})! Ticket Strike Issued`
            );
          }
        } else {
          wrongWayTimer = Math.max(0, wrongWayTimer - dt * 2.0);
          if (wrongWayTimer === 0) wrongWayWarned = false;
        }

        // 5b. Pedestrian Collision Check
        const hitPed = renderer.checkPedestrianCollision(v);
        if (hitPed && v.getSpeedMph() > 1.8) {
          renderer.triggerImpactEffect(hitPed.x, hitPed.y);
          if (isFreeDrive) {
            showToast('[Free Drive] Watch out for pedestrians!', 'warning', 2000);
          } else {
            showToast('Pedestrian Struck! You hit a student — Game Over', 'error', 4000);
            logEvent(activeRunIdRef.current, simTime, 'pedestrian_hit', { speed: Math.round(v.getSpeedMph()), pedestrian: hitPed.id });
            handleEndRun('pedestrian_hit');
            return;
          }
        }

        // 6. Parking Stall Detection & Hold Meter
        eligibleStallFound = null;
        let isDocking = false;

        if (map.lots) {
          for (const lot of map.lots) {
            if (!lot.stalls) continue;
            for (const stall of lot.stalls) {
              if (renderer.occupiedStallIds.has(stall.id)) continue;

              if (Math.hypot(v.x - stall.x, v.y - stall.y) < 45) {
                const stallRule = renderer.getStallParkingRule(stall);
                const check = v.checkStallParking(stall, stallRule?.requiredAngleRad ?? null);
                if (check.isEligible) {
                  if (check.plateViolation) {
                    if (backedInCooldown <= 0 || backedInTicketStallId !== stall.id) {
                      backedInTicketStallId = stall.id;
                      backedInCooldown = 4.5;
                      const msg = stallRule?.mode === 'parallel'
                        ? 'UPD Plate Scanner Ticket! Parallel stalls must face the flow of traffic!'
                        : 'UPD Plate Scanner Ticket! Your rear license plate must face the driving aisle!';
                      issueStrike(
                        stallRule?.mode === 'parallel' ? 'parallel_wrong_way_ticket' : 'plate_not_facing_road_ticket',
                        { stall_id: stall.id, mode: stallRule?.mode },
                        msg
                      );
                    }
                    break;
                  }
                  const isPermitLegal = renderer.checkPermitAllowance(activePermit, stall.stall_type);
                  if (isPermitLegal) {
                    eligibleStallFound = stall;
                    isDocking = true;
                    // Only eligible once fully stopped; meter fills over PARK_HOLD_SECONDS
                    holdParkTimer += dt;
                    const progress = Math.min(1.0, holdParkTimer / PARK_HOLD_SECONDS);
                    setParkingProgress(progress);

                    if (progress >= 1.0) {
                      handleEndRun('parked', check);
                      return;
                    }
                  } else {
                    holdParkTimer += dt;
                    if (holdParkTimer > 1.2) {
                      holdParkTimer = 0;
                      issueStrike(
                        'permit_denied_strike',
                        { stall: stall.id, type: stall.stall_type },
                        `Unauthorized Stall (${stall.stall_type.toUpperCase()} Permit Required) — Strike Issued`
                      );
                    }
                  }
                  break;
                }
              }
            }
            if (isDocking) break;
          }
        }

        if (!isDocking) {
          holdParkTimer = Math.max(0, holdParkTimer - dt * 2.0);
          setParkingProgress(Math.min(1.0, holdParkTimer / PARK_HOLD_SECONDS));
        }

        // 7. Destination Compass Math (1 px at Zoom 19 ~= 0.422 ft)
        if (activeDestination && map.buildings) {
          const destBldg = map.buildings.find(b => b.id === activeDestination.building_id);
          if (destBldg) {
            const bx = destBldg.rect[0] + destBldg.rect[2] / 2;
            const by = destBldg.rect[1] + destBldg.rect[3] / 2;
            const distPx = Math.hypot(bx - v.x, by - v.y);
            const targetAngle = Math.atan2(by - v.y, bx - v.x);
            const cameraRotation = rendererRef.current?.camera.rotation ?? (-Math.PI / 2 - v.angle);
            const relAngle = ((targetAngle + cameraRotation + Math.PI / 2) * 180 / Math.PI + 360) % 360;

            setDistanceToDest(distPx * 0.422);
            setDestAngleDeg(relAngle);
          }
        }

        // 8. Sync reactive HUD states
        setSpeedMph(v.getSpeedMph());
        setGear(v.gear);
        setIsCruiseActive(v.cruiseActive);
        if (v.cruiseActive) {
          setCruiseSpeedMph(Math.round(v.cruiseTargetSpeed / 7.5));
        }

        // 9. Canvas Render
        renderer.render(
          map,
          v,
          activePermit,
          activeDestination,
          Math.min(1.0, holdParkTimer / PARK_HOLD_SECONDS),
          eligibleStallFound
        );
      }

      animId = requestAnimationFrame(loop);
    }

    animId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(animId);
      sounds.stopEngine();
      sounds.stopRain();
    };
  }, [gameState, mapData, activeDifficulty, activePermit, activeDestination, activeRunId, isFreeDrive, handleEndRun, showToast]);

  // --- LEVEL EDITOR HELPERS (F2) — Supports Single & Multi-Stall Batch Editing ---
  const getSelectedStallEntries = useCallback(() => {
    if (!mapData?.lots || selectedStallIds.length === 0) return [];
    const idSet = new Set(selectedStallIds);
    const entries = [];
    for (const lot of mapData.lots) {
      for (const s of (lot.stalls || [])) {
        if (idSet.has(s.id)) entries.push({ stall: s, lot });
      }
    }
    return entries;
  }, [mapData, selectedStallIds]);

  const handleUpdateSelectedStalls = useCallback((patch) => {
    const entries = getSelectedStallEntries();
    if (entries.length === 0) return;
    for (const { stall } of entries) {
      Object.assign(stall, patch);
      rendererRef.current?.invalidateStallRule(stall.id);
    }
    setEditorDirtyCount((c) => c + entries.length);
    setEditorVersion((v) => v + 1);
  }, [getSelectedStallEntries]);

  const handleFlipSelectedStalls = useCallback(() => {
    const entries = getSelectedStallEntries();
    if (entries.length === 0) return;
    for (const { stall } of entries) {
      const rule = rendererRef.current?.getStallParkingRule(stall);
      const curDeg = stall.facing_angle != null
        ? stall.facing_angle
        : (rule?.requiredAngleRad != null ? (rule.requiredAngleRad * 180) / Math.PI : (stall.angle || 0));
      stall.facing_angle = ((curDeg + 180) % 360 + 360) % 360;
      if (!stall.parking_mode || stall.parking_mode === 'any') {
        stall.parking_mode = rule?.mode === 'parallel' ? 'parallel' : 'aisle';
      }
      rendererRef.current?.invalidateStallRule(stall.id);
    }
    setEditorDirtyCount((c) => c + entries.length);
    setEditorVersion((v) => v + 1);
    if (entries.length > 1) {
      showToast(`Flipped ${entries.length} selected stalls 180°`, 'warning', 1500);
    }
  }, [getSelectedStallEntries, showToast]);

  const handleFlipSelectedLot = useCallback(() => {
    const entries = getSelectedStallEntries();
    const lot = entries[entries.length - 1]?.lot;
    if (!lot?.stalls?.length) return;
    for (const s of lot.stalls) {
      const rule = rendererRef.current?.getStallParkingRule(s);
      const curDeg = s.facing_angle != null
        ? s.facing_angle
        : (rule?.requiredAngleRad != null ? (rule.requiredAngleRad * 180) / Math.PI : (s.angle || 0));
      s.facing_angle = ((curDeg + 180) % 360 + 360) % 360;
      if (!s.parking_mode || s.parking_mode === 'any') {
        s.parking_mode = rule?.mode === 'parallel' ? 'parallel' : 'aisle';
      }
      rendererRef.current?.invalidateStallRule(s.id);
    }
    setEditorDirtyCount((c) => c + lot.stalls.length);
    setEditorVersion((v) => v + 1);
    showToast(`Flipped ${lot.stalls.length} stalls in ${lot.name}`, 'warning', 2000);
  }, [getSelectedStallEntries, showToast]);

  const handleAddStallAtCar = useCallback(() => {
    if (!mapData?.lots?.length) return;
    const v = vehicleRef.current;
    let targetLot = mapData.lots[0];
    let bestDist = Infinity;
    for (const lot of mapData.lots) {
      const refPt = lot.stalls?.[0] || (lot.polygon?.[0] ? { x: lot.polygon[0][0], y: lot.polygon[0][1] } : null);
      if (!refPt) continue;
      const d = Math.hypot(v.x - refPt.x, v.y - refPt.y);
      if (d < bestDist) {
        bestDist = d;
        targetLot = lot;
      }
    }
    const deg = ((v.getHeadingDeg() % 360) + 360) % 360;
    const newStall = {
      id: `${targetLot.id}_custom_${Date.now().toString().slice(-4)}`,
      lot_id: targetLot.id,
      x: Math.round(v.x * 10) / 10,
      y: Math.round(v.y * 10) / 10,
      width: 22.0,
      height: 38.0,
      angle: Math.round(deg * 10) / 10,
      facing_angle: Math.round(deg * 10) / 10,
      parking_mode: 'aisle',
      stall_type: targetLot.lot_type || 'upperclass'
    };
    if (!targetLot.stalls) targetLot.stalls = [];
    targetLot.stalls.push(newStall);
    rendererRef.current?.allStallsFlat.push(newStall);
    setSelectedStallIds([newStall.id]);
    setEditorDirtyCount((c) => c + 1);
    setEditorVersion((val) => val + 1);
    showToast(`Added stall ${newStall.id} at vehicle position`, 'warning', 1800);
  }, [mapData, showToast]);

  const handleCopySelectedStalls = useCallback(() => {
    const entries = getSelectedStallEntries();
    if (entries.length === 0) return;
    const cx = entries.reduce((sum, e) => sum + e.stall.x, 0) / entries.length;
    const cy = entries.reduce((sum, e) => sum + e.stall.y, 0) / entries.length;
    const templates = entries.map(({ stall }) => {
      const rule = rendererRef.current?.getStallParkingRule(stall);
      const resolvedFacing = stall.facing_angle != null
        ? stall.facing_angle
        : (rule?.requiredAngleRad != null ? Math.round((((rule.requiredAngleRad * 180) / Math.PI) % 360 + 360) % 360) : null);
      return {
        lot_id: stall.lot_id,
        dx: stall.x - cx,
        dy: stall.y - cy,
        width: stall.width,
        height: stall.height,
        angle: stall.angle || 0,
        stall_type: stall.stall_type || 'upperclass',
        ...(resolvedFacing != null ? { facing_angle: resolvedFacing } : {}),
        ...(stall.parking_mode || rule?.mode ? { parking_mode: stall.parking_mode || rule?.mode } : {})
      };
    });
    setCopiedStalls(templates);
    showToast(
      templates.length === 1
        ? `Copied 1 stall — hover & press V to paste`
        : `Copied ${templates.length} stalls (group) — hover & press V to paste`,
      'warning',
      1800
    );
  }, [getSelectedStallEntries, showToast]);

  const handlePasteStalls = useCallback(() => {
    if (!copiedStalls.length || !mapData?.lots?.length) return;
    const pos =
      lastMouseClientRef.current && rendererRef.current
        ? rendererRef.current.screenToWorld(lastMouseClientRef.current.x, lastMouseClientRef.current.y)
        : { x: vehicleRef.current.x, y: vehicleRef.current.y };
    const stamp = Date.now().toString().slice(-5);
    const pastedIds = [];
    copiedStalls.forEach((tpl, idx) => {
      const targetLot = mapData.lots.find((l) => l.id === tpl.lot_id) || mapData.lots[0];
      if (!targetLot) return;
      const { dx, dy, ...rest } = tpl;
      const newStall = {
        ...rest,
        id: `${targetLot.id}_copy_${stamp}_${idx}`,
        lot_id: targetLot.id,
        x: Math.round((pos.x + dx) * 10) / 10,
        y: Math.round((pos.y + dy) * 10) / 10
      };
      if (!targetLot.stalls) targetLot.stalls = [];
      targetLot.stalls.push(newStall);
      rendererRef.current?.allStallsFlat.push(newStall);
      pastedIds.push(newStall.id);
    });
    setSelectedStallIds(pastedIds);
    setEditorDirtyCount((c) => c + pastedIds.length);
    setEditorVersion((v) => v + 1);
    showToast(`Pasted ${pastedIds.length} stall${pastedIds.length > 1 ? 's' : ''} at cursor`, 'warning', 1400);
  }, [copiedStalls, mapData, showToast]);

  const handleDeleteSelectedStalls = useCallback(() => {
    const entries = getSelectedStallEntries();
    if (entries.length === 0) return;
    const idSet = new Set(entries.map((e) => e.stall.id));
    for (const lot of mapData.lots) {
      if (lot.stalls) {
        lot.stalls = lot.stalls.filter((s) => !idSet.has(s.id));
      }
    }
    if (rendererRef.current) {
      rendererRef.current.allStallsFlat = rendererRef.current.allStallsFlat.filter((s) => !idSet.has(s.id));
      for (const id of idSet) rendererRef.current.invalidateStallRule(id);
    }
    setSelectedStallIds([]);
    setEditorDirtyCount((c) => c + idSet.size);
    setEditorVersion((v) => v + 1);
    showToast(`Deleted ${idSet.size} stall${idSet.size > 1 ? 's' : ''}`, 'warning', 1600);
  }, [getSelectedStallEntries, mapData, showToast]);

  const handleSaveMapStalls = useCallback(async () => {
    if (!mapData?.lots) return;
    setIsSavingStalls(true);
    try {
      const res = await saveMapStalls('selu_campus', mapData.lots);
      setEditorDirtyCount(0);
      showToast(`Saved ${res.total_stalls} stalls to selu_campus.json!`, 'warning', 2600);
    } catch (e) {
      showToast('Failed to save stalls to backend', 'error', 2800);
    } finally {
      setIsSavingStalls(false);
    }
  }, [mapData, showToast]);

  // Editor-specific hotkeys (C/V = copy/paste, F = flip, Q/E = rotate, Del = delete, Ctrl+S = save)
  useEffect(() => {
    if (!editorMode || gameState !== 'playing') return;
    function onEditorKey(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 's') {
        e.preventDefault();
        handleSaveMapStalls();
      } else if (k === 'c') {
        e.preventDefault();
        handleCopySelectedStalls();
      } else if (k === 'v') {
        e.preventDefault();
        handlePasteStalls();
      } else if (k === 'f') {
        e.preventDefault();
        handleFlipSelectedStalls();
      } else if (k === 'q' || k === 'e') {
        const entries = getSelectedStallEntries();
        if (entries.length === 0) return;
        e.preventDefault();
        const step = e.shiftKey ? 1 : 5;
        const delta = k === 'e' ? step : -step;
        for (const { stall } of entries) {
          const nextAngle = (((stall.angle || 0) + delta) % 360 + 360) % 360;
          const rule = rendererRef.current?.getStallParkingRule(stall);
          const curFacing = stall.facing_angle != null
            ? stall.facing_angle
            : (rule?.requiredAngleRad != null ? (rule.requiredAngleRad * 180) / Math.PI : (stall.angle || 0));
          stall.angle = Math.round(nextAngle * 10) / 10;
          stall.facing_angle = Math.round((((curFacing + delta) % 360 + 360) % 360) * 10) / 10;
          rendererRef.current?.invalidateStallRule(stall.id);
        }
        setEditorDirtyCount((c) => c + entries.length);
        setEditorVersion((v) => v + 1);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelectedStalls();
      } else if (e.key === 'Escape') {
        setSelectedStallIds([]);
      }
    }
    window.addEventListener('keydown', onEditorKey);
    return () => window.removeEventListener('keydown', onEditorKey);
  }, [editorMode, gameState, getSelectedStallEntries, handleCopySelectedStalls, handlePasteStalls, handleFlipSelectedStalls, handleDeleteSelectedStalls, handleSaveMapStalls]);

  const toCanvasPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const handleCanvasMouseDown = (e) => {
    if (!editorMode || !rendererRef.current) return;
    lastMouseClientRef.current = { x: e.clientX, y: e.clientY };
    const world = rendererRef.current.screenToWorld(e.clientX, e.clientY);
    const hit = rendererRef.current.findStallAtWorld(world.x, world.y);

    if (hit) {
      let nextIds;
      if (e.shiftKey) {
        nextIds = selectedStallIds.includes(hit.stall.id)
          ? selectedStallIds.filter((id) => id !== hit.stall.id)
          : [...selectedStallIds, hit.stall.id];
      } else if (selectedStallIds.includes(hit.stall.id)) {
        nextIds = selectedStallIds; // Keep current batch selection so dragging moves the whole group!
      } else {
        nextIds = [hit.stall.id];
      }
      setSelectedStallIds(nextIds);

      // Prepare batch drag snapshot
      const idSet = new Set(nextIds);
      const items = [];
      for (const lot of (mapData?.lots || [])) {
        for (const s of (lot.stalls || [])) {
          if (idSet.has(s.id)) {
            items.push({ stall: s, startX: s.x, startY: s.y });
          }
        }
      }
      draggingStallsRef.current = { startWorldX: world.x, startWorldY: world.y, items };
      marqueeRef.current = null;
      rendererRef.current.selectionBox = null;
    } else {
      // Begin marquee box-selection on empty canvas
      const pt = toCanvasPoint(e);
      marqueeRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, additive: e.shiftKey };
      rendererRef.current.selectionBox = { ...marqueeRef.current };
      draggingStallsRef.current = null;
      if (!e.shiftKey) setSelectedStallIds([]);
    }
  };

  const handleCanvasMouseMove = (e) => {
    if (!editorMode || !rendererRef.current) return;
    lastMouseClientRef.current = { x: e.clientX, y: e.clientY };

    if (draggingStallsRef.current) {
      const world = rendererRef.current.screenToWorld(e.clientX, e.clientY);
      const dx = world.x - draggingStallsRef.current.startWorldX;
      const dy = world.y - draggingStallsRef.current.startWorldY;
      for (const item of draggingStallsRef.current.items) {
        item.stall.x = Math.round((item.startX + dx) * 10) / 10;
        item.stall.y = Math.round((item.startY + dy) * 10) / 10;
        rendererRef.current.invalidateStallRule(item.stall.id);
      }
      setEditorDirtyCount((c) => (c === 0 ? draggingStallsRef.current.items.length : c));
    } else if (marqueeRef.current) {
      const pt = toCanvasPoint(e);
      marqueeRef.current.x2 = pt.x;
      marqueeRef.current.y2 = pt.y;
      rendererRef.current.selectionBox = { ...marqueeRef.current };
    }
  };

  const handleCanvasMouseUp = () => {
    if (draggingStallsRef.current) {
      setEditorVersion((v) => v + 1);
      draggingStallsRef.current = null;
    }
    if (marqueeRef.current && rendererRef.current) {
      const { x1, y1, x2, y2, additive } = marqueeRef.current;
      if (Math.hypot(x2 - x1, y2 - y1) > 6) {
        const found = rendererRef.current.findStallsInScreenBox(x1, y1, x2, y2);
        setSelectedStallIds((prev) => (additive ? Array.from(new Set([...prev, ...found])) : found));
      }
      marqueeRef.current = null;
      rendererRef.current.selectionBox = null;
    }
  };

  const selectedEntries = getSelectedStallEntries();
  const primaryEntry = selectedEntries[selectedEntries.length - 1] || { stall: null, lot: null };
  const selectedStallObj = primaryEntry.stall;
  const selectedLotObj = primaryEntry.lot;
  const selectedStallRule = selectedStallObj ? rendererRef.current?.getStallParkingRule(selectedStallObj) : null;
  void editorVersion;

  const touchHandlers = {
    setThrottle: (val) => { touchInputs.current.throttle = val; vehicleRef.current.inputs.throttle = val; },
    setBrake: (val) => { touchInputs.current.brake = val; vehicleRef.current.inputs.brake = val; },
    setSteer: (val) => { touchInputs.current.steer = val; vehicleRef.current.inputs.steer = val; }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans">
      <canvas
        ref={canvasRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        className={`absolute inset-0 block w-full h-full ${editorMode ? 'cursor-pointer' : 'cursor-crosshair'}`}
      />

      {gameState === 'playing' && isFreeDrive && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-slate-950/90 backdrop-blur-md border border-cyan-400/50 rounded-full px-4 py-1.5 shadow-xl text-xs">
          <span className="font-bold uppercase tracking-widest text-cyan-300">Free Drive</span>
          <span className="text-slate-500">·</span>
          <button
            type="button"
            onClick={() => setEditorMode((prev) => !prev)}
            className={`px-2.5 py-0.5 rounded-full font-bold cursor-pointer border ${
              editorMode
                ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                : 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40 hover:bg-cyan-500/30'
            }`}
          >
            {editorMode ? 'Editor ON (F2)' : 'Edit Stalls (F2)'}
          </button>
          <button
            type="button"
            onClick={() => {
              sounds.stopEngine();
              setEditorMode(false);
              setIsFreeDrive(false);
              setGameState('menu');
            }}
            className="px-2.5 py-0.5 rounded-full font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 cursor-pointer"
          >
            Menu
          </button>
        </div>
      )}

      {gameState === 'playing' && editorMode && (
        <StallEditorHUD
          selectedStall={selectedStallObj}
          selectedCount={selectedEntries.length}
          selectedLot={selectedLotObj}
          resolvedRule={selectedStallRule}
          dirtyCount={editorDirtyCount}
          isSaving={isSavingStalls}
          onUpdateStall={handleUpdateSelectedStalls}
          onFlipStall={handleFlipSelectedStalls}
          onFlipLot={handleFlipSelectedLot}
          onCopyStall={handleCopySelectedStalls}
          onPasteStall={handlePasteStalls}
          hasCopiedStall={copiedStalls.length > 0}
          copiedCount={copiedStalls.length}
          onClearSelection={() => setSelectedStallIds([])}
          onAddStallAtCar={handleAddStallAtCar}
          onDeleteStall={handleDeleteSelectedStalls}
          onSaveAll={handleSaveMapStalls}
          onClose={() => setEditorMode(false)}
        />
      )}

      {gameState === 'playing' && (
        <HUD
          speedMph={speedMph}
          speedLimit={speedLimit}
          gear={gear}
          timeRemaining={timeRemaining}
          strikes={strikes}
          maxStrikes={3}
          destination={activeDestination}
          distanceToDest={distanceToDest}
          destAngleDeg={destAngleDeg}
          permitInfo={permitsConfig?.permits?.[activePermit]}
          parkingProgress={parkingProgress}
          alertToast={alertToast}
          cameraZoom={cameraZoom}
          onCycleZoom={handleCycleZoom}
          cameraMode={cameraMode}
          onToggleCameraMode={handleToggleCameraMode}
          onResetVehicle={handleResetVehicle}
          isCruiseActive={isCruiseActive}
          cruiseSpeedMph={cruiseSpeedMph}
          onToggleCruise={handleToggleCruise}
          isPrecisionMode={isPrecisionMode}
          isFreeDrive={isFreeDrive}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted(sounds.toggleMute())}
          showTouchControls={showTouch}
          onToggleTouch={() => setShowTouch(!showTouch)}
          touchHandlers={touchHandlers}
        />
      )}

      {gameState === 'menu' && (
        <MissionSelect
          mapData={mapData}
          permitsConfig={permitsConfig}
          difficultyConfig={difficultyConfig}
          playerStats={playerStats}
          recentRuns={recentRuns}
          vehicleLoadout={vehicleLoadout}
          onChangeVehicleLoadout={handleChangeVehicleLoadout}
          onStartMission={handleStartMission}
          onStartFreeDrive={handleStartFreeDrive}
        />
      )}

      {gameState === 'debrief' && (
        <DebriefModal
          runData={finishedRunData}
          onPlayAgain={() => handleStartMission({
            permitType: activePermit,
            destination: activeDestination,
            difficulty: activeDifficulty,
            vehicleLoadout
          })}
          onBackToMenu={() => setGameState('menu')}
        />
      )}
    </div>
  );
}
