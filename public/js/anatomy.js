// Batcomputer 2027 — Surgical Front & Back Holographic Anatomy Visualizer
// Zero-dependency high-precision vector sculpture with live muscle hypertrophy glow,
// cranial neural cortex & spine network, arterial cardio pulse, and clear clickable callouts.

function pctColor(pct, baseHex = '244,196,48') {
  const a = 0.08 + (Math.max(0, Math.min(100, pct)) / 100) * 0.44;
  return `rgba(${baseHex},${a.toFixed(2)})`;
}

function strokeAlpha(pct, active) {
  if (active) return 0.95;
  return 0.28 + (Math.max(0, Math.min(100, pct)) / 100) * 0.42;
}

export function renderAnatomySvg({ stats, layer = 'all', view = 'front', selectedZone = 'upper' }) {
  const mindPct = Math.round(stats.mind * 100);
  const strPct = Math.round(stats.strength * 100);
  const recPct = Math.round(stats.recovery * 100);
  const endPct = Math.round(stats.cardio * 100);

  const isAll = layer === 'all';
  const showMuscle = isAll || layer === 'muscle';
  const showNeural = isAll || layer === 'neural';
  const showCardio = isAll || layer === 'cardio';

  const gold = '244,196,48';
  const plat = '158,197,254';
  const crim = '239,68,68';

  const selMind = selectedZone === 'mind';
  const selUpper = selectedZone === 'upper';
  const selCore = selectedZone === 'core';
  const selLegs = selectedZone === 'legs';

  // Per-muscle intensity driven by real logged workouts (falls back to overall strength/endurance/recovery when none logged)
  const ml = stats.muscles || {};
  const mPct = (k, fallback) => (ml[k] !== undefined ? Math.round(ml[k]) : fallback);
  const chestPct = mPct('chest', strPct);
  const backPct = mPct('back', strPct);
  const shldrPct = mPct('shoulders', strPct);
  const armsPct = mPct('arms', strPct);
  const corePct = mPct('core', recPct);
  const legsPct = mPct('legs', endPct);

  const chestFill = showMuscle ? pctColor(chestPct, gold) : 'rgba(255,255,255,0.02)';
  const backFill = showMuscle ? pctColor(backPct, gold) : 'rgba(255,255,255,0.02)';
  const shldrFill = showMuscle ? pctColor(shldrPct, gold) : 'rgba(255,255,255,0.02)';
  const armsFill = showMuscle ? pctColor(armsPct, gold) : 'rgba(255,255,255,0.02)';
  const coreFill = showMuscle ? pctColor(corePct, corePct < 20 ? crim : gold) : 'rgba(255,255,255,0.02)';
  const legFill = showMuscle ? pctColor(legsPct, gold) : 'rgba(255,255,255,0.02)';
  const pecFill = chestFill;
  const headFill = showNeural ? pctColor(mindPct, plat) : 'rgba(255,255,255,0.02)';

  const bodyStroke = layer === 'neural'
    ? `rgba(${plat},0.30)`
    : layer === 'cardio'
      ? `rgba(${crim},0.28)`
      : 'var(--line-strong)';

  // Dynamic cranial neural node network scaled by live mindPct (Reading + Books + Focus)
  const nodes = [
    [194, 42], [206, 42], [190, 50], [200, 47], [210, 50],
    [193, 57], [200, 55], [207, 57], [196, 64], [204, 64],
    [187, 45], [213, 45], [200, 36], [200, 72]
  ];
  const activeNodes = Math.max(4, Math.round(4 + (mindPct / 100) * (nodes.length - 4)));
  const links = [[0, 1], [0, 2], [0, 3], [1, 3], [1, 4], [2, 5], [3, 6], [4, 7], [5, 6], [6, 7], [5, 8], [7, 9], [8, 9], [2, 10], [4, 11], [0, 12], [1, 12], [8, 13], [9, 13]];

  const neuralSvg = showNeural ? `
    <g class="anat-neural" opacity="${layer === 'neural' ? 1 : (0.45 + stats.mind * 0.52).toFixed(2)}">
      <circle cx="200" cy="52" r="${20 + stats.mind * 10}" fill="rgba(${plat},${(0.10 + stats.mind * 0.16).toFixed(2)})" filter="url(#glow-plat)"/>
      ${links.filter(([a, b]) => a < activeNodes && b < activeNodes).map(([a, b]) =>
        `<line x1="${nodes[a][0]}" y1="${nodes[a][1]}" x2="${nodes[b][0]}" y2="${nodes[b][1]}" stroke="rgba(${plat},0.75)" stroke-width="1"/>`
      ).join('')}
      ${nodes.slice(0, activeNodes).map(([x, y], i) =>
        `<circle cx="${x}" cy="${y}" r="${i === 13 ? 2.4 : 1.9}" fill="#dbeafe" opacity="${(0.65 + (i % 3) * 0.14).toFixed(2)}"/>`
      ).join('')}
      <!-- Central nervous spine pathway -->
      <path d="M200 72 L200 220" stroke="rgba(${plat},${layer === 'neural' ? 0.85 : 0.42})" stroke-width="${layer === 'neural' ? 2 : 1.2}" stroke-dasharray="4 5"/>
      <path d="M200 108 L156 124 L132 178 L118 228 M200 108 L244 124 L268 178 L282 228" stroke="rgba(${plat},${layer === 'neural' ? 0.52 : 0.18})" stroke-width="0.9" fill="none"/>
      <path d="M200 220 L182 276 L176 355 M200 220 L218 276 L224 355" stroke="rgba(${plat},${layer === 'neural' ? 0.52 : 0.18})" stroke-width="0.9" fill="none"/>
    </g>
  ` : '';

  const cardioSvg = showCardio ? `
    <g class="anat-cardio" opacity="${layer === 'cardio' ? 1 : (0.42 + stats.cardio * 0.52).toFixed(2)}">
      ${view === 'front' ? `
        <circle cx="209" cy="134" r="16" fill="rgba(${crim},0.22)" filter="url(#glow-crim)" class="anat-pulse"/>
        <circle cx="209" cy="134" r="4.8" fill="#fca5a5"/>
      ` : `
        <circle cx="200" cy="134" r="13" fill="rgba(${crim},0.16)" filter="url(#glow-crim)" class="anat-pulse"/>
      `}
      <path d="M209 134 C204 122 198 118 190 116 L154 126 L132 182 L120 232" fill="none" stroke="rgba(${crim},${layer === 'cardio' ? 0.85 : 0.34})" stroke-width="${layer === 'cardio' ? 1.7 : 1}"/>
      <path d="M209 134 C216 122 222 118 232 116 L246 126 L268 182 L280 232" fill="none" stroke="rgba(${crim},${layer === 'cardio' ? 0.85 : 0.34})" stroke-width="${layer === 'cardio' ? 1.7 : 1}"/>
      <path d="M206 138 L200 220 L182 284 L177 368 M200 220 L218 284 L223 368" fill="none" stroke="rgba(${crim},${layer === 'cardio' ? 0.82 : 0.32})" stroke-width="${layer === 'cardio' ? 1.7 : 1}"/>
    </g>
  ` : '';

  // Front sculpted athletic musculature
  const frontBody = `
    <!-- Head & Jawline -->
    <g data-bio-zone="mind" class="anat-zone" role="button" tabindex="0" aria-label="Mind and reading">
      <path d="M200 24 C184 24 176 37 177 54 C178 67 185 80 193 85 L200 88 L207 85 C215 80 222 67 223 54 C224 37 216 24 200 24 Z"
        fill="${headFill}" stroke="${selMind ? `rgba(${plat},0.95)` : bodyStroke}" stroke-width="${selMind ? 1.8 : 1.1}"/>
      <!-- Subtle brow & jaw anatomy contour -->
      <path d="M185 49 Q200 54 215 49" fill="none" stroke="rgba(${plat},${0.22 + stats.mind * 0.6})" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M189 72 Q200 78 211 72" fill="none" stroke="${bodyStroke}" stroke-width="0.7" opacity="0.5"/>
    </g>

    <!-- Neck, Traps, Deltoids, Chest & Arms (Upper Body) -->
    <g data-bio-zone="upper" class="anat-zone" role="button" tabindex="0" aria-label="Upper body strength">
      <!-- Neck & Sternocleidomastoid -->
      <path d="M190 84 L187 101 L160 110 C150 113 142 118 139 126 L142 135 L162 126 L186 116 L200 120 L214 116 L238 126 L258 135 L261 126 C258 118 250 113 240 110 L213 101 L210 84 Z"
        fill="${pecFill}" stroke="${selUpper ? `rgba(${gold},0.95)` : bodyStroke}" stroke-width="${selUpper ? 1.6 : 1}"/>
      <path d="M191 88 L197 107 M209 88 L203 107" stroke="${bodyStroke}" stroke-width="0.7" opacity="0.55"/>

      <!-- Left & Right Sculpted Pectorals -->
      <path d="M198 118 L161 124 C153 134 152 148 158 158 C170 163 186 164 198 160 Z"
        fill="${pecFill}" stroke="rgba(${gold},${strokeAlpha(strPct, selUpper)})" stroke-width="${selUpper ? 1.7 : 1}"/>
      <path d="M202 118 L239 124 C247 134 248 148 242 158 C230 163 214 164 202 160 Z"
        fill="${pecFill}" stroke="rgba(${gold},${strokeAlpha(strPct, selUpper)})" stroke-width="${selUpper ? 1.7 : 1}"/>
      <!-- Subtle pectoral striations -->
      <path d="M162 136 Q180 137 195 135 M160 147 Q180 149 195 147 M238 136 Q220 137 205 135 M240 147 Q220 149 205 147"
        stroke="rgba(${gold},${(0.14 + stats.strength * 0.35).toFixed(2)})" stroke-width="0.7" fill="none"/>
      <!-- Signature subtle armored Bat chest crest across sternum -->
      <path d="M200 146 L195 137 L186 135 L176 131 L167 132 L176 141 L183 139 L190 145 L195 141 Z M200 146 L205 137 L214 135 L224 131 L233 132 L224 141 L217 139 L210 145 L205 141 Z"
        fill="rgba(${gold},${(0.18 + stats.strength * 0.52).toFixed(2)})" stroke="rgba(${gold},${(0.30 + stats.strength * 0.55).toFixed(2)})" stroke-width="0.6"/>

      <!-- Grounded sculpted deltoid / shoulders -->
      <path d="M159 112 C143 114 134 127 136 146 L151 153 C156 140 158 128 162 118 Z"
        fill="${shldrFill}" stroke="rgba(${gold},${strokeAlpha(shldrPct, selUpper)})" stroke-width="${selUpper ? 1.5 : 0.9}"/>
      <path d="M241 112 C257 114 266 127 264 146 L249 153 C244 140 242 128 238 118 Z"
        fill="${shldrFill}" stroke="rgba(${gold},${strokeAlpha(shldrPct, selUpper)})" stroke-width="${selUpper ? 1.5 : 0.9}"/>
      <circle cx="144" cy="149" r="7" fill="${shldrFill}" opacity="0.85"/>
      <circle cx="256" cy="149" r="7" fill="${shldrFill}" opacity="0.85"/>

      <path d="M137 148 C131 164 129 180 133 192 L147 191 C152 178 153 164 151 152 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="0.9"/>
      <path d="M263 148 C269 164 271 180 267 192 L253 191 C248 178 247 164 249 152 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="0.9"/>
      <ellipse cx="140" cy="192" rx="7" ry="4.5" fill="${armsFill}" opacity="0.85"/>
      <ellipse cx="260" cy="192" rx="7" ry="4.5" fill="${armsFill}" opacity="0.85"/>

      <path d="M133 194 C126 208 122 224 122 239 L132 242 C139 226 144 210 146 194 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="0.9"/>
      <path d="M267 194 C274 208 278 224 278 239 L268 242 C261 226 256 210 254 194 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="0.9"/>

      <!-- Grounded clenched hands -->
      <path d="M121 241 C116 247 115 258 120 264 L128 264 C133 257 134 248 131 242 Z"
        fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="0.95"/>
      <path d="M279 241 C284 247 285 258 280 264 L272 264 C267 257 266 248 269 242 Z"
        fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="0.95"/>
    </g>

    <!-- Core, Abs, Obliques & Pelvis (Vitals) -->
    <g data-bio-zone="core" class="anat-zone" role="button" tabindex="0" aria-label="Core and recovery">
      <!-- Outer torso / obliques -->
      <path d="M161 160 L166 196 L168 220 C166 229 164 236 164 242 L236 242 C236 236 234 229 232 220 L234 196 L239 160 C227 166 214 167 200 164 C186 167 173 166 161 160 Z"
        fill="${coreFill}" stroke="${selCore ? 'rgba(239,68,68,0.9)' : bodyStroke}" stroke-width="${selCore ? 1.7 : 1}"/>
      <!-- Sculpted Rectus Abdominis grid (6-pack contour) -->
      <path d="M185 167 L183 226 M215 167 L217 226 M200 164 L200 232"
        stroke="rgba(${recPct < 45 ? crim : gold},${(0.22 + stats.recovery * 0.42).toFixed(2)})" stroke-width="0.85" fill="none"/>
      <path d="M184 182 Q200 185 216 182 M183 198 Q200 201 217 198 M184 214 Q200 218 216 214"
        stroke="rgba(${recPct < 45 ? crim : gold},${(0.20 + stats.recovery * 0.36).toFixed(2)})" stroke-width="0.75" fill="none"/>
      <!-- Iliac V-taper line -->
      <path d="M168 220 L200 242 L232 220" stroke="${bodyStroke}" stroke-width="0.9" fill="none" opacity="0.65"/>
    </g>

    <!-- Legs: Quads, Knees, Calves & Grounded Boots (Engine / Endurance) -->
    <g data-bio-zone="legs" class="anat-zone" role="button" tabindex="0" aria-label="Legs and endurance">
      <!-- Quads L/R -->
      <path d="M164 242 C156 266 157 298 164 328 L188 328 C196 300 198 272 197 244 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.7 : 1}"/>
      <path d="M236 242 C244 266 243 298 236 328 L212 328 C204 300 202 272 203 244 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.7 : 1}"/>
      <!-- Quad muscle sweep lines -->
      <path d="M174 252 Q168 282 173 316 M185 256 Q188 282 183 312 M226 252 Q232 282 227 316 M215 256 Q212 282 217 312"
        stroke="rgba(${gold},${(0.16 + stats.cardio * 0.40).toFixed(2)})" stroke-width="0.8" fill="none"/>
      <!-- Knees -->
      <ellipse cx="176" cy="336" rx="11.5" ry="9" fill="${legFill}" stroke="${selLegs ? `rgba(${gold},0.85)` : bodyStroke}" stroke-width="0.95"/>
      <ellipse cx="224" cy="336" rx="11.5" ry="9" fill="${legFill}" stroke="${selLegs ? `rgba(${gold},0.85)` : bodyStroke}" stroke-width="0.95"/>
      <!-- Calves L/R -->
      <path d="M164 345 C158 368 161 398 169 422 L182 422 C190 398 193 368 188 345 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.6 : 1}"/>
      <path d="M236 345 C242 368 239 398 231 422 L218 422 C210 398 207 368 212 345 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.6 : 1}"/>
      <!-- Athletic stance feet -->
      <path d="M169 423 L161 439 C161 443 166 445 174 445 C182 445 186 442 186 437 L182 423 Z"
        fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="1"/>
      <path d="M231 423 L239 439 C239 443 234 445 226 445 C218 445 214 442 214 437 L218 423 Z"
        fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="1"/>
    </g>
  `;

  // Back sculpted anatomy (Traps, Lats V-taper, Rear Delts, Glutes, Hamstrings, Calves)
  const backBody = `
    <g data-bio-zone="mind" class="anat-zone" role="button" tabindex="0">
      <path d="M200 24 C184 24 176 37 177 54 C178 67 185 80 193 85 L200 88 L207 85 C215 80 222 67 223 54 C224 37 216 24 200 24 Z"
        fill="${headFill}" stroke="${selMind ? `rgba(${plat},0.95)` : bodyStroke}" stroke-width="${selMind ? 1.8 : 1.1}"/>
    </g>
    <g data-bio-zone="upper" class="anat-zone" role="button" tabindex="0">
      <!-- Diamond Trapezius & Upper Back -->
      <path d="M191 84 L162 110 L200 162 L238 110 L209 84 Z"
        fill="${backFill}" stroke="rgba(${gold},${strokeAlpha(backPct, selUpper)})" stroke-width="${selUpper ? 1.6 : 1}"/>
      <!-- Wide Lat V-wings -->
      <path d="M161 118 C148 134 150 162 162 184 L198 214 L198 162 Z"
        fill="${backFill}" stroke="rgba(${gold},${strokeAlpha(backPct, selUpper)})" stroke-width="1"/>
      <path d="M239 118 C252 134 250 162 238 184 L202 214 L202 162 Z"
        fill="${backFill}" stroke="rgba(${gold},${strokeAlpha(backPct, selUpper)})" stroke-width="1"/>
      <!-- Rear Delts + Triceps + Forearms + Hands -->
      <path d="M159 112 C143 114 134 127 136 146 L151 153 C156 140 158 128 162 118 Z"
        fill="${shldrFill}" stroke="rgba(${gold},${strokeAlpha(shldrPct, selUpper)})" stroke-width="1"/>
      <path d="M241 112 C257 114 266 127 264 146 L249 153 C244 140 242 128 238 118 Z"
        fill="${shldrFill}" stroke="rgba(${gold},${strokeAlpha(shldrPct, selUpper)})" stroke-width="1"/>
      <path d="M137 148 C131 164 129 180 133 192 L147 191 C152 178 153 164 151 152 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="1"/>
      <path d="M263 148 C269 164 271 180 267 192 L253 191 C248 178 247 164 249 152 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="1"/>
      <path d="M133 194 C126 208 122 224 122 239 L132 242 C139 226 144 210 146 194 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="0.95"/>
      <path d="M267 194 C274 208 278 224 278 239 L268 242 C261 226 256 210 254 194 Z"
        fill="${armsFill}" stroke="rgba(${gold},${strokeAlpha(armsPct, selUpper)})" stroke-width="0.95"/>
      <path d="M121 241 C116 247 115 258 120 264 L128 264 C133 257 134 248 131 242 Z" fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="0.95"/>
      <path d="M279 241 C284 247 285 258 280 264 L272 264 C267 257 266 248 269 242 Z" fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="0.95"/>
    </g>
    <g data-bio-zone="core" class="anat-zone" role="button" tabindex="0">
      <!-- Lower back / erector spinae + glutes -->
      <path d="M164 186 L166 222 L200 226 L234 222 L236 186 L200 216 Z"
        fill="${coreFill}" stroke="${selCore ? 'rgba(239,68,68,0.9)' : bodyStroke}" stroke-width="${selCore ? 1.6 : 1}"/>
      <path d="M164 224 C156 238 159 258 176 262 L198 258 L198 228 Z"
        fill="${coreFill}" stroke="${selCore ? 'rgba(239,68,68,0.9)' : bodyStroke}" stroke-width="1"/>
      <path d="M236 224 C244 238 241 258 224 262 L202 258 L202 228 Z"
        fill="${coreFill}" stroke="${selCore ? 'rgba(239,68,68,0.9)' : bodyStroke}" stroke-width="1"/>
    </g>
    <g data-bio-zone="legs" class="anat-zone" role="button" tabindex="0">
      <path d="M162 258 C156 280 158 308 164 334 L189 334 C196 308 197 282 197 260 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.6 : 1}"/>
      <path d="M238 258 C244 280 242 308 236 334 L211 334 C204 308 203 282 203 260 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.6 : 1}"/>
      <path d="M164 344 C156 368 160 398 169 422 L182 422 C191 398 195 368 188 344 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.6 : 1}"/>
      <path d="M236 344 C244 368 240 398 231 422 L218 422 C209 398 205 368 212 344 Z"
        fill="${legFill}" stroke="rgba(${gold},${strokeAlpha(endPct, selLegs)})" stroke-width="${selLegs ? 1.6 : 1}"/>
      <path d="M169 423 L163 442 L185 442 L182 423 Z" fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="1"/>
      <path d="M231 423 L237 442 L215 442 L218 423 Z" fill="rgba(255,255,255,0.04)" stroke="${bodyStroke}" stroke-width="1"/>
    </g>
  `;

  // Always-visible clean architectural leader callouts (zero mystery dots!)
  const callouts = `
    <g class="anat-callouts" font-family="var(--mono-font)" font-size="10.5" font-weight="600">
      <!-- MIND -->
      <g data-bio-zone="mind" class="cursor-pointer">
        <line x1="219" y1="48" x2="292" y2="48" stroke="rgba(${plat},${selMind ? 0.95 : 0.45})" stroke-width="1"/>
        <circle cx="219" cy="48" r="2.8" fill="rgba(${plat},1)"/>
        <text x="300" y="45" fill="${selMind ? '#dbeafe' : 'var(--text)'}" letter-spacing="0.08em">MIND</text>
        <text x="300" y="59" fill="rgba(${plat},0.95)">${mindPct}%</text>
      </g>
      <!-- CHEST / BACK -->
      <g data-bio-zone="upper" class="cursor-pointer">
        <line x1="141" y1="138" x2="96" y2="138" stroke="rgba(${gold},${selUpper ? 0.95 : 0.45})" stroke-width="1"/>
        <circle cx="141" cy="138" r="2.8" fill="rgba(${gold},1)"/>
        <text x="88" y="135" text-anchor="end" fill="${selUpper ? 'var(--amber)' : 'var(--text)'}" letter-spacing="0.08em">${view === 'back' ? 'BACK' : 'CHEST'}</text>
        <text x="88" y="149" text-anchor="end" fill="var(--amber)">${view === 'back' ? backPct : chestPct}%</text>
      </g>
      <!-- CORE -->
      <g data-bio-zone="core" class="cursor-pointer">
        <line x1="236" y1="196" x2="292" y2="196" stroke="rgba(${corePct < 20 ? crim : gold},${selCore ? 0.95 : 0.45})" stroke-width="1"/>
        <circle cx="236" cy="196" r="2.8" fill="rgba(${corePct < 20 ? crim : gold},1)"/>
        <text x="300" y="193" fill="${selCore ? (corePct < 20 ? '#fca5a5' : 'var(--amber)') : 'var(--text)'}" letter-spacing="0.08em">CORE</text>
        <text x="300" y="207" fill="${corePct < 20 ? '#f87171' : 'var(--amber)'}">${corePct}%</text>
      </g>
      <!-- ENDURANCE -->
      <g data-bio-zone="legs" class="cursor-pointer">
        <line x1="160" y1="304" x2="96" y2="304" stroke="rgba(${gold},${selLegs ? 0.95 : 0.45})" stroke-width="1"/>
        <circle cx="160" cy="304" r="2.8" fill="rgba(${gold},1)"/>
        <text x="88" y="301" text-anchor="end" fill="${selLegs ? 'var(--amber)' : 'var(--text)'}" letter-spacing="0.08em">ENDURANCE</text>
        <text x="88" y="315" text-anchor="end" fill="var(--amber)">${endPct}%</text>
      </g>
    </g>
  `;

  return `
    <svg viewBox="10 12 380 452" class="w-full h-full max-h-[455px] select-none" role="img" aria-label="Interactive anatomical progress visualizer">
      <defs>
        <filter id="glow-plat" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="glow-crim" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="4.5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <radialGradient id="chamber-glow" cx="50%" cy="42%" r="52%">
          <stop offset="0%" stop-color="rgba(${gold},0.10)"/>
          <stop offset="55%" stop-color="rgba(${plat},0.04)"/>
          <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
        </radialGradient>
      </defs>

      <!-- Subtle optical medical chamber backdrop & floor ellipse -->
      <rect x="0" y="0" width="400" height="472" fill="url(#chamber-glow)"/>
      <g opacity="0.26" stroke="var(--line-strong)" stroke-width="0.6">
        <line x1="200" y1="14" x2="200" y2="452" stroke-dasharray="2 6"/>
        <line x1="48" y1="138" x2="352" y2="138" stroke-dasharray="2 8"/>
        <line x1="48" y1="242" x2="352" y2="242" stroke-dasharray="2 8"/>
      </g>
      <ellipse cx="200" cy="445" rx="92" ry="12" fill="none" stroke="rgba(${gold},0.35)" stroke-width="1"/>
      <ellipse cx="200" cy="445" rx="60" ry="7" fill="none" stroke="rgba(${plat},0.22)" stroke-width="0.8"/>

      ${view === 'front' ? frontBody : backBody}
      ${neuralSvg}
      ${cardioSvg}
      ${callouts}
    </svg>
  `;
}
