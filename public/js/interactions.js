// Oracle / Batcomputer — Tactile Micro-Interactions Engine
// Zero-dependency module providing:
//   1. Toggle Squash      (elastic volume-preserving squash & stretch + sliding pill switches)
//   2. Hold to Confirm    (press-and-hold radial/bar progress guard for destructive actions)
//   3. Magnetic Button    (cursor-tracked magnetic attraction & specular glow on fine pointers)
//   4. Tab Pill Glide     (persistent sliding active indicator that glides across full re-renders)

const REDUCED_MOTION = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const FINE_POINTER = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---------------------------------------------------------------------------
// 1. TOGGLE SQUASH
// ---------------------------------------------------------------------------

const SQUASH_SELECTOR = [
  '.check',
  '[data-toggle-habit]',
  '.info-toggle',
  '.mood-btn',
  '.squash-switch',
  '.deen-prayer-card'
].join(', ');

let lastSquashSelector = null;
let lastSquashAt = 0;
let lastSquashDirection = 'on';

function squashIdentity(el) {
  if (!el) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  // Compound identities for multi-day grids
  if (el.hasAttribute('data-toggle-habit') && el.hasAttribute('data-habit-date')) {
    return `[data-toggle-habit="${CSS.escape(el.getAttribute('data-toggle-habit'))}"][data-habit-date="${CSS.escape(el.getAttribute('data-habit-date'))}"]`;
  }
  if (el.hasAttribute('data-toggle-blk') && el.hasAttribute('data-blk-date')) {
    return `[data-toggle-blk="${CSS.escape(el.getAttribute('data-toggle-blk'))}"][data-blk-date="${CSS.escape(el.getAttribute('data-blk-date'))}"]`;
  }
  const attrs = [
    'data-toggle-todo',
    'data-toggle-groc',
    'data-toggle-habit',
    'data-toggle-blk',
    'data-info-toggle',
    'data-prayer-cycle',
    'data-deen-extra',
    'data-mood',
    'data-jrn-mood',
    'data-toggle-sub',
    'data-toggle-ms'
  ];
  for (const attr of attrs) {
    if (el.hasAttribute(attr)) {
      const val = el.getAttribute(attr);
      return val ? `[${attr}="${CSS.escape(val)}"]` : `[${attr}]`;
    }
  }
  return null;
}

function isToggleCurrentlyOn(el) {
  return (
    el.classList.contains('on') ||
    el.classList.contains('deen-pill-on') ||
    el.classList.contains('deen-prayer-done') ||
    el.classList.contains('deen-prayer-jamaah') ||
    el.getAttribute('aria-pressed') === 'true' ||
    el.getAttribute('aria-checked') === 'true'
  );
}

const squashTimers = new WeakMap();

export function triggerSquash(el, direction = 'on') {
  if (!el || REDUCED_MOTION()) return;
  const prevTimer = squashTimers.get(el);
  if (prevTimer) clearTimeout(prevTimer);

  const cls = direction === 'off' ? 'is-squashing-off' : 'is-squashing';
  el.classList.remove('is-squashing', 'is-squashing-off');
  // Restart keyframe cleanly on rapid repeated toggles
  void el.offsetWidth;
  el.classList.add(cls);

  const clear = () => {
    el.classList.remove('is-squashing', 'is-squashing-off');
    const t = squashTimers.get(el);
    if (t) clearTimeout(t);
    squashTimers.delete(el);
  };

  // Fallback timer ensures cleanup even when animation runs on a child thumb (.squash-thumb)
  const fallbackMs = el.classList.contains('squash-switch') ? 460 : 420;
  squashTimers.set(el, setTimeout(clear, fallbackMs));
  el.addEventListener('animationend', (ev) => {
    if (ev.target === el || ev.target?.classList?.contains('squash-thumb')) clear();
  }, { once: true });
}

let squashListenerBound = false;
function ensureSquashListeners() {
  if (squashListenerBound || typeof document === 'undefined') return;
  squashListenerBound = true;

  document.addEventListener('click', (e) => {
    const target = e.target?.closest?.(SQUASH_SELECTOR);
    if (!target) return;
    const dir = isToggleCurrentlyOn(target) ? 'off' : 'on';
    lastSquashSelector = squashIdentity(target);
    lastSquashAt = performance.now();
    lastSquashDirection = dir;
    triggerSquash(target, dir);
  }, true);

  document.addEventListener('change', (e) => {
    const inp = e.target;
    if (inp && inp.matches && inp.matches('input[type="checkbox"]')) {
      triggerSquash(inp, inp.checked ? 'on' : 'off');
    }
  }, true);
}

function replayPendingSquash() {
  if (!lastSquashSelector || performance.now() - lastSquashAt > 450) return;
  const selector = lastSquashSelector;
  const dir = lastSquashDirection;
  lastSquashSelector = null;
  const el = document.querySelector(selector);
  if (!el) return;
  // Defer one frame so freshly replaced innerHTML paints cleanly before frame 0 of the keyframe
  const isSwitch = el.classList.contains('squash-switch');
  if (isSwitch) {
    // Seed initial pre-toggle position class so thumb visibly flies from the old side to the new side
    el.classList.remove('is-squashing', 'is-squashing-off');
    el.classList.add(dir === 'on' ? 'is-squashing' : 'is-squashing-off');
    const prevTimer = squashTimers.get(el);
    if (prevTimer) clearTimeout(prevTimer);
    const clear = () => {
      el.classList.remove('is-squashing', 'is-squashing-off');
      const t = squashTimers.get(el);
      if (t) clearTimeout(t);
      squashTimers.delete(el);
    };
    squashTimers.set(el, setTimeout(clear, 480));
    el.addEventListener('animationend', (ev) => {
      if (ev.target?.classList?.contains('squash-thumb')) clear();
    }, { once: true });
  } else {
    requestAnimationFrame(() => {
      if (el.isConnected) triggerSquash(el, dir);
    });
  }
}

// ---------------------------------------------------------------------------
// 2. HOLD TO CONFIRM
// ---------------------------------------------------------------------------

/**
 * Wraps a button with press-and-hold confirmation mechanics.
 * Fires `onConfirm` only after the button is held continuously for `durationMs`.
 * Supports pointer (mouse/touch/pen) and keyboard (Space / Enter).
 */
export function attachHoldConfirm(btn, {
  durationMs = 900,
  onConfirm,
  onCompleteAudio,
  holdLabel = 'Keep holding…',
  variant = 'auto', // 'bar' | 'ring' | 'auto'
  tone = 'auto'     // 'danger' | 'amber' | 'auto'
} = {}) {
  if (!btn || btn.dataset.holdBound === '1') return;
  btn.dataset.holdBound = '1';

  const isCompact = variant === 'ring' || (variant === 'auto' && btn.classList.contains('btn-icon'));
  const resolvedTone = tone !== 'auto' ? tone : (
    btn.classList.contains('btn-danger') || btn.classList.contains('btn-icon-danger') ? 'danger' : 'amber'
  );

  btn.classList.add('hold-confirm', `hold-tone-${resolvedTone}`, isCompact ? 'hold-ring' : 'hold-bar');
  btn.style.setProperty('--hold-p', '0');

  // Preserve original button content for bar buttons so we can show crisp progress label
  let labelEl = null;
  let originalText = '';
  if (!isCompact) {
    const existing = btn.querySelector('.hold-label');
    if (existing) {
      labelEl = existing;
      originalText = existing.textContent || '';
    } else {
      originalText = btn.textContent?.trim() || '';
      // Only wrap pure-text buttons cleanly (keep icons intact via CSS overlay)
      if (!btn.querySelector('svg')) {
        labelEl = document.createElement('span');
        labelEl.className = 'hold-label';
        labelEl.textContent = originalText;
        btn.textContent = '';
        btn.appendChild(labelEl);
      }
    }
    if (!btn.title) btn.title = `Press and hold ${(durationMs / 1000).toFixed(1)}s to confirm`;
  } else {
    if (!btn.title) btn.title = `Press and hold ${(durationMs / 1000).toFixed(1)}s to remove`;
  }

  let raf = 0;
  let startAt = 0;
  let active = false;
  let completed = false;
  let pointerId = null;

  const setProgress = (p) => {
    const clamped = Math.max(0, Math.min(1, p));
    btn.style.setProperty('--hold-p', clamped.toFixed(4));
    btn.classList.toggle('hold-tense', clamped > 0.6 && clamped < 1);
    if (labelEl && active) {
      const rem = Math.max(0.1, ((1 - clamped) * durationMs) / 1000).toFixed(1);
      labelEl.textContent = clamped < 0.12 ? holdLabel : `Hold · ${rem}s`;
    }
  };

  const reset = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    active = false;
    pointerId = null;
    btn.classList.remove('is-holding', 'hold-tense');
    btn.style.setProperty('--hold-p', '0');
    if (labelEl) labelEl.textContent = originalText;
  };

  const tick = (now) => {
    if (!active) return;
    const elapsed = now - startAt;
    const p = elapsed / durationMs;
    if (p >= 1) {
      setProgress(1);
      active = false;
      completed = true;
      btn.classList.remove('is-holding', 'hold-tense');
      btn.classList.add('hold-done');
      if (labelEl) labelEl.textContent = 'Confirmed';
      if (typeof onCompleteAudio === 'function') onCompleteAudio();
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(24); } catch {}
      }
      setTimeout(() => {
        btn.classList.remove('hold-done');
        btn.style.setProperty('--hold-p', '0');
        if (labelEl) labelEl.textContent = originalText;
        completed = false;
        if (typeof onConfirm === 'function') onConfirm(btn);
      }, 140);
      return;
    }
    setProgress(p);
    raf = requestAnimationFrame(tick);
  };

  const begin = (pid = null) => {
    if (active || completed || btn.disabled) return;
    active = true;
    pointerId = pid;
    startAt = performance.now();
    btn.classList.add('is-holding');
    setProgress(0);
    raf = requestAnimationFrame(tick);
  };

  const cancel = () => {
    if (!active || completed) return;
    reset();
  };

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    try { btn.setPointerCapture?.(e.pointerId); } catch {}
    begin(e.pointerId);
  });
  btn.addEventListener('pointerup', (e) => {
    if (pointerId !== null && e.pointerId !== pointerId) return;
    cancel();
  });
  btn.addEventListener('pointercancel', cancel);
  btn.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !btn.hasPointerCapture?.(e.pointerId)) cancel();
  });
  btn.addEventListener('contextmenu', (e) => { if (active) e.preventDefault(); });

  // Keyboard accessibility: hold Space or Enter
  btn.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      begin(null);
    }
  });
  btn.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') cancel();
  });
  btn.addEventListener('blur', cancel);

  // Prevent instant click from bypassing hold
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

// ---------------------------------------------------------------------------
// 3. MAGNETIC BUTTON
// ---------------------------------------------------------------------------

const MAGNETIC_SELECTOR = [
  '.btn-magnetic',
  '[data-focus-todo]',
  '#btn-audit',
  '#btn-pact',
  '#btn-new-goal',
  '#btn-new-habit',
  '#sched-add-btn',
  '#bk-now',
  '.tasbih-orb',
  '#quick-todo .btn-primary[type="submit"]',
  '#quick-groc .btn-primary[type="submit"]'
].join(', ');

function bindMagneticButton(el) {
  if (!el || el.dataset.magBound === '1') return;
  el.dataset.magBound = '1';
  el.classList.add('is-magnetic');

  if (!FINE_POINTER() || REDUCED_MOTION()) return;

  const isOrb = el.classList.contains('tasbih-orb');
  const maxPull = isOrb ? 10 : 6;
  const strength = isOrb ? 0.28 : 0.26;

  let targetX = 0, targetY = 0;
  let curX = 0, curY = 0;
  let raf = 0;
  let hovering = false;

  const step = () => {
    if (!el.isConnected) { raf = 0; return; }
    const ease = hovering ? 0.22 : 0.16;
    curX += (targetX - curX) * ease;
    curY += (targetY - curY) * ease;

    if (!hovering && Math.abs(curX) < 0.06 && Math.abs(curY) < 0.06) {
      curX = 0; curY = 0;
      el.style.setProperty('--mag-x', '0px');
      el.style.setProperty('--mag-y', '0px');
      el.style.setProperty('--mag-glow-o', '0');
      el.classList.remove('mag-active');
      raf = 0;
      return;
    }

    el.style.setProperty('--mag-x', `${curX.toFixed(2)}px`);
    el.style.setProperty('--mag-y', `${curY.toFixed(2)}px`);
    raf = requestAnimationFrame(step);
  };

  const kick = () => {
    if (!raf) raf = requestAnimationFrame(step);
  };

  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    hovering = true;
    el.classList.add('mag-active');
    el.style.setProperty('--mag-glow-o', '1');
  });

  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = (e.clientX - cx) * strength;
    const dy = (e.clientY - cy) * strength;
    targetX = Math.max(-maxPull, Math.min(maxPull, dx));
    targetY = Math.max(-maxPull, Math.min(maxPull, dy));
    // Normalized radial glow position inside button
    const gx = ((e.clientX - r.left) / r.width) * 100;
    const gy = ((e.clientY - r.top) / r.height) * 100;
    el.style.setProperty('--mag-gx', `${gx.toFixed(1)}%`);
    el.style.setProperty('--mag-gy', `${gy.toFixed(1)}%`);
    kick();
  });

  const release = () => {
    hovering = false;
    targetX = 0;
    targetY = 0;
    el.style.setProperty('--mag-glow-o', '0');
    kick();
  };

  el.addEventListener('pointerleave', release);
  el.addEventListener('pointerdown', () => {
    targetX *= 0.45;
    targetY *= 0.45;
    kick();
  });
}

function initMagneticButtons(root = document) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll(MAGNETIC_SELECTOR).forEach(bindMagneticButton);
}

// ---------------------------------------------------------------------------
// 4. TAB PILL GLIDE (survives full innerHTML re-renders)
// ---------------------------------------------------------------------------

const GLIDE_GROUPS = [
  { key: 'rail', container: '.cmd-rail nav', item: '.rail-item', active: '.rail-item.active', variant: 'rail' },
  { key: 'dock', container: '.mobile-dock', item: '.dock-btn', active: '.dock-btn.active', variant: 'dock' },
  { key: 'subtab:tasks', container: '.subtab-bar:has([data-tasks-mode])', item: '.subtab-btn', active: '.subtab-btn.active', variant: 'underline' },
  { key: 'subtab:progress', container: '.subtab-bar:has([data-progress-mode])', item: '.subtab-btn', active: '.subtab-btn.active', variant: 'underline' },
  { key: 'subtab:body', container: '.subtab-bar:has([data-body-mode])', item: '.subtab-btn', active: '.subtab-btn.active', variant: 'underline' },
  { key: 'mode:goals', container: '.mode-bar:has([data-goals-view])', item: '.btn-mode', active: '.btn-mode.active', variant: 'solid' },
  { key: 'mode:sched', container: '.mode-bar:has([data-sched-view])', item: '.btn-mode', active: '.btn-mode.active', variant: 'solid' },
  { key: 'mode:anat-view', container: '.mode-bar:has([data-anat-view])', item: '.btn-mode', active: '.btn-mode.active', variant: 'solid' },
  { key: 'mode:anat-layer', container: '.mode-bar:has([data-anat-layer])', item: '.btn-mode', active: '.btn-mode.active', variant: 'solid' },
  { key: 'mode:hm-year', container: '.mode-bar:has([data-hm-year])', item: '.btn-mode', active: '.btn-mode.active', variant: 'solid' },
  { key: 'seg:todo-view', container: 'div:has(> [data-todo-view])', item: '[data-todo-view]', active: '[data-todo-view].font-medium', variant: 'surface' },
  { key: 'seg:groc-view', container: 'div:has(> [data-groc-view])', item: '[data-groc-view]', active: '[data-groc-view].font-medium', variant: 'surface' },
  { key: 'filter:todo', container: 'div:has(> [data-todo-filter])', item: '[data-todo-filter]', active: '[data-todo-filter].font-medium', variant: 'chip' },
  { key: 'filter:groc', container: 'div:has(> [data-groc-filter])', item: '[data-groc-filter]', active: '[data-groc-filter].font-medium', variant: 'chip' },
  { key: 'filter:goals-horizon', container: 'div:has(> [data-goals-horizon])', item: '[data-goals-horizon]', active: '[data-goals-horizon].font-semibold', variant: 'chip' }
];

const prevPillState = new Map(); // groupKey -> { left, top, width, height, id }

function measureLocalRect(container, item) {
  const cr = container.getBoundingClientRect();
  const ir = item.getBoundingClientRect();
  if (!cr.width && !cr.height) return null;
  if (!ir.width && !ir.height) return null;
  return {
    left: ir.left - cr.left + container.scrollLeft,
    top: ir.top - cr.top + container.scrollTop,
    width: ir.width,
    height: ir.height
  };
}

function itemKey(el) {
  return (
    el.dataset.tab ||
    el.dataset.tasksMode ||
    el.dataset.progressMode ||
    el.dataset.bodyMode ||
    el.dataset.goalsView ||
    el.dataset.schedView ||
    el.dataset.anatView ||
    el.dataset.anatLayer ||
    el.dataset.hmYear ||
    el.dataset.todoView ||
    el.dataset.grocView ||
    el.dataset.todoFilter ||
    el.dataset.grocFilter ||
    el.dataset.goalsHorizon ||
    el.textContent?.trim() ||
    ''
  );
}

function applyPillRect(pill, rect, variant) {
  if (variant === 'underline') {
    pill.style.width = `${rect.width}px`;
    pill.style.height = '2px';
    pill.style.transform = `translate3d(${rect.left}px, ${rect.top + rect.height - 2}px, 0)`;
  } else {
    pill.style.width = `${rect.width}px`;
    pill.style.height = `${rect.height}px`;
    pill.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
  }
}

export function snapshotActivePills() {
  if (typeof document === 'undefined') return;
  for (const g of GLIDE_GROUPS) {
    let container = null;
    try { container = document.querySelector(g.container); } catch { continue; }
    if (!container) continue;
    const active = container.querySelector(g.active);
    if (!active) continue;
    const rect = measureLocalRect(container, active);
    if (!rect) continue;
    prevPillState.set(g.key, { ...rect, id: itemKey(active) });
  }
}

function syncPillGlides() {
  if (typeof document === 'undefined') return;
  const reduced = REDUCED_MOTION();
  const pendingTransitions = [];
  const staticPillsToEnable = [];

  for (const g of GLIDE_GROUPS) {
    let container = null;
    try { container = document.querySelector(g.container); } catch { continue; }
    if (!container) continue;
    const active = container.querySelector(g.active);
    if (!active) continue;

    container.classList.add('glide-host', `glide-host--${g.variant}`);
    let pill = container.querySelector(':scope > .glide-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = `glide-pill glide-pill--${g.variant} no-anim`;
      pill.setAttribute('aria-hidden', 'true');
      container.prepend(pill);
    }

    const nextRect = measureLocalRect(container, active);
    if (!nextRect) continue;
    const nextId = itemKey(active);
    const prev = prevPillState.get(g.key);

    const moved = prev && (
      Math.abs(prev.left - nextRect.left) > 1 ||
      Math.abs(prev.top - nextRect.top) > 1 ||
      Math.abs(prev.width - nextRect.width) > 1 ||
      Math.abs(prev.height - nextRect.height) > 1
    );

    if (prev && moved && !reduced && prev.id !== nextId) {
      pill.classList.add('no-anim');
      applyPillRect(pill, prev, g.variant);
      pendingTransitions.push({ pill, nextRect, variant: g.variant });
    } else if (prev && moved && !reduced && Math.abs(prev.width - nextRect.width) > 2) {
      // Smoothly adapt when sidebar collapses/expands or window resizes
      pill.classList.remove('no-anim');
      applyPillRect(pill, nextRect, g.variant);
    } else {
      // Snap cleanly without animating from (0, 0) on mount or same-route re-render
      pill.classList.add('no-anim');
      applyPillRect(pill, nextRect, g.variant);
      staticPillsToEnable.push(pill);
    }

    prevPillState.set(g.key, { ...nextRect, id: nextId });
  }

  if (staticPillsToEnable.length || pendingTransitions.length) {
    // Single forced layout read commits all snapped coordinates before re-enabling transitions
    void document.body.offsetWidth;
    for (const pill of staticPillsToEnable) {
      if (pill.isConnected) pill.classList.remove('no-anim');
    }
  }

  if (pendingTransitions.length) {
    requestAnimationFrame(() => {
      for (const { pill, nextRect, variant } of pendingTransitions) {
        if (!pill.isConnected) continue;
        pill.classList.remove('no-anim');
        applyPillRect(pill, nextRect, variant);
      }
    });
  }
}

let resizeTimer = 0;
let resizeBound = false;
function ensureResizeListener() {
  if (resizeBound || typeof window === 'undefined') return;
  resizeBound = true;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => syncPillGlides(), 60);
  }, { passive: true });
}

// ---------------------------------------------------------------------------
// PUBLIC ORCHESTRATOR
// ---------------------------------------------------------------------------

/** Call immediately after every render() innerHTML update. */
export function syncInteractions(root = document) {
  ensureSquashListeners();
  ensureResizeListener();
  syncPillGlides();
  initMagneticButtons(root);
  replayPendingSquash();
}

export { initMagneticButtons, syncPillGlides };
