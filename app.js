const K_BOLTZMANN = 1.380649e-23;
const ARENA_RADIUS_UM = 8;
const MAX_TRAIL_POINTS = 75;
const MIN_FRAME_DT = 1 / 240;
const MAX_FRAME_DT = 1 / 20;

const elements = {
  temperature: document.getElementById("temperature"),
  beadSize: document.getElementById("beadSize"),
  lowViscosity: document.getElementById("lowViscosity"),
  highViscosity: document.getElementById("highViscosity"),
  beadCount: document.getElementById("beadCount"),
  applyCount: document.getElementById("applyCount"),
  trailMode: document.getElementById("trailMode"),
  toggleRun: document.getElementById("toggleRun"),
  reset: document.getElementById("reset"),
  elapsedTime: document.getElementById("elapsedTime"),
  msdRatio: document.getElementById("msdRatio"),
  temperatureValue: document.getElementById("temperatureValue"),
  beadSizeValue: document.getElementById("beadSizeValue"),
  lowViscosityValue: document.getElementById("lowViscosityValue"),
  highViscosityValue: document.getElementById("highViscosityValue"),
  lowD: document.getElementById("lowD"),
  highD: document.getElementById("highD"),
  lowMSD: document.getElementById("lowMSD"),
  highMSD: document.getElementById("highMSD")
};

class BrownianPanel {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.persistentCanvas = document.createElement("canvas");
    this.persistentCtx = this.persistentCanvas.getContext("2d");
    this.beads = [];
    this.diffusionUm2PerSecond = 0;
    this.msdUm2 = 0;
    this.persistentTrails = false;
    this._canvasWasResized = false;
    this._lastCssWidth = 0;
    this._lastCssHeight = 0;
    this._lastDpr = 0;
  }

  setBeads(seedPoints, beadRadiusUm) {
    const limit = Math.max(1, ARENA_RADIUS_UM - beadRadiusUm);
    this.beads = seedPoints.map((seed) => {
      const x = seed.x * limit;
      const y = seed.y * limit;
      return {
        x,
        y,
        x0: x,
        y0: y,
        trail: [{ x, y }],
        history: [{ x, y }],
        prevX: x,
        prevY: y,
        segmentPending: false
      };
    });
    this.msdUm2 = 0;
    this.clearPersistentLayer();
  }

  resetToSeeds(seedPoints, beadRadiusUm) {
    this.setBeads(seedPoints, beadRadiusUm);
  }

  setTrailPersistence(enabled) {
    if (this.persistentTrails === enabled) {
      return;
    }

    this.persistentTrails = enabled;
    this.clearPersistentLayer();
    for (const bead of this.beads) {
      bead.trail = [{ x: bead.x, y: bead.y }];
      bead.history = [{ x: bead.x, y: bead.y }];
      bead.segmentPending = false;
    }
  }

  computeDiffusion(temperatureK, beadDiameterUm, viscosityMilliPascalSec) {
    const radiusMeters = Math.max(1e-12, (beadDiameterUm * 0.5) * 1e-6);
    const viscosityPas = Math.max(1e-9, viscosityMilliPascalSec * 1e-3);
    const diffusionM2PerSecond =
      (K_BOLTZMANN * temperatureK) / (6 * Math.PI * viscosityPas * radiusMeters);
    this.diffusionUm2PerSecond = diffusionM2PerSecond * 1e12;
  }

  advance(dt, beadRadiusUm) {
    if (!this.beads.length) {
      this.msdUm2 = 0;
      return;
    }

    const sigma = Math.sqrt(2 * this.diffusionUm2PerSecond * dt);
    const boundary = Math.max(0.4, ARENA_RADIUS_UM - beadRadiusUm);
    let sum = 0;

    for (const bead of this.beads) {
      const prevX = bead.x;
      const prevY = bead.y;

      bead.x += randomNormal() * sigma;
      bead.y += randomNormal() * sigma;

      const distance = Math.hypot(bead.x, bead.y);
      if (distance > boundary) {
        const nx = bead.x / distance;
        const ny = bead.y / distance;
        const overshoot = distance - boundary;
        bead.x -= 2 * overshoot * nx;
        bead.y -= 2 * overshoot * ny;

        const reclampDistance = Math.hypot(bead.x, bead.y);
        if (reclampDistance > boundary) {
          bead.x = nx * boundary;
          bead.y = ny * boundary;
        }
      }

      if (this.persistentTrails) {
        bead.prevX = prevX;
        bead.prevY = prevY;
        bead.history.push({ x: bead.x, y: bead.y });
        bead.segmentPending = true;
        bead.trail = [{ x: bead.x, y: bead.y }];
      } else {
        bead.trail.push({ x: bead.x, y: bead.y });
        if (bead.trail.length > MAX_TRAIL_POINTS) {
          bead.trail.shift();
        }
        bead.segmentPending = false;
      }

      const dx = bead.x - bead.x0;
      const dy = bead.y - bead.y0;
      sum += dx * dx + dy * dy;
    }

    this.msdUm2 = sum / this.beads.length;
  }

  draw(beadRadiusUm) {
    this._resizeBackingCanvas();

    const ctx = this.ctx;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const arenaRadiusPx = Math.min(width, height) * 0.41;
    const scale = arenaRadiusPx / ARENA_RADIUS_UM;
    const beadRadiusPx = Math.max(2, beadRadiusUm * scale);

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "rgba(3, 7, 10, 0.96)";
    ctx.fillRect(0, 0, width, height);

    ctx.beginPath();
    ctx.arc(cx, cy, arenaRadiusPx, 0, Math.PI * 2);
    ctx.fillStyle = "#a4d672";
    ctx.fill();
    ctx.strokeStyle = "rgba(226, 252, 194, 0.72)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, arenaRadiusPx, 0, Math.PI * 2);
    ctx.clip();

    if (this.persistentTrails) {
      if (this._canvasWasResized) {
        this._rebuildPersistentLayer(cx, cy, scale, arenaRadiusPx);
        this._canvasWasResized = false;
      }
      this._drawPendingPersistentSegments(cx, cy, scale, arenaRadiusPx);
      ctx.drawImage(this.persistentCanvas, 0, 0, width, height);
    } else {
      ctx.lineWidth = 1.25;
      for (const bead of this.beads) {
        if (bead.trail.length < 2) {
          continue;
        }
        ctx.beginPath();
        for (let i = 0; i < bead.trail.length; i += 1) {
          const trailPoint = bead.trail[i];
          const px = cx + trailPoint.x * scale;
          const py = cy + trailPoint.y * scale;
          if (i === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.strokeStyle = "rgba(58, 92, 46, 0.34)";
        ctx.stroke();
      }
    }

    for (const bead of this.beads) {
      const px = cx + bead.x * scale;
      const py = cy + bead.y * scale;

      ctx.beginPath();
      ctx.arc(px, py, beadRadiusPx, 0, Math.PI * 2);
      ctx.fillStyle = "#ff7148";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px - beadRadiusPx * 0.3, py - beadRadiusPx * 0.25, beadRadiusPx * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 227, 212, 0.78)";
      ctx.fill();
    }

    ctx.restore();
  }

  _rebuildPersistentLayer(cx, cy, scale, arenaRadiusPx) {
    const pctx = this.persistentCtx;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    pctx.clearRect(0, 0, width, height);

    pctx.save();
    pctx.beginPath();
    pctx.arc(cx, cy, arenaRadiusPx, 0, Math.PI * 2);
    pctx.clip();
    pctx.strokeStyle = "rgba(48, 66, 35, 0.98)";
    pctx.lineWidth = 1.25;

    for (const bead of this.beads) {
      if (bead.history.length < 2) {
        continue;
      }
      pctx.beginPath();
      pctx.moveTo(cx + bead.history[0].x * scale, cy + bead.history[0].y * scale);
      for (let i = 1; i < bead.history.length; i += 1) {
        pctx.lineTo(cx + bead.history[i].x * scale, cy + bead.history[i].y * scale);
      }
      pctx.stroke();
    }

    pctx.restore();
  }

  _drawPendingPersistentSegments(cx, cy, scale, arenaRadiusPx) {
    const pctx = this.persistentCtx;

    pctx.save();
    pctx.beginPath();
    pctx.arc(cx, cy, arenaRadiusPx, 0, Math.PI * 2);
    pctx.clip();
    pctx.strokeStyle = "rgba(48, 66, 35, 0.98)";
    pctx.lineWidth = 1.25;

    for (const bead of this.beads) {
      if (!bead.segmentPending) {
        continue;
      }

      pctx.beginPath();
      pctx.moveTo(cx + bead.prevX * scale, cy + bead.prevY * scale);
      pctx.lineTo(cx + bead.x * scale, cy + bead.y * scale);
      pctx.stroke();
      bead.segmentPending = false;
    }

    pctx.restore();
  }

  clearPersistentLayer() {
    this._resizeBackingCanvas();
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    this.persistentCtx.clearRect(0, 0, width, height);
    this._canvasWasResized = false;
  }

  _resizeBackingCanvas() {
    const cssWidth = Math.floor(this.canvas.clientWidth);
    const cssHeight = Math.floor(this.canvas.clientHeight);
    const dpr = window.devicePixelRatio || 1;

    if (
      cssWidth === this._lastCssWidth &&
      cssHeight === this._lastCssHeight &&
      dpr === this._lastDpr
    ) {
      return;
    }

    this._lastCssWidth = cssWidth;
    this._lastCssHeight = cssHeight;
    this._lastDpr = dpr;

    this.canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
    this.canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.persistentCanvas.width = Math.max(1, Math.floor(cssWidth * dpr));
    this.persistentCanvas.height = Math.max(1, Math.floor(cssHeight * dpr));
    this.persistentCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._canvasWasResized = true;
  }
}

const lowPanel = new BrownianPanel(document.getElementById("lowCanvas"));
const highPanel = new BrownianPanel(document.getElementById("highCanvas"));

const state = {
  running: true,
  persistentTrails: false,
  elapsedSeconds: 0,
  seeds: [],
  lastFrameTime: performance.now()
};

function readSettings() {
  const beadDiameterNm = Number(elements.beadSize.value);
  return {
    temperatureK: Number(elements.temperature.value),
    beadDiameterNm,
    beadDiameterUm: beadDiameterNm / 1000,
    lowViscosity: Number(elements.lowViscosity.value),
    highViscosity: Number(elements.highViscosity.value),
    beadCount: clampInt(Number(elements.beadCount.value), 1, 500)
  };
}

function refreshControlLabels() {
  const s = readSettings();
  elements.temperatureValue.textContent = `${s.temperatureK}`;
  elements.beadSizeValue.textContent = `${Math.round(s.beadDiameterNm)}`;
  elements.lowViscosityValue.textContent = `${s.lowViscosity.toFixed(1)}`;
  elements.highViscosityValue.textContent = `${s.highViscosity.toFixed(1)}`;
  elements.beadCount.value = `${s.beadCount}`;
}

function ensureViscosityOrder(changed) {
  let low = Number(elements.lowViscosity.value);
  let high = Number(elements.highViscosity.value);
  const minGap = 0.4;

  if (low + minGap > high) {
    if (changed === "low") {
      high = Math.min(300, low + minGap);
      elements.highViscosity.value = high.toFixed(1);
    } else {
      low = Math.max(0.2, high - minGap);
      elements.lowViscosity.value = low.toFixed(1);
    }
  }
}

function spawnNewSeeds() {
  const { beadCount, beadDiameterUm } = readSettings();
  state.seeds = generateSeedPoints(beadCount);
  lowPanel.setBeads(state.seeds, beadDiameterUm * 0.5);
  highPanel.setBeads(state.seeds, beadDiameterUm * 0.5);
  state.elapsedSeconds = 0;
}

function resetToCurrentSeeds() {
  const { beadDiameterUm } = readSettings();
  lowPanel.resetToSeeds(state.seeds, beadDiameterUm * 0.5);
  highPanel.resetToSeeds(state.seeds, beadDiameterUm * 0.5);
  state.elapsedSeconds = 0;
}

function applyTrailMode() {
  lowPanel.setTrailPersistence(state.persistentTrails);
  highPanel.setTrailPersistence(state.persistentTrails);
  elements.trailMode.value = state.persistentTrails ? "persistent" : "fade";
}

function updateSummaryOutputs() {
  const ratio = highPanel.msdUm2 > 0 ? lowPanel.msdUm2 / highPanel.msdUm2 : NaN;
  elements.elapsedTime.textContent = `${state.elapsedSeconds.toFixed(1)} s`;
  elements.msdRatio.textContent = Number.isFinite(ratio) ? `${ratio.toFixed(2)}x` : "-";
  elements.lowD.textContent = `${lowPanel.diffusionUm2PerSecond.toFixed(3)} um^2/s`;
  elements.highD.textContent = `${highPanel.diffusionUm2PerSecond.toFixed(3)} um^2/s`;
  elements.lowMSD.textContent = `${lowPanel.msdUm2.toFixed(2)} um^2`;
  elements.highMSD.textContent = `${highPanel.msdUm2.toFixed(2)} um^2`;
}

function animationFrame(now) {
  const settings = readSettings();
  const beadRadiusUm = settings.beadDiameterUm * 0.5;
  const dtRaw = (now - state.lastFrameTime) / 1000;
  const dt = clampNumber(dtRaw, MIN_FRAME_DT, MAX_FRAME_DT);
  state.lastFrameTime = now;

  lowPanel.computeDiffusion(settings.temperatureK, settings.beadDiameterUm, settings.lowViscosity);
  highPanel.computeDiffusion(settings.temperatureK, settings.beadDiameterUm, settings.highViscosity);

  if (state.running) {
    state.elapsedSeconds += dt;
    lowPanel.advance(dt, beadRadiusUm);
    highPanel.advance(dt, beadRadiusUm);
  }

  lowPanel.draw(beadRadiusUm);
  highPanel.draw(beadRadiusUm);
  updateSummaryOutputs();
  requestAnimationFrame(animationFrame);
}

function wireControls() {
  elements.temperature.addEventListener("input", refreshControlLabels);
  elements.beadSize.addEventListener("input", () => {
    refreshControlLabels();
    resetToCurrentSeeds();
  });

  elements.lowViscosity.addEventListener("input", () => {
    ensureViscosityOrder("low");
    refreshControlLabels();
  });

  elements.highViscosity.addEventListener("input", () => {
    ensureViscosityOrder("high");
    refreshControlLabels();
  });

  elements.applyCount.addEventListener("click", () => {
    refreshControlLabels();
    spawnNewSeeds();
  });

  elements.beadCount.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      refreshControlLabels();
      spawnNewSeeds();
    }
  });

  elements.beadCount.addEventListener("change", () => {
    refreshControlLabels();
    spawnNewSeeds();
  });

  elements.toggleRun.addEventListener("click", () => {
    state.running = !state.running;
    elements.toggleRun.textContent = state.running ? "Pause" : "Resume";
  });

  elements.trailMode.addEventListener("change", () => {
    state.persistentTrails = elements.trailMode.value === "persistent";
    applyTrailMode();
  });

  elements.reset.addEventListener("click", resetToCurrentSeeds);

  window.addEventListener("resize", () => {
    lowPanel.draw(readSettings().beadDiameterUm * 0.5);
    highPanel.draw(readSettings().beadDiameterUm * 0.5);
  });
}

function generateSeedPoints(count) {
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const radial = Math.sqrt(Math.random()) * 0.97;
    points.push({
      x: Math.cos(theta) * radial,
      y: Math.sin(theta) * radial
    });
  }
  return points;
}

function randomNormal() {
  let u = 0;
  let v = 0;
  while (u === 0) {
    u = Math.random();
  }
  while (v === 0) {
    v = Math.random();
  }
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clampInt(value, min, max) {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

refreshControlLabels();
wireControls();
applyTrailMode();
spawnNewSeeds();
requestAnimationFrame(animationFrame);
