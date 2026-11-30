// SELU ParkSim — Sprite Loader, Two-Pass OffscreenCanvas Clearcoat Tinter & Procedural Fallback

import { DECAL_PRESETS, UNDERGLOW_PRESETS, resolvePaintHex } from './vehicles';

const imageCache = new Map();
const tintedCache = new Map();

function createBufferCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function loadSprite(url) {
  if (!url) return null;
  if (imageCache.has(url)) {
    const entry = imageCache.get(url);
    return entry.status === 'loaded' ? entry.img : null;
  }
  const img = new Image();
  const entry = { status: 'loading', img };
  imageCache.set(url, entry);
  img.onload = () => { entry.status = 'loaded'; };
  img.onerror = () => { entry.status = 'failed'; };
  img.src = url;
  return null;
}

/**
 * Lazily bakes a masked, glossy tinted vehicle sprite into an OffscreenCanvas.
 * Normalizes painted-panel luminance to neutral white before multiplying by hexColor,
 * so even pre-colored vehicles (red Silverado, green Mud Truck, teal Mystery Van)
 * recolor vividly into ANY paint finish while keeping windshields, tires, and lights untouched.
 */
export function getTintedVehicleSprite(cacheKey, baseImg, paintMask, specImg, hexColor, specOpacity = 0.55) {
  if (!baseImg) return null;
  if (!hexColor || !paintMask) return baseImg;
  if (tintedCache.has(cacheKey)) return tintedCache.get(cacheKey);

  const w = baseImg.naturalWidth || baseImg.width;
  const h = baseImg.naturalHeight || baseImg.height;
  if (!w || !h) return baseImg;

  // Parse target hexColor
  const clean = hexColor.replace('#', '');
  const tr = parseInt(clean.slice(0, 2), 16) / 255;
  const tg = parseInt(clean.slice(2, 4), 16) / 255;
  const tb = parseInt(clean.slice(4, 6), 16) / 255;

  // Read base & mask pixel data once per (vehicle, color) cache miss
  const tmpBase = createBufferCanvas(w, h);
  const tbCtx = tmpBase.getContext('2d', { willReadFrequently: true });
  tbCtx.drawImage(baseImg, 0, 0);
  const baseData = tbCtx.getImageData(0, 0, w, h);

  const tmpMask = createBufferCanvas(w, h);
  const tmCtx = tmpMask.getContext('2d', { willReadFrequently: true });
  tmCtx.drawImage(paintMask, 0, 0, w, h);
  const maskData = tmCtx.getImageData(0, 0, w, h);

  const bpx = baseData.data;
  const mpx = maskData.data;

  // Compute average luminance inside the painted mask so dark/colored source vehicles
  // normalize cleanly to bright pearl shading (~0.84) before applying the new paint hue.
  let lumSum = 0;
  let lumCount = 0;
  for (let i = 0; i < bpx.length; i += 4) {
    const ma = mpx[i + 3];
    if (ma > 64 && bpx[i + 3] > 64) {
      lumSum += (0.299 * bpx[i] + 0.587 * bpx[i + 1] + 0.114 * bpx[i + 2]) / 255;
      lumCount++;
    }
  }
  const avgLum = lumCount > 0 ? Math.max(0.25, lumSum / lumCount) : 0.82;
  const lumBoost = Math.min(2.1, 0.86 / avgLum);

  for (let i = 0; i < bpx.length; i += 4) {
    const m = mpx[i + 3] / 255;
    if (m <= 0.01 || bpx[i + 3] === 0) continue;
    const origR = bpx[i] / 255;
    const origG = bpx[i + 1] / 255;
    const origB = bpx[i + 2] / 255;
    // Neutralize source hue to shading luminance, boosted so target hex stays true & vivid
    const shade = Math.min(1.08, ((0.299 * origR + 0.587 * origG + 0.114 * origB) * lumBoost));
    const newR = Math.min(1, shade * tr);
    const newG = Math.min(1, shade * tg);
    const newB = Math.min(1, shade * tb);
    bpx[i] = Math.round((origR * (1 - m) + newR * m) * 255);
    bpx[i + 1] = Math.round((origG * (1 - m) + newG * m) * 255);
    bpx[i + 2] = Math.round((origB * (1 - m) + newB * m) * 255);
  }

  const out = createBufferCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.putImageData(baseData, 0, 0);

  if (specImg) {
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = specOpacity;
    ctx.drawImage(specImg, 0, 0, w, h);
    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = 'source-over';
  }

  tintedCache.set(cacheKey, out);
  return out;
}

/**
 * Returns the ready-to-draw top-down sprite for a vehicle+loadout, or null if not generated yet.
 */
export function getVehicleTopDownSprite(vehicle, loadout) {
  if (!vehicle?.sprites?.topDown) return null;
  const baseImg = loadSprite(vehicle.sprites.topDown);
  if (!baseImg) return null;

  const isSignature = !loadout || loadout.paintId === 'signature';
  if (isSignature) return baseImg;

  const maskImg = loadSprite(vehicle.sprites.mask);
  if (!maskImg) return baseImg;
  const specImg = loadSprite(vehicle.sprites.spec);
  const hex = resolvePaintHex(loadout, vehicle);
  const key = `${vehicle.id}_${hex}`;
  return getTintedVehicleSprite(key, baseImg, maskImg, specImg, hex);
}

export function getTreeCanopySprite(variantIdx) {
  const idx = ((variantIdx % 6) + 6) % 6 + 1;
  return loadSprite(`/assets/trees/live_oak_${idx}.png`);
}

export function drawVehicleUnderglow(ctx, length, width, loadout) {
  if (!loadout || !loadout.underglowId || loadout.underglowId === 'none') return;
  const glow = UNDERGLOW_PRESETS.find((u) => u.id === loadout.underglowId);
  if (!glow?.color) return;

  ctx.save();
  ctx.shadowColor = glow.color;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = glow.color;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-length / 2 - 1, -width / 2 - 1, length + 2, width + 2, 5);
  ctx.stroke();
  ctx.restore();
}

export function drawVehicleDecals(ctx, length, width, loadout) {
  if (!loadout || !loadout.decalId || loadout.decalId === 'none') return;
  const decal = DECAL_PRESETS.find((d) => d.id === loadout.decalId);
  if (!decal) return;

  ctx.save();
  ctx.fillStyle = decal.color || '#FFC72C';
  if (decal.id === 'dual_gold' || decal.id === 'dual_white' || decal.id === 'dual_black') {
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-length * 0.44, -2.2, length * 0.88, 1.3);
    ctx.fillRect(-length * 0.44, 0.9, length * 0.88, 1.3);
  } else if (decal.id === 'center_stripe') {
    ctx.globalAlpha = 0.88;
    ctx.fillRect(-length * 0.44, -1.6, length * 0.88, 3.2);
  } else if (decal.id === 'selu_badge') {
    ctx.translate(0, 0);
    ctx.beginPath();
    ctx.moveTo(4.2, 0);
    ctx.lineTo(0, -3.4);
    ctx.lineTo(-4.2, 0);
    ctx.lineTo(0, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#00573D';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawLightbar(ctx, x, width, nowMs) {
  const phase = Math.floor(nowMs / 130) % 2 === 0;
  ctx.save();
  // Bar housing
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x - 1.6, -width * 0.36, 3.2, width * 0.72);

  // Red & Blue lamps
  const leftColor = phase ? '#ef4444' : '#3b82f6';
  const rightColor = phase ? '#3b82f6' : '#ef4444';

  ctx.shadowBlur = 10;
  ctx.shadowColor = leftColor;
  ctx.fillStyle = leftColor;
  ctx.fillRect(x - 1.2, -width * 0.34, 2.4, width * 0.31);

  ctx.shadowColor = rightColor;
  ctx.fillStyle = rightColor;
  ctx.fillRect(x - 1.2, width * 0.03, 2.4, width * 0.31);
  ctx.restore();
}

/**
 * Rich, vehicle-specific procedural top-down Canvas fallback so all 13 vehicles
 * look distinct & detailed immediately (before or alongside generated PNG sprites).
 */
export function drawProceduralVehicle(ctx, vehicle, loadout, state = {}) {
  const L = state.length || vehicle.specs.length;
  const W = state.width || vehicle.specs.width;
  const body = vehicle.bodyType || 'sedan';
  const isSignature = !loadout || loadout.paintId === 'signature';
  const paint = resolvePaintHex(loadout, vehicle);
  const accent = vehicle.accentColor || '#FFC72C';
  const steer = state.steerAngle || 0;
  const nowMs = state.nowMs || performance.now();

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.beginPath();
  ctx.roundRect(-L / 2 + 2.4, -W / 2 + 2.4, L, W, body === 'bus' ? 3 : 4);
  ctx.fill();

  // Wheels (oversized for mud truck)
  const wheelL = body === 'mud_truck' ? 8.2 : (body === 'bus' ? 7.0 : 5.8);
  const wheelW = body === 'mud_truck' ? 3.2 : 2.1;
  const wheelOut = body === 'mud_truck' ? 1.8 : 0.9;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-L * 0.34, -W / 2 - wheelOut, wheelL, wheelW);
  ctx.fillRect(-L * 0.34, W / 2 - wheelW + wheelOut, wheelL, wheelW);

  ctx.save();
  ctx.translate(L * 0.31, -W / 2 - wheelOut + wheelW / 2);
  ctx.rotate(steer);
  ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
  ctx.restore();

  ctx.save();
  ctx.translate(L * 0.31, W / 2 + wheelOut - wheelW / 2);
  ctx.rotate(steer);
  ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
  ctx.restore();

  // Main chassis silhouette
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.roundRect(-L / 2, -W / 2, L, W, body === 'bus' ? 2.5 : (body === 'golf_cart' ? 3 : 4));
  ctx.fill();

  // Body-type specific details
  if (body === 'pickup' || body === 'mud_truck') {
    // Black truck bed in rear
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(-L / 2 + 2, -W * 0.4, L * 0.43, W * 0.8, 1.5);
    ctx.fill();
    // Bed ribs
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 0.6;
    for (let y = -W * 0.3; y <= W * 0.3; y += 2.2) {
      ctx.beginPath();
      ctx.moveTo(-L / 2 + 2.5, y);
      ctx.lineTo(-L * 0.08, y);
      ctx.stroke();
    }
    // Single cab roof + windshield
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-L * 0.04, -W * 0.39, L * 0.30, W * 0.78, 1.8);
    ctx.fill();
    // Cab roof panel
    ctx.fillStyle = paint;
    ctx.fillRect(-L * 0.02, -W * 0.34, L * 0.17, W * 0.68);
    // Sun-faded clearcoat roof patch on Signature Cat-Eye Silverado!
    if (body === 'pickup' && isSignature && vehicle.signatureDetails?.fadedRoof) {
      const fadeGrad = ctx.createRadialGradient(L * 0.05, 0, 0.5, L * 0.05, 0, W * 0.34);
      fadeGrad.addColorStop(0, 'rgba(226, 200, 195, 0.72)');
      fadeGrad.addColorStop(0.6, 'rgba(205, 160, 155, 0.45)');
      fadeGrad.addColorStop(1, 'rgba(185, 28, 28, 0)');
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(-L * 0.02, -W * 0.33, L * 0.16, W * 0.66);
      // Hanging white/tan tie-down strap on passenger bed rail
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-L * 0.28, -W * 0.36);
      ctx.lineTo(-L * 0.31, -W * 0.53);
      ctx.stroke();
    }
    // Blacked-out Cat-Eye grille nose
    ctx.fillStyle = '#090d16';
    ctx.fillRect(L / 2 - 1.5, -W * 0.32, 1.6, W * 0.64);
    // Mud truck roof light rack
    if (body === 'mud_truck') {
      ctx.fillStyle = '#fbbf24';
      for (let ly = -W * 0.28; ly <= W * 0.28; ly += W * 0.18) {
        ctx.beginPath();
        ctx.arc(L * 0.15, ly, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (body === 'bus') {
    // Lion Trax green/gold side stripe + roof AC units
    ctx.fillStyle = '#00573D';
    ctx.fillRect(-L / 2 + 1, -W / 2, L - 2, 2.2);
    ctx.fillRect(-L / 2 + 1, W / 2 - 2.2, L - 2, 2.2);
    ctx.fillStyle = '#FFC72C';
    ctx.fillRect(-L / 2 + 1, -W / 2 + 2.2, L - 2, 1.0);
    ctx.fillRect(-L / 2 + 1, W / 2 - 3.2, L - 2, 1.0);
    // Front panoramic windshield
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(L / 2 - 4.5, -W * 0.42, 3.6, W * 0.84);
    // Twin roof HVAC pods
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.roundRect(-L * 0.26, -W * 0.28, 9, W * 0.56, 2);
    ctx.roundRect(L * 0.04, -W * 0.28, 9, W * 0.56, 2);
    ctx.fill();
  } else if (body === 'golf_cart') {
    // White/cream canopy top with SELU gold trim
    ctx.fillStyle = isSignature ? '#f8fafc' : paint;
    ctx.beginPath();
    ctx.roundRect(-L * 0.36, -W * 0.44, L * 0.72, W * 0.88, 2);
    ctx.fill();
    ctx.strokeStyle = '#FFC72C';
    ctx.lineWidth = 1.0;
    ctx.stroke();
    // Clear windshield bar
    ctx.fillStyle = 'rgba(125, 211, 252, 0.7)';
    ctx.fillRect(L * 0.32, -W * 0.38, 1.8, W * 0.76);
  } else if (body === 'delorean') {
    // Brushed metallic hood crease + rear black louvers + glowing cyan flux vents
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(L * 0.08, -W * 0.28, L * 0.38, W * 0.56);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-L * 0.16, -W * 0.37, L * 0.40, W * 0.74, 1.5);
    ctx.fill();
    // Rear louvers
    ctx.fillStyle = '#1e293b';
    for (let x = -L * 0.42; x < -L * 0.18; x += 2.2) {
      ctx.fillRect(x, -W * 0.34, 1.3, W * 0.68);
    }
    // Glowing cyan flux vents
    ctx.save();
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 7;
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-L / 2 + 0.8, -W * 0.34, 2.2, 2.6);
    ctx.fillRect(-L / 2 + 0.8, W * 0.34 - 2.6, 2.2, 2.6);
    ctx.restore();
  } else if (body === 'police') {
    // White center doors/roof over black interceptor body
    if (isSignature) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-L * 0.18, -W / 2 + 0.5, L * 0.38, W - 1);
    }
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-L * 0.24, -W * 0.38, L * 0.50, W * 0.76, 2);
    ctx.fill();
    ctx.fillStyle = isSignature ? '#f8fafc' : paint;
    ctx.fillRect(-L * 0.10, -W * 0.32, L * 0.24, W * 0.64);
    drawLightbar(ctx, L * 0.02, W, nowMs);
  } else if (body === 'box_truck') {
    // Cab up front, tall cargo box behind it with orange "Lion Movers" stripes
    const cabLen = L * 0.24;
    const boxLen = L - cabLen - 2;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-L / 2, -W / 2, boxLen, W);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-L / 2, -W / 2, boxLen, W);
    // Roof ribs on the box
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
    for (let rx = -L / 2 + 5; rx < -L / 2 + boxLen - 2; rx += 5) {
      ctx.beginPath();
      ctx.moveTo(rx, -W / 2 + 1);
      ctx.lineTo(rx, W / 2 - 1);
      ctx.stroke();
    }
    ctx.fillStyle = accent;
    ctx.fillRect(-L / 2, -W / 2, boxLen, 2.2);
    ctx.fillRect(-L / 2, W / 2 - 2.2, boxLen, 2.2);
    // Cab roof + windshield
    ctx.fillStyle = isSignature ? '#f8fafc' : paint;
    ctx.fillRect(L / 2 - cabLen, -W * 0.44, cabLen, W * 0.88);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(L / 2 - cabLen * 0.42, -W * 0.38, cabLen * 0.3, W * 0.76);
  } else if (body === 'van') {
    // Groovy side stripe + roof luggage rack
    ctx.fillStyle = accent;
    ctx.fillRect(-L / 2 + 1, -W / 2, L - 2, 1.8);
    ctx.fillRect(-L / 2 + 1, W / 2 - 1.8, L - 2, 1.8);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(L * 0.24, -W * 0.4, L * 0.18, W * 0.8);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-L * 0.34, -W * 0.32, L * 0.44, W * 0.64);
  } else {
    // Sedan / Corolla Hybrid / Hatchback / Coupe / SUV / Beater
    if (body === 'beater' && isSignature) {
      // Mismatched primer front fender for authentic campus beater vibe
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(L * 0.18, -W / 2, L * 0.30, W * 0.38);
    }
    const cabinBack = body === 'hatchback' || body === 'suv' ? -L * 0.36 : -L * 0.26;
    const cabinLen = body === 'hatchback' || body === 'suv' ? L * 0.62 : L * 0.52;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(cabinBack, -W * 0.38, cabinLen, W * 0.76, 2);
    ctx.fill();
    // Roof panel
    ctx.fillStyle = paint;
    ctx.fillRect(cabinBack + cabinLen * 0.22, -W * 0.32, cabinLen * 0.52, W * 0.64);
    // Windshield glint
    ctx.fillStyle = 'rgba(186, 230, 253, 0.42)';
    ctx.fillRect(cabinBack + cabinLen * 0.76, -W * 0.32, 2.2, W * 0.64);
    // Hybrid blue accent line on 2021 Corolla Hybrid
    if (body === 'hybrid_sedan') {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(L / 2 - 1.6, -2.0, 1.4, 4.0);
    }
    // SELU Lion Cruiser default gold stripes when on signature finish & no decal override
    if (vehicle.id === 'lion_cruiser' && isSignature && (!loadout || loadout.decalId === 'none')) {
      ctx.fillStyle = '#FFC72C';
      ctx.fillRect(-L / 2 + 1.5, -2.0, L - 3, 1.2);
      ctx.fillRect(-L / 2 + 1.5, 0.8, L - 3, 1.2);
    }
  }

  // User-selected stripes / decals
  drawVehicleDecals(ctx, L, W, loadout);

  // Headlights
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(L / 2 - 1.8, -W / 2 + 1.2, 1.8, 2.6);
  ctx.fillRect(L / 2 - 1.8, W / 2 - 3.8, 1.8, 2.6);

  // Brake / reverse lights
  if (state.isBraking) {
    ctx.fillStyle = '#ff1a1a';
    ctx.fillRect(-L / 2 - 0.8, -W / 2 + 1.4, 2.1, 3.2);
    ctx.fillRect(-L / 2 - 0.8, W / 2 - 4.6, 2.1, 3.2);
  } else if (state.gear === 'R') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-L / 2 - 0.8, -W / 2 + 1.4, 2.1, 3.2);
    ctx.fillRect(-L / 2 - 0.8, W / 2 - 4.6, 2.1, 3.2);
  } else {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-L / 2 - 0.4, -W / 2 + 1.4, 1.4, 2.8);
    ctx.fillRect(-L / 2 - 0.4, W / 2 - 4.2, 1.4, 2.8);
  }
}
