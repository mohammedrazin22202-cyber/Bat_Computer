// Power-user keyboard navigation chords (g+c/t/s/p/y/n/i/f, c=Clear Your Head).

export function createShortcutHandler({ isBlocked, navigate, focusClearHead }) {
  let chordPending = false;
  let chordTimer = null;

  return function handleKeydown(e) {
    if (isBlocked() || e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (typing) return;
    const k = e.key.toLowerCase();

    if (chordPending) {
      chordPending = false;
      clearTimeout(chordTimer);
      const routes = {
        c: ['overview'],
        t: ['tasks', 'tasks'],
        s: ['tasks', 'schedule'],
        k: ['tasks', 'calendar'],
        a: ['tasks', 'archive'],
        p: ['progress', 'habits'],
        g: ['progress', 'goals'],
        n: ['progress', 'notes'],
        i: ['progress', 'insights'],
        y: ['progress', 'year'],
        f: ['progress', 'finance'],
        j: ['journal'],
        l: ['groceries']
      };
      if (routes[k]) {
        e.preventDefault();
        navigate(...routes[k]);
      }
      return;
    }

    if (k === 'g') {
      chordPending = true;
      chordTimer = setTimeout(() => { chordPending = false; }, 1100);
      return;
    }
    if (k === 'c') {
      e.preventDefault();
      focusClearHead();
    }
  };
}
