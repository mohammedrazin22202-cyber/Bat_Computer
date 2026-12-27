// Lightweight, refined 3D Batcomputer Showcase Engine.
// - Smooth pendulum 3/4 sweep when auto-spinning (emblem never flattens to an edge-on bar)
// - Full 360° drag orbit & wheel zoom anytime
// - Collision-avoided label positioning in 3D Stats mode
// - Pauses automatically when hidden or unmounted (zero wasted GPU cycles)

import { BAT_CONTOUR, getWeekDays } from './utils.js';

function rotPoint(p, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const x1 = p[0] * cy - p[2] * sy;
  const z1 = p[0] * sy + p[2] * cy;
  const y2 = p[1] * cx - z1 * sx;
  const z2 = p[1] * sx + z1 * cx;
  return [x1, y2, z2];
}

function project(p, cx, cy, fov, dist) {
  const z = p[2] + dist;
  if (z < 24) return null;
  const s = fov / z;
  return { x: cx + p[0] * s, y: cy + p[1] * s, z: p[2], s };
}

function normal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

const CITY = [];
for (let gx = -3; gx <= 3; gx++) {
  for (let gz = -3; gz <= 3; gz++) {
    const d = Math.hypot(gx, gz);
    const isWayne = gx === 0 && gz === 0;
    const seed = Math.abs(Math.sin(gx * 12.9 + gz * 78.2) * 43758.5) % 1;
    if (!isWayne && d > 3.5 && seed < 0.35) continue;
    CITY.push({ x: gx * 36, z: gz * 36, w: isWayne ? 26 : 16 + seed * 9, h: isWayne ? 135 : 26 + (1 / (d * 0.45 + 0.7)) * 62 + seed * 30, isWayne });
  }
}

export class Holo3D {
  constructor() {
    this.raf = null;
    this.mode = 'emblem'; // 'emblem' | 'city' | 'data'
    this.autoSpin = true;
    this.yaw = 0.28;
    this.pitch = 0.16;
    this.zoom = 1.0;
    this.targetYaw = 0.28;
    this.targetPitch = 0.16;
    this.targetZoom = 1.0;
    this.dragging = false;
    this.userOrbited = false;
    this.lastX = 0;
    this.lastY = 0;
    this.hits = [];
    this.time = 0;
    this.canvas = null;
  }

  unmount() {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    this.canvas = null;
  }

  reset() {
    this.targetYaw = 0.28;
    this.targetPitch = 0.16;
    this.targetZoom = 1.0;
    this.userOrbited = false;
  }

  mount(canvas, getState, onNavigate, isHabitDone) {
    this.unmount();
    if (!canvas) return;
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');

    canvas.onpointerdown = (e) => {
      this.dragging = true;
      this.userOrbited = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.downX = e.clientX;
      this.downY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!this.dragging) return;
      this.targetYaw += (e.clientX - this.lastX) * 0.01;
      this.targetPitch = Math.max(-0.9, Math.min(1.0, this.targetPitch + (e.clientY - this.lastY) * 0.008));
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    canvas.onpointerup = (e) => {
      const moved = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      this.dragging = false;
      if (moved < 5) {
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const hit = this.hits.find((a) => Math.hypot(px - a.x, py - a.y) <= a.r);
        if (hit && onNavigate) onNavigate(hit.tab);
      }
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      this.targetZoom = Math.max(0.7, Math.min(1.6, this.targetZoom - e.deltaY * 0.0008));
    };

    const drawRing = (cx, cy, fov, dist, r, rxTilt, rzTilt, color, lw = 1, dash = []) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 56; i++) {
        const a = (i / 56) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const y1 = -z * Math.sin(rxTilt), z1 = z * Math.cos(rxTilt);
        const x2 = x * Math.cos(rzTilt) - y1 * Math.sin(rzTilt);
        const y2 = x * Math.sin(rzTilt) + y1 * Math.cos(rzTilt);
        const pr = project(rotPoint([x2, y2, z1], this.yaw, this.pitch), cx, cy, fov, dist);
        if (!pr) continue;
        if (!started) { ctx.moveTo(pr.x, pr.y); started = true; }
        else ctx.lineTo(pr.x, pr.y);
      }
      ctx.stroke();
      ctx.restore();
    };

    const drawBox = (cx, cy, fov, dist, x, z, w, h, topCol, sA, sB, edgeCol, yBase = 78) => {
      const hw = w / 2;
      const pts3 = [
        [x - hw, yBase, z - hw], [x + hw, yBase, z - hw], [x + hw, yBase, z + hw], [x - hw, yBase, z + hw],
        [x - hw, yBase - h, z - hw], [x + hw, yBase - h, z - hw], [x + hw, yBase - h, z + hw], [x - hw, yBase - h, z + hw]
      ].map((p) => rotPoint(p, this.yaw, this.pitch));
      const pr = pts3.map((p) => project(p, cx, cy, fov, dist));
      if (pr.some((p) => !p)) return null;
      const faces = [
        { idx: [4, 5, 6, 7], col: topCol },
        { idx: [0, 1, 5, 4], col: sA },
        { idx: [1, 2, 6, 5], col: sB },
        { idx: [2, 3, 7, 6], col: sA },
        { idx: [3, 0, 4, 7], col: sB }
      ].map((f) => ({
        pts: f.idx.map((i) => pr[i]),
        col: f.col,
        edgeCol,
        depth: f.idx.reduce((s, i) => s + pts3[i][2], 0) / 4
      }));
      return {
        faces,
        depth: pts3.reduce((s, p) => s + p[2], 0) / 8,
        top: pr.slice(4).reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4 }), { x: 0, y: 0 })
      };
    };

    const tick = () => {
      if (!this.canvas || !document.body.contains(this.canvas)) { this.unmount(); return; }
      if (document.hidden) { this.raf = requestAnimationFrame(tick); return; }

      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(120, Math.round(rect.width * dpr));
      const targetH = Math.max(120, Math.round(rect.height * dpr));
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const width = rect.width, height = rect.height;
      const cx = width / 2, cy = height / 2 + 4;
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const gold = isLight ? '154,112,8' : '229,185,59';
      const slate = isLight ? '100,110,125' : '120,130,150';
      const state = getState();

      if (this.autoSpin && !this.dragging) {
        if (this.mode === 'emblem' && !this.userOrbited) {
          // Sculpted 3/4 pendulum sweep: NEVER flattens edge-on!
          this.targetYaw = Math.sin(this.time * 0.55) * 0.58;
          this.targetPitch = 0.14 + Math.cos(this.time * 0.4) * 0.07;
        } else {
          this.targetYaw += this.mode === 'city' ? 0.004 : 0.0055;
        }
      }
      this.yaw += (this.targetYaw - this.yaw) * 0.09;
      this.pitch += (this.targetPitch - this.pitch) * 0.09;
      this.zoom += (this.targetZoom - this.zoom) * 0.09;

      const fov = Math.min(width * 0.72, height * 1.25) * this.zoom;
      const dist = 390;
      this.hits = [];
      ctx.clearRect(0, 0, width, height);

      // Subtle architectural grid floor
      const gridY = 78;
      ctx.strokeStyle = `rgba(${slate}, ${isLight ? 0.16 : 0.13})`;
      ctx.lineWidth = 1;
      for (let g = -120; g <= 120; g += 40) {
        const a = project(rotPoint([g, gridY, -130], this.yaw, this.pitch), cx, cy, fov, dist);
        const b = project(rotPoint([g, gridY, 130], this.yaw, this.pitch), cx, cy, fov, dist);
        const c = project(rotPoint([-130, gridY, g], this.yaw, this.pitch), cx, cy, fov, dist);
        const d = project(rotPoint([130, gridY, g], this.yaw, this.pitch), cx, cy, fov, dist);
        if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        if (c && d) { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); }
      }

      if (this.mode === 'emblem') {
        drawRing(cx, cy, fov, dist, 152, 0.34, this.time * 0.18, `rgba(${gold}, 0.28)`, 1.2);
        drawRing(cx, cy, fov, dist, 126, -0.45, -this.time * 0.22, `rgba(${slate}, 0.26)`, 1, [4, 6]);

        const sc = 1.5;
        const depth = 9;
        const bob = Math.sin(this.time * 1.4) * 4 - 8;
        const f3 = BAT_CONTOUR.map(([x, y]) => rotPoint([x * sc, y * sc + bob, depth], this.yaw, this.pitch));
        const b3 = BAT_CONTOUR.map(([x, y]) => rotPoint([x * sc, y * sc + bob, -depth], this.yaw, this.pitch));
        const fP = f3.map((p) => project(p, cx, cy, fov, dist));
        const bP = b3.map((p) => project(p, cx, cy, fov, dist));

        const faces = [];
        for (let i = 0; i < BAT_CONTOUR.length; i++) {
          const j = (i + 1) % BAT_CONTOUR.length;
          const n = normal(f3[i], f3[j], b3[j]);
          const lit = Math.max(0.2, Math.abs(n[0] * -0.45 + n[1] * -0.55 + n[2] * -0.7));
          faces.push({
            depth: (f3[i][2] + f3[j][2] + b3[i][2] + b3[j][2]) / 4,
            pts: [fP[i], fP[j], bP[j], bP[i]],
            fill: `rgba(${Math.round(110 + lit * 115)}, ${Math.round(86 + lit * 92)}, ${Math.round(16 + lit * 30)}, 0.96)`,
            stroke: `rgba(${gold}, 0.55)`,
            lw: 0.7
          });
        }
        faces.push({ depth: b3.reduce((s, p) => s + p[2], 0) / b3.length, pts: bP, fill: isLight ? '#1e2026' : '#0b0d12', stroke: `rgba(${gold}, 0.75)`, lw: 1.3 });
        faces.push({ depth: f3.reduce((s, p) => s + p[2], 0) / f3.length, pts: fP, fill: isLight ? '#23252d' : '#101319', stroke: `rgba(${gold}, 0.95)`, lw: 1.8 });
        faces.sort((a, b) => b.depth - a.depth);
        faces.forEach((f) => {
          if (f.pts.some((p) => !p)) return;
          ctx.beginPath();
          f.pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
          ctx.closePath();
          ctx.fillStyle = f.fill;
          ctx.fill();
          ctx.strokeStyle = f.stroke;
          ctx.lineWidth = f.lw;
          ctx.stroke();
        });
      } else if (this.mode === 'city') {
        const meshes = CITY.map((b) => ({
          b,
          ...drawBox(cx, cy, fov, dist, b.x, b.z, b.w, b.h,
            b.isWayne ? `rgba(${gold}, 0.82)` : `rgba(${slate}, 0.25)`,
            b.isWayne ? `rgba(${gold}, 0.34)` : `rgba(18, 22, 30, ${isLight ? 0.42 : 0.9})`,
            b.isWayne ? `rgba(${gold}, 0.20)` : `rgba(11, 13, 18, ${isLight ? 0.3 : 0.95})`,
            b.isWayne ? `rgba(${gold}, 0.95)` : `rgba(${slate}, 0.35)`, 78)
        })).filter((m) => m.faces);
        meshes.sort((a, b) => b.depth - a.depth);
        meshes.forEach((m) => {
          m.faces.sort((a, b) => b.depth - a.depth);
          m.faces.forEach((f) => {
            ctx.beginPath();
            f.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fillStyle = f.col; ctx.fill();
            ctx.strokeStyle = f.edgeCol; ctx.lineWidth = m.b.isWayne ? 1.2 : 0.7; ctx.stroke();
          });
          if (m.b.isWayne) {
            const top = project(rotPoint([0, -58, 0], this.yaw, this.pitch), cx, cy, fov, dist);
            const tip = project(rotPoint([0, -96, 0], this.yaw, this.pitch), cx, cy, fov, dist);
            const sky = project(rotPoint([Math.sin(this.time * 0.6) * 20, -138, -14], this.yaw, this.pitch), cx, cy, fov, dist);
            if (top && tip) {
              ctx.strokeStyle = `rgba(${gold}, 0.9)`; ctx.lineWidth = 1.6;
              ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
              if (sky) {
                const g = ctx.createLinearGradient(tip.x, tip.y, sky.x, sky.y);
                g.addColorStop(0, `rgba(${gold}, 0.32)`); g.addColorStop(1, `rgba(${gold}, 0)`);
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(tip.x - 3, tip.y); ctx.lineTo(tip.x + 3, tip.y);
                ctx.lineTo(sky.x + 34, sky.y); ctx.lineTo(sky.x - 34, sky.y);
                ctx.closePath(); ctx.fill();
                ctx.save(); ctx.translate(sky.x, sky.y); ctx.fillStyle = `rgba(${gold}, 0.85)`;
                ctx.beginPath();
                BAT_CONTOUR.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x * 0.25, y * 0.25) : ctx.lineTo(x * 0.25, y * 0.25));
                ctx.closePath(); ctx.fill(); ctx.restore();
              }
            }
          }
        });
      } else {
        // 3D Data Towers — clean single-arc layout so labels NEVER overlap!
        const days = getWeekDays(0);
        const items = [
          ...state.habits.slice(0, 4).map((h) => ({
            label: h.name.slice(0, 5),
            pct: Math.round((days.filter((d) => isHabitDone(h, d.key)).length / 7) * 100),
            col: '130,145,165',
            tab: 'habits'
          })),
          ...state.goals.slice(0, 3).map((g, i) => ({
            label: ['Run', 'Books', 'App'][i] || 'Goal',
            pct: Math.min(100, Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100)),
            col: gold,
            tab: 'goals'
          }))
        ];
        const meshes = items.map((it, i) => {
          const x = -114 + i * 38;
          const h = Math.max(12, (it.pct / 100) * 126);
          return {
            it,
            ...drawBox(cx, cy, fov, dist, x, 0, 22, h,
              `rgba(${it.col}, 0.9)`, `rgba(${it.col}, 0.48)`, `rgba(${it.col}, 0.28)`, `rgba(${it.col}, 0.95)`, 78)
          };
        }).filter((m) => m.faces);
        meshes.sort((a, b) => b.depth - a.depth);
        // Track placed label rects for collision avoidance
        const placed = [];
        meshes.forEach((m) => {
          m.faces.sort((a, b) => b.depth - a.depth);
          m.faces.forEach((f) => {
            ctx.beginPath();
            f.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fillStyle = f.col; ctx.fill();
            ctx.strokeStyle = f.edgeCol; ctx.lineWidth = 0.9; ctx.stroke();
          });
          let ly = m.top.y - 10;
          const lx = m.top.x;
          for (const pr of placed) {
            if (Math.abs(lx - pr.x) < 42 && Math.abs(ly - pr.y) < 14) ly -= 14;
          }
          placed.push({ x: lx, y: ly });
          ctx.font = '600 10px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = isLight ? '#141518' : '#e4e6eb';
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
