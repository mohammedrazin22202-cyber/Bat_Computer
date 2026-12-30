// Cinematic 3D Batcave FUI Engine — Matt Reeves / Dark Knight aesthetic.
// Renders dramatic crimson+amber atmospheric lighting, precision compass degree ticks,
// metallic obsidian-and-gold 3D Bat emblem, 3D Gotham wireframe map with Wayne Tower
// & Arkham beacon, and collision-avoided 3D Stats towers.

import { BAT_HALF, BAT_CONTOUR, getWeekDays } from './utils.js';

function rot(p, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const x1 = p[0] * cy - p[2] * sy;
  const z1 = p[0] * sy + p[2] * cy;
  return [x1, p[1] * cx - z1 * sx, p[1] * sx + z1 * cx];
}

function proj(p, cx, cy, fov, dist) {
  const z = p[2] + dist;
  if (z < 24) return null;
  const s = fov / z;
  return { x: cx + p[0] * s, y: cy + p[1] * s, z: p[2], s };
}

function faceNormal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

const CITY = [];
for (let gx = -4; gx <= 4; gx++) {
  for (let gz = -4; gz <= 4; gz++) {
    const d = Math.hypot(gx, gz);
    const isWayne = gx === 0 && gz === 0;
    const isArkham = gx === -3 && gz === -2;
    const seed = Math.abs(Math.sin(gx * 14.3 + gz * 71.7) * 43758.5) % 1;
    if (!isWayne && !isArkham && d > 4.2 && seed < 0.35) continue;
    CITY.push({
      x: gx * 32, z: gz * 32,
      w: isWayne ? 26 : isArkham ? 24 : 15 + seed * 9,
      h: isWayne ? 148 : isArkham ? 66 : 20 + (1 / (d * 0.42 + 0.65)) * 62 + seed * 32,
      isWayne, isArkham
    });
  }
}

export class Holo3D {
  constructor() {
    this.raf = null;
    this.mode = 'emblem'; // 'emblem' | 'city' | 'data'
    this.yaw = 0.24;
    this.pitch = 0.14;
    this.zoom = 1.0;
    this.targetYaw = 0.24;
    this.targetPitch = 0.14;
    this.targetZoom = 1.0;
    this.dragging = false;
    this.userOrbited = false;
    this.lastX = 0; this.lastY = 0; this.downX = 0; this.downY = 0;
    this.hits = [];
    this.time = 0;
    this.canvas = null;
  }

  unmount() {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    this.canvas = null;
  }

  reset() {
    this.targetYaw = 0.24;
    this.targetPitch = 0.14;
    this.targetZoom = 1.0;
    this.userOrbited = false;
  }

  mount(canvas, getState, onNavigate, isHabitDone) {
    this.unmount();
    if (!canvas) return;
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');

    canvas.onpointerdown = (e) => {
      this.dragging = true; this.userOrbited = true;
      this.lastX = this.downX = e.clientX;
      this.lastY = this.downY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!this.dragging) return;
      this.targetYaw += (e.clientX - this.lastX) * 0.01;
      this.targetPitch = Math.max(-0.95, Math.min(1.0, this.targetPitch + (e.clientY - this.lastY) * 0.008));
      this.lastX = e.clientX; this.lastY = e.clientY;
    };
    canvas.onpointerup = (e) => {
      const moved = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      this.dragging = false;
      if (moved < 5) {
        const rect = canvas.getBoundingClientRect();
        const hit = this.hits.find((a) => Math.hypot((e.clientX - rect.left) - a.x, (e.clientY - rect.top) - a.y) <= a.r);
        if (hit && onNavigate) onNavigate(hit.tab);
      }
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      this.targetZoom = Math.max(0.7, Math.min(1.65, this.targetZoom - e.deltaY * 0.0008));
    };

    const drawCompassRing = (cx, cy, fov, dist, r, color, tickColor, y = 78) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const p = proj(rot([Math.cos(a) * r, y, Math.sin(a) * r], this.yaw, this.pitch), cx, cy, fov, dist);
        if (!p) continue;
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      // Azimuth degree ticks around emitter base
      ctx.strokeStyle = tickColor;
      for (let deg = 0; deg < 360; deg += 15) {
        const a = (deg * Math.PI) / 180;
        const major = deg % 90 === 0;
        const p1 = proj(rot([Math.cos(a) * (r - (major ? 12 : 5)), y, Math.sin(a) * (r - (major ? 12 : 5))], this.yaw, this.pitch), cx, cy, fov, dist);
        const p2 = proj(rot([Math.cos(a) * r, y, Math.sin(a) * r], this.yaw, this.pitch), cx, cy, fov, dist);
        if (p1 && p2) { ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
      }
      ctx.restore();
    };

    const drawBox = (cx, cy, fov, dist, x, z, w, h, topCol, sA, sB, edgeCol, yBase = 78) => {
      const hw = w / 2;
      const pts3 = [
        [x - hw, yBase, z - hw], [x + hw, yBase, z - hw], [x + hw, yBase, z + hw], [x - hw, yBase, z + hw],
        [x - hw, yBase - h, z - hw], [x + hw, yBase - h, z - hw], [x + hw, yBase - h, z + hw], [x - hw, yBase - h, z + hw]
      ].map((p) => rot(p, this.yaw, this.pitch));
      const pr = pts3.map((p) => proj(p, cx, cy, fov, dist));
      if (pr.some((p) => !p)) return null;
      const faces = [
        { idx: [4, 5, 6, 7], col: topCol },
        { idx: [0, 1, 5, 4], col: sA },
        { idx: [1, 2, 6, 5], col: sB },
        { idx: [2, 3, 7, 6], col: sA },
        { idx: [3, 0, 4, 7], col: sB }
      ].map((f) => ({ pts: f.idx.map((i) => pr[i]), col: f.col, edgeCol, depth: f.idx.reduce((s, i) => s + pts3[i][2], 0) / 4 }));
      return { faces, depth: pts3.reduce((s, p) => s + p[2], 0) / 8, top: pr.slice(4).reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4 }), { x: 0, y: 0 }) };
    };

    const tick = () => {
      if (!this.canvas || !document.body.contains(this.canvas)) { this.unmount(); return; }
      if (document.hidden) { this.raf = requestAnimationFrame(tick); return; }

      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const tw = Math.max(120, Math.round(rect.width * dpr));
      const th = Math.max(120, Math.round(rect.height * dpr));
      if (this.canvas.width !== tw || this.canvas.height !== th) { this.canvas.width = tw; this.canvas.height = th; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const width = rect.width, height = rect.height;
      const cx = width / 2, cy = height / 2 + 2;
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const isNight = document.documentElement.getAttribute('data-watch') === 'night';
      const amber = isNight ? '239,68,68' : isLight ? '158,107,5' : '242,184,36';
      const red = isNight ? '255,110,110' : isLight ? '185,28,28' : '224,49,49';
      const steel = isLight ? '90,95,105' : '155,165,180';
      const state = getState();

      if (!this.dragging) {
        if (this.mode === 'emblem' && !this.userOrbited) {
          this.targetYaw = Math.sin(this.time * 0.5) * 0.48;
          this.targetPitch = 0.14 + Math.cos(this.time * 0.35) * 0.06;
        } else {
          this.targetYaw += this.mode === 'city' ? 0.004 : 0.005;
        }
      }
      this.yaw += (this.targetYaw - this.yaw) * 0.09;
      this.pitch += (this.targetPitch - this.pitch) * 0.09;
      this.zoom += (this.targetZoom - this.zoom) * 0.09;

      const fov = Math.min(width * 0.78, height * 1.38) * this.zoom;
      const dist = 370;
      this.hits = [];
      ctx.clearRect(0, 0, width, height);

      // Dramatic spotlight pool behind emblem (skipped in light mode so canvas blends seamlessly)
      if (!isLight) {
        const spot = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy, Math.max(width, height) * 0.52);
        spot.addColorStop(0, 'rgba(224,49,49,0.20)');
        spot.addColorStop(0.42, 'rgba(242,184,36,0.08)');
        spot.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, width, height);
      }

      // Compass emitter rings on floor
      drawCompassRing(cx, cy, fov, dist, 138, `rgba(${amber}, 0.28)`, `rgba(${amber}, 0.45)`, 76);
      drawCompassRing(cx, cy, fov, dist, 96, `rgba(${red}, 0.24)`, `rgba(${red}, 0.35)`, 76);

      if (this.mode === 'emblem') {
        // Horizontal precision reticle hairlines
        ctx.save();
        ctx.strokeStyle = `rgba(${steel}, 0.14)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - 190, cy - 10); ctx.lineTo(cx - 115, cy - 10);
        ctx.moveTo(cx + 115, cy - 10); ctx.lineTo(cx + 190, cy - 10);
        ctx.stroke();
        ctx.restore();

        // Sweeping crimson target arc
        const arcA = this.time * 0.7;
        ctx.save();
        ctx.strokeStyle = `rgba(${red}, 0.65)`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy - 10, Math.min(width, height) * 0.37, arcA, arcA + 0.9);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${amber}, 0.45)`;
        ctx.beginPath();
        ctx.arc(cx, cy - 10, Math.min(width, height) * 0.37, arcA + Math.PI, arcA + Math.PI + 0.55);
        ctx.stroke();
        ctx.restore();

        // Volumetric spotlight cone from below emitter
        const beam = ctx.createLinearGradient(cx, cy + 72, cx, cy - 46);
        beam.addColorStop(0, `rgba(${amber}, 0.18)`);
        beam.addColorStop(1, `rgba(${amber}, 0)`);
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(cx - 68, cy + 72); ctx.lineTo(cx + 68, cy + 72);
        ctx.lineTo(cx + 128, cy - 46); ctx.lineTo(cx - 128, cy - 46);
        ctx.closePath(); ctx.fill();

        // Forged 3D V-Beveled Obsidian-Titanium Bat Crest (Arkham Sovereign)
        const sc = 1.09;
        const depth = 6.5;
        const bob = Math.sin(this.time * 1.4) * 3 - 6;

        // Subtle wing sweep & sculpted spine crown so light physically rolls across each wing
        const zCrown = (x) => Math.max(0, 1 - Math.abs(x) / 118) * 6.5;
        const f3 = BAT_CONTOUR.map(([x, y]) => rot([x * sc, y * sc + bob, depth + zCrown(x) * 0.55 - Math.abs(x) * 0.04], this.yaw, this.pitch));
        const b3 = BAT_CONTOUR.map(([x, y]) => rot([x * sc, y * sc + bob, -(depth + zCrown(x) * 0.3) - Math.abs(x) * 0.04], this.yaw, this.pitch));
        const fP = f3.map((p) => proj(p, cx, cy, fov, dist));
        const bP = b3.map((p) => proj(p, cx, cy, fov, dist));

        // Left/right sculpted armor halves meeting at central steel spine ridge
        const halfR = BAT_HALF;
        const halfL = BAT_HALF.map(([x, y]) => [-x, y]);
        const makeHalfProj = (pts, signZ) => pts.map(([x, y]) => {
          const zVal = signZ * (depth + zCrown(x) * (signZ > 0 ? 0.55 : 0.3)) - Math.abs(x) * 0.04;
          return rot([x * sc, y * sc + bob, zVal], this.yaw, this.pitch);
        });
        const fR3 = makeHalfProj(halfR, 1);
        const fL3 = makeHalfProj(halfL, 1);
        const bR3 = makeHalfProj(halfR, -1);
        const bL3 = makeHalfProj(halfL, -1);

        // Compute directional metallic lighting for a sculpted wing half
        const wingShade = (pts3, sideSign) => {
          const p0 = pts3[0], p1 = pts3[23] || pts3[10], p2 = pts3[pts3.length - 1];
          const n = faceNormal(p0, p1, p2);
          const nz = n[2] * sideSign;
          const dotKey = Math.max(0, n[0] * -0.55 + n[1] * -0.42 + nz * 0.72);
          const dotRim = Math.max(0, n[0] * 0.72 + n[1] * -0.25 + nz * 0.35);
          const base = isLight ? 30 : 12;
          const r = Math.round(base + dotKey * 46 + dotRim * 28);
          const g = Math.round(base + 2 + dotKey * 50 + dotRim * 24);
          const b = Math.round(base + 7 + dotKey * 58 + dotRim * 16);
          return `rgb(${r},${g},${b})`;
        };

        const faces = [];
        for (let i = 0; i < BAT_CONTOUR.length; i++) {
          const j = (i + 1) % BAT_CONTOUR.length;
          const n = faceNormal(f3[i], f3[j], b3[j]);
          const lit = Math.max(0.15, Math.abs(n[0] * -0.45 + n[1] * -0.55 + n[2] * -0.7));
          faces.push({
            depth: (f3[i][2] + f3[j][2] + b3[i][2] + b3[j][2]) / 4,
            pts: [fP[i], fP[j], bP[j], bP[i]],
            fill: isNight
              ? `rgba(${Math.round(115 + lit * 124)}, ${Math.round(24 + lit * 34)}, ${Math.round(24 + lit * 32)}, 0.96)`
              : `rgba(${Math.round(96 + lit * 135)}, ${Math.round(74 + lit * 102)}, ${Math.round(28 + lit * 30)}, 0.96)`,
            stroke: `rgba(${amber}, 0.28)`,
            lw: 0.45
          });
        }

        // Split faces so front/back armor catches real 3D tilt lighting
        faces.push({ depth: bR3.reduce((s, p) => s + p[2], 0) / bR3.length, pts: bR3.map((p) => proj(p, cx, cy, fov, dist)), fill: wingShade(bR3, -1), stroke: `rgba(${red}, 0.32)`, lw: 0.65 });
        faces.push({ depth: bL3.reduce((s, p) => s + p[2], 0) / bL3.length, pts: bL3.map((p) => proj(p, cx, cy, fov, dist)), fill: wingShade(bL3, 1), stroke: `rgba(${red}, 0.32)`, lw: 0.65 });
        faces.push({ depth: fR3.reduce((s, p) => s + p[2], 0) / fR3.length, pts: fR3.map((p) => proj(p, cx, cy, fov, dist)), fill: wingShade(fR3, 1), stroke: 'none', lw: 0 });
        faces.push({ depth: fL3.reduce((s, p) => s + p[2], 0) / fL3.length, pts: fL3.map((p) => proj(p, cx, cy, fov, dist)), fill: wingShade(fL3, -1), stroke: 'none', lw: 0 });
        faces.sort((a, b) => b.depth - a.depth);
        faces.forEach((f) => {
          if (f.pts.some((p) => !p)) return;
          ctx.beginPath();
          f.pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
          ctx.closePath(); ctx.fillStyle = f.fill; ctx.fill();
          if (f.stroke !== 'none' && f.lw > 0) { ctx.strokeStyle = f.stroke; ctx.lineWidth = f.lw; ctx.stroke(); }
        });

        // Subtle machined outer silhouette rim + central spine catchlight (razor thin, never puffy)
        const frontFacing = f3.reduce((s, p) => s + p[2], 0) <= b3.reduce((s, p) => s + p[2], 0);
        const rimPts = frontFacing ? fP : bP;
        if (!rimPts.some((p) => !p)) {
          ctx.save();
          ctx.shadowColor = `rgba(${amber}, 0.34)`;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          rimPts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
          ctx.closePath();
          ctx.strokeStyle = `rgba(${amber}, 0.88)`;
          ctx.lineWidth = 1.15;
          ctx.stroke();
          ctx.restore();

          // Sharp armored center keel ridge from brow to tail spike
          const spTop = proj(rot([0, -14.5 * sc + bob, (frontFacing ? 1 : -1) * (depth + 3.6)], this.yaw, this.pitch), cx, cy, fov, dist);
          const spBot = proj(rot([0, 40.5 * sc + bob, (frontFacing ? 1 : -1) * (depth + 3.6)], this.yaw, this.pitch), cx, cy, fov, dist);
          if (spTop && spBot) {
            const sg = ctx.createLinearGradient(spTop.x, spTop.y, spBot.x, spBot.y);
            sg.addColorStop(0, `rgba(255,255,255,0.42)`);
            sg.addColorStop(0.55, `rgba(${amber},0.32)`);
            sg.addColorStop(1, `rgba(${amber},0.08)`);
            ctx.beginPath(); ctx.moveTo(spTop.x, spTop.y); ctx.lineTo(spBot.x, spBot.y);
            ctx.strokeStyle = sg; ctx.lineWidth = 0.9; ctx.stroke();
          }
        }
      } else if (this.mode === 'city') {
        const stNow = getState ? getState() : {};
        const goalAvg = (stNow.goals || []).length
          ? stNow.goals.reduce((s, g) => s + Math.min(1, Number(g.current || 0) / Math.max(1, Number(g.target || 1))), 0) / stNow.goals.length
          : 0.3;
        const wk = getWeekDays(0);
        const litRatio = (stNow.habits || []).length && isHabitDone
          ? wk.reduce((s, d) => s + stNow.habits.filter((h) => isHabitDone(h, d.key)).length, 0) / Math.max(1, wk.length * stNow.habits.length)
          : 0.5;
        const meshes = CITY.map((b, idx) => {
          const lit = !b.isWayne && !b.isArkham && (idx / CITY.length) < litRatio;
          const dynH = b.isWayne ? b.h * (0.68 + goalAvg * 0.55) : lit ? b.h * (0.85 + goalAvg * 0.3) : b.h * 0.72;
          return {
            b, lit,
            ...drawBox(cx, cy, fov, dist, b.x, b.z, b.w, dynH,
              b.isWayne ? `rgba(${amber}, 0.94)` : b.isArkham ? `rgba(${red}, 0.85)` : lit ? `rgba(${amber}, 0.42)` : `rgba(${steel}, 0.14)`,
              b.isWayne ? `rgba(${amber}, 0.38)` : b.isArkham ? `rgba(${red}, 0.25)` : lit ? `rgba(${amber}, 0.14)` : `rgba(14, 15, 20, ${isLight ? 0.55 : 0.94})`,
              b.isWayne ? `rgba(${amber}, 0.22)` : b.isArkham ? `rgba(${red}, 0.14)` : lit ? `rgba(${amber}, 0.08)` : `rgba(8, 9, 12, ${isLight ? 0.4 : 0.96})`,
              b.isWayne ? `rgba(${amber}, 1)` : b.isArkham ? `rgba(${red}, 0.9)` : lit ? `rgba(${amber}, 0.55)` : `rgba(${steel}, 0.24)`, 76)
          };
        }).filter((m) => m.faces);
        meshes.sort((a, b) => b.depth - a.depth);
        meshes.forEach((m) => {
          m.faces.sort((a, b) => b.depth - a.depth);
          m.faces.forEach((f) => {
            ctx.beginPath();
            f.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            ctx.closePath(); ctx.fillStyle = f.col; ctx.fill();
            ctx.strokeStyle = f.edgeCol; ctx.lineWidth = (m.b.isWayne || m.b.isArkham) ? 1.2 : 0.65; ctx.stroke();
          });
          if (m.b.isWayne) {
            const top = proj(rot([0, -72, 0], this.yaw, this.pitch), cx, cy, fov, dist);
            const tip = proj(rot([0, -106, 0], this.yaw, this.pitch), cx, cy, fov, dist);
            const sky = proj(rot([Math.sin(this.time * 0.6) * 20, -142, -14], this.yaw, this.pitch), cx, cy, fov, dist);
            if (top && tip) {
              ctx.strokeStyle = `rgba(${amber}, 1)`; ctx.lineWidth = 1.6;
              ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
              if (sky) {
                const g = ctx.createLinearGradient(tip.x, tip.y, sky.x, sky.y);
                g.addColorStop(0, `rgba(${amber}, 0.38)`); g.addColorStop(1, `rgba(${amber}, 0)`);
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(tip.x - 3, tip.y); ctx.lineTo(tip.x + 3, tip.y);
                ctx.lineTo(sky.x + 32, sky.y); ctx.lineTo(sky.x - 32, sky.y);
                ctx.closePath(); ctx.fill();
                ctx.save(); ctx.translate(sky.x, sky.y); ctx.fillStyle = `rgba(${amber}, 0.9)`;
                ctx.beginPath();
                BAT_CONTOUR.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x * 0.2, y * 0.2) : ctx.lineTo(x * 0.2, y * 0.2));
                ctx.closePath(); ctx.fill(); ctx.restore();
              }
            }
          }
          if (m.b.isArkham) {
            const pulse = 0.45 + Math.sin(this.time * 4) * 0.45;
            ctx.save();
            ctx.fillStyle = `rgba(${red}, ${pulse})`;
            ctx.beginPath(); ctx.arc(m.top.x, m.top.y - 6, 4.5, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
        });
      } else {
        const days = getWeekDays(0);
        const items = [
          ...state.habits.slice(0, 4).map((h) => ({
            label: h.name.slice(0, 5).toUpperCase(),
            pct: Math.round((days.filter((d) => isHabitDone(h, d.key)).length / 7) * 100),
            col: steel, tab: 'habits'
          })),
          ...state.goals.slice(0, 3).map((g, i) => ({
            label: ['RUN', 'BOOKS', 'APP'][i] || 'GOAL',
            pct: Math.min(100, Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100)),
            col: i === 2 ? red : amber, tab: 'goals'
          }))
        ];
        const meshes = items.map((it, i) => ({
          it,
          ...drawBox(cx, cy, fov, dist, -114 + i * 38, 0, 22, Math.max(14, (it.pct / 100) * 124),
            `rgba(${it.col}, 0.9)`, `rgba(${it.col}, 0.42)`, `rgba(${it.col}, 0.22)`, `rgba(${it.col}, 0.95)`, 76)
        })).filter((m) => m.faces);
        meshes.sort((a, b) => b.depth - a.depth);
        const placed = [];
        meshes.forEach((m) => {
          m.faces.sort((a, b) => b.depth - a.depth);
          m.faces.forEach((f) => {
            ctx.beginPath();
            f.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            ctx.closePath(); ctx.fillStyle = f.col; ctx.fill();
            ctx.strokeStyle = f.edgeCol; ctx.lineWidth = 0.9; ctx.stroke();
          });
          let ly = m.top.y - 10, lx = m.top.x;
          for (const pr of placed) if (Math.abs(lx - pr.x) < 42 && Math.abs(ly - pr.y) < 13) ly -= 13;
          placed.push({ x: lx, y: ly });
          ctx.font = '600 10px Consolas, ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = isLight ? '#111113' : '#eceef2';
          ctx.fillText(`${m.it.label} ${m.it.pct}%`, lx, ly);
          this.hits.push({ x: m.top.x, y: m.top.y, r: 24, tab: m.it.tab });
        });
      }

      this.time += 0.016;
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }
}
