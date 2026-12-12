/* Shared, deterministic teaching debugger. No C++ evaluation or external dependencies. */
(function () {
  'use strict';
  const hex = (n, width = 2) => '0x' + n.toString(16).toUpperCase().padStart(width, '0');
  const bin = n => n.toString(2).padStart(8, '0');
  const memoryStart = () => ({ pc: 0, port: 0, x: null, area: 0 });
  function memoryStep(s) {
    const next = { ...s, pc: s.pc + 1 };
    switch (s.pc) {
      case 0: return { ...next, port: 0xAA, area: 0 };
      case 1: return { ...next, x: s.port, area: 1 };
      case 2: return { ...next, port: 0x55, area: 0 };
      case 3: return { ...next, x: 0xFF, area: 1 };
      case 4: return { ...next, port: s.x, area: 0 };
      default: return s;
    }
  }
  const enumRows = [
    { name: 'OFF', line: 1 }, { name: 'RUNNING', line: 2 },
    { name: 'ERROR', line: 3, explicit: 4 }, { name: 'READY', line: 4 }
  ];
  function cycleEnumerator(mode, excluded, backwards = false) {
    const start = enumRows.findIndex(e => e.name === mode);
    const direction = backwards ? -1 : 1;
    for (let distance = 1; distance <= enumRows.length; distance++) {
      const index = (start + direction * distance + enumRows.length) % enumRows.length;
      const entry = enumRows[index];
      if (!excluded.has(entry.line)) return entry.name;
    }
    return mode;
  }
  const switchRows = [
    { line: 10, label: 'OFF' }, { line: 11, value: 0 }, { line: 12, stop: true },
    { line: 13, label: 'RUNNING' }, { line: 14, value: 0xAA }, { line: 15, stop: true },
    { line: 16, label: 'ERROR' }, { line: 17, value: 0xFF }, { line: 18, stop: true },
    { line: 19, fallback: true }, { line: 20, value: 0x81 }, { line: 21, stop: true }
  ];
  function analyzeSwitch(excluded, mode) {
    const values = {}, errors = [], warnings = [];
    let next = 0;
    for (const e of enumRows) {
      if (excluded.has(e.line)) continue;
      if (e.explicit !== undefined) next = e.explicit;
      values[e.name] = next++;
    }
    if (!(mode in values)) errors.push({ line: 7, name: mode });
    const rows = switchRows.filter(r => !excluded.has(r.line));
    const entries = rows.filter(r => r.label || r.fallback);
    for (const r of entries) {
      if (r.label && !(r.label in values)) errors.push({ line: r.line, name: r.label });
    }
    const reachable = new Set();
    function pathFrom(entry) {
      if (!entry) return [];
      const path = [entry];
      for (const r of rows.slice(rows.indexOf(entry) + 1)) {
        if (r.label || r.fallback) continue;
        path.push(r);
        if (r.stop) break;
      }
      return path;
    }
    for (const entry of entries) for (const r of pathFrom(entry)) reachable.add(r.line);
    for (const r of rows) if (!r.label && !r.fallback && !reachable.has(r.line)) warnings.push(r.line);
    const entry = entries.find(r => r.label && r.label in values && values[r.label] === values[mode])
      || entries.find(r => r.fallback);
    return { values, errors, warnings, trace: [9, ...pathFrom(entry).map(r => r.line), 22, 23] };
  }
  function switchStep(s, analysis) {
    if (analysis.errors.length || s.pc >= analysis.trace.length - 1) return s;
    const row = switchRows.find(r => r.line === analysis.trace[s.pc]);
    return { pc: s.pc + 1, pattern: row?.value ?? s.pattern };
  }
  function functionState(pc) {
    return { pc, caller: pc < 4, callee: pc === 1 || pc === 2,
      sum: pc === 2, result: pc === 3 ? 30 : null };
  }
  // Pure transition functions are also used by the Node tests.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { memoryStart, memoryStep, analyzeSwitch, switchStep, functionState, cycleEnumerator };
    return;
  }

  const root = document.documentElement;
  const NS = 'http://www.w3.org/2000/svg';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scene = document.getElementById('scene');
  function el(parent, tag, attrs = {}, value) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (value !== undefined) node.textContent = value;
    parent.appendChild(node);
    return node;
  }
  function rect(parent, x, y, width, height, cls = '', rx = 6) {
    return el(parent, 'rect', { x, y, width, height, rx, class: cls });
  }
  function text(parent, x, y, value, cls = 'label', anchor = 'start') {
    return el(parent, 'text', { x, y, class: cls, 'text-anchor': anchor }, value);
  }
  function panel(parent, x, y, w, h, title) {
    rect(parent, x, y, w, h, 'diagram-surface', 12);
    text(parent, x + 20, y + 32, title, 'section-title');
  }
  function action(parent, x, y, w, h, label, fn, enabled = true, cls = 'diagram-click-bit') {
    const group = el(parent, 'g', { class: enabled ? cls : 'debug-disabled', role: 'button',
      'aria-label': label, 'aria-disabled': !enabled, tabindex: enabled ? 0 : -1 });
    rect(group, x, y, w, h, '', 5);
    if (enabled) {
      group.addEventListener('click', fn);
      group.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fn(event); }
      });
    }
    return group;
  }
  function button(parent, x, y, w, label, fn, enabled = true) {
    const g = action(parent, x, y, w, 44, label, fn, enabled);
    text(g, x + w / 2, y + 29, label, 'label-strong debug-no-hit', 'middle');
  }
  function heading(title) { text(scene, 40, 43, title, 'title'); }
  function codeText(parent, x, y, line, commented) {
    const indent = line.match(/^ */)[0].length;
    line = line.slice(indent);
    const t = text(parent, x + indent * 11.4, y, '', 'debug-code debug-no-hit');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    if (commented) { t.setAttribute('class', 'debug-code diagram-muted debug-no-hit'); t.textContent = '// ' + line; return; }
    const tokens = /\b(?:uint(?:8|16)_t|void|Mode|enum|switch|case|default|break|return|0x[\dA-Fa-f]+|0b[01]+|\d+)\b/g;
    let pos = 0;
    for (const m of line.matchAll(tokens)) {
      el(t, 'tspan', {}, line.slice(pos, m.index));
      el(t, 'tspan', { class: /^\d/.test(m[0]) ? 'debug-num' : 'debug-type' }, m[0]);
      pos = m.index + m[0].length;
    }
    el(t, 'tspan', {}, line.slice(pos));
    return t;
  }
  // Place the existing hover/focus target behind exactly the editable token.
  function codeTokenAction(parent, codeNode, top, rowH, token) {
    const g = action(parent, 0, top, 0, rowH, token.label, token.activate);
    g.setAttribute('data-focus', 'code-token-' + token.line);
    el(g, 'title', {}, token.label);
    parent.insertBefore(g, codeNode);
    const hit = g.querySelector('rect');
    function updateBounds() {
      if (!g.isConnected) return;
      const start = codeNode.getStartPositionOfChar(token.start).x;
      const end = codeNode.getEndPositionOfChar(token.start + token.length - 1).x;
      hit.setAttribute('x', start - 2);
      hit.setAttribute('width', end - start + 4);
    }
    updateBounds();
    // The local monospace font can become available after the first render.
    if (document.fonts?.status === 'loading') document.fonts.ready.then(updateBounds);
  }
  function code(parent, x, y, w, lines, current, options = {}) {
    const { rowH = 32, excluded = new Set(), editable = new Set(), toggle, errors = [], warnings = [], token } = options;
    panel(parent, x, y, w, 54 + lines.length * rowH, 'C++');
    lines.forEach((line, i) => {
      const top = y + 40 + i * rowH;
      const error = errors.some(e => e.line === i), warning = warnings.includes(i);
      if (current === i) rect(parent, x + 9, top, w - 18, rowH, 'debug-current');
      if (error || warning) rect(parent, x + 9, top, w - 18, rowH, error ? 'debug-error-bg' : 'debug-current');
      const g = editable.has(i) ? action(parent, x + 9, top, w - 18, rowH,
        `${i + 1}: ${excluded.has(i) ? 'Ein' : 'Aus'}kommentieren – ${line.trim()}`, event => toggle(i, event)) : parent;
      if (editable.has(i)) g.setAttribute('data-focus', `line-${i}`);
      text(g, x + 30, top + rowH * .72, String(i + 1), 'debug-line-number debug-no-hit', 'end');
      const codeNode = codeText(g, x + 45, top + rowH * .72, line, excluded.has(i));
      if (token?.line === i) codeTokenAction(g, codeNode, top, rowH, token);
      if (error || warning) text(g, x + w - 17, top + rowH * .72, error ? '×' : '!', error ? 'debug-error' : 'debug-warning', 'end');
    });
  }
  function history(initial) {
    let states = [initial];
    return { get state() { return states.at(-1); }, get canBack() { return states.length > 1; },
      push(s) { if (s !== states.at(-1)) states.push(s); }, back() { if (states.length > 1) states.pop(); },
      reset(s) { states = [s]; } };
  }
  function controls(parent, y, h, reset, step, done) {
    button(parent, 40, y, 150, '↺ Reset', reset);
    button(parent, 205, y, 150, '‹ Step', h.back, h.canBack);
    button(parent, 370, y, 150, 'Step ›', step, !done);
  }
  function restoreFocus(render, event) {
    const label = event?.currentTarget?.getAttribute('data-focus') || event?.currentTarget?.getAttribute('aria-label');
    render();
    if (event?.type === 'keydown' && label) {
      const target = Array.from(scene.querySelectorAll('[role="button"]')).find(n => (n.getAttribute('data-focus') || n.getAttribute('aria-label')) === label && n.getAttribute('aria-disabled') === 'false');
      target?.focus();
    }
  }
  function bits(parent, x, y, value, change, spacing = 26) {
    for (let b = 7; b >= 0; --b) {
      const left = x + (7 - b) * spacing;
      const g = change && value !== null ? action(parent, left, y - 22, spacing, 29, `Bit ${b} umschalten`, event => change(b, event)) : parent;
      text(g, left + spacing / 2, y, value === null ? '·' : (value >> b) & 1, 'debug-bit debug-no-hit', 'middle');
    }
  }
  function leds(parent, x, y, value) {
    for (let b = 7; b >= 0; --b) {
      const cx = x + (7 - b) * 47;
      rect(parent, cx - 18, y - 23, 36, 44, 'diagram-surface-white', 5);
      el(parent, 'circle', { cx, cy: y - 1, r: 12, class: value & (1 << b) ? 'debug-led-on' : 'debug-led-off' });
      text(parent, cx, y - 32, `PD${b}`, 'small mono', 'middle');
      text(parent, cx, y + 43, `D${b}`, 'small mono', 'middle');
    }
  }
  function animate(node, frames, duration = 550) {
    if (!reducedMotion.matches && node.animate) node.animate(frames, { duration, easing: 'ease-in-out' });
  }

  function memory() {
    const h = history(memoryStart());
    const lines = ['_SFR_MEM8(0x2B) = 0xAA;', 'uint8_t x = _SFR_MEM8(0x2B);',
      '_SFR_MEM8(0x2B) = 0x55;', 'x = 0xFF;', '_SFR_MEM8(0x2B) = x;'];
    let displayedArea = 0;
    function render(event, move = false, copy = null) {
      const s = h.state, oldArea = displayedArea;
      displayedArea = s.area;
      scene.replaceChildren(); heading('Speicheradressen und direkter Registerzugriff');
      code(scene, 40, 75, 540, lines, s.pc, { rowH: 38 });
      text(scene, 60, 350, 'Data Address Space · ATmega328P', 'section-title');
      const map = [{ y: 380, h: 34, addr: '0x0000', name: 'CPU Registers' },
        { y: 414, h: 48, addr: '0x0020', name: 'I/O Registers' },
        { y: 462, h: 48, addr: '0x0060', name: 'Extended I/O' },
        { y: 510, h: 103, addr: '0x0100', name: 'SRAM' }];
      for (const m of map) {
        rect(scene, 155, m.y, 345, m.h, 'diagram-surface-white', 0);
        text(scene, 60, m.y + 21, m.addr, 'small mono');
        text(scene, 170, m.y + 22, m.name, 'label');
      }
      rect(scene, 155, 510, 345, 8, 'debug-occupied', 0);
      rect(scene, 155, 605, 345, 8, 'debug-occupied', 0);
      text(scene, 60, 613, '0x08FF', 'small mono');
      const markerY = s.area === 0 ? 449 : 593;
      const marker = rect(scene, 155, markerY - 9, 345, 18, 'debug-window', 3);
      text(scene, 510, 452, 'PORTD', 'small mono');
      if (s.x !== null) text(scene, 510, 597, 'x', 'small mono');
      const chooseArea = area => event => { if (h.state.area !== area) { h.push({ ...h.state, area }); restoreFocus(() => render(null, true), event); } };
      action(scene, 155, 414, 345, 48, 'I/O Registers anzeigen', chooseArea(0));
      action(scene, 155, 510, 345, 103, 'SRAM anzeigen', chooseArea(1));
      if (copy !== null) {
        const token = text(scene, 330, markerY + 5, bin(copy), 'debug-bit diagram-bit-new', 'middle');
        animate(token, [{ transform: `translateY(${s.area === 1 ? -144 : 144}px)`, opacity: 1 }, { transform: 'translateY(0)', opacity: 0 }]);
        token.setAttribute('opacity', '0');
      }
      if (move && oldArea !== s.area) animate(marker, [{ transform: `translateY(${oldArea === 0 ? -144 : 144}px)` }, { transform: 'translateY(0)' }]);
      panel(scene, 600, 75, 640, 450, s.area === 0 ? 'I/O Registers' : 'SRAM');
      text(scene, 630, 137, 'Adresse', 'label-strong');
      text(scene, 910, 137, 'Inhalt (1 Byte)', 'label-strong', 'middle');
      text(scene, 1207, 137, 'Name', 'label-strong', 'end');
      const clipId = 'debug-memory-clip';
      const defs = el(scene, 'defs');
      const clip = el(defs, 'clipPath', { id: clipId });
      rect(clip, 615, 151, 610, 357, '', 0);
      const viewport = el(scene, 'g', { 'clip-path': `url(#${clipId})` });
      const offset = 370;
      const scroll = el(viewport, 'g', { transform: `translate(0 ${-s.area * offset})` });
      for (let area = 0; area < 2; area++) {
        const view = el(scroll, 'g', { 'aria-hidden': area !== s.area });
        for (let i = 0; i < 7; i++) {
          const address = (area === 0 ? 0x28 : 0x08F5) + i;
          const y = 155 + i * 49 + area * offset;
          const target = i === 3;
          const occupied = area === 1 && i > 3;
          const value = target ? (area === 0 ? s.port : s.x) : null;
          rect(view, 622, y, 596, 44, occupied ? 'debug-occupied' : target && value !== null ? 'diagram-result-highlight' : 'diagram-surface-white', 4);
          text(view, 637, y + 29, hex(address, 4), 'debug-code');
          if (target) {
            if (value !== null) bits(view, 815, y + 29, value, area === s.area ? (b, event) => {
              const key = area === 0 ? 'port' : 'x';
              h.push({ ...h.state, [key]: h.state[key] ^ (1 << b) }); restoreFocus(render, event);
            } : null, 25);
            text(view, 1200, y + 29, area === 0 ? 'PORTD' : value === null ? '' : 'x', 'label-strong mono', 'end');
          } else if (area === 0 || occupied) text(view, 915, y + 29, '…', 'debug-code diagram-muted', 'middle');
        }
      }
      // Animate the two abbreviated windows, not thousands of fictitious byte rows.
      if (move && oldArea !== s.area) animate(scroll, [{ transform: `translateY(${-oldArea * offset}px)` }, { transform: `translateY(${-s.area * offset}px)` }]);
      text(scene, 620, 562, 'Arduino UNO', 'label-strong');
      leds(scene, 853, 574, s.port);
      const reset = e => { h.reset(memoryStart()); restoreFocus(() => render(null, true), e); };
      const back = e => { h.back(); restoreFocus(() => render(null, true), e); };
      const step = e => {
        const before = h.state;
        h.push(memoryStep(before));
        restoreFocus(() => render(null, true, before.pc === 1 ? before.port : before.pc === 4 ? before.x : null), e);
      };
      controls(scene, 643, { back, canBack: h.canBack }, reset, step, s.pc >= lines.length);
      text(scene, 1240, 675, 'Vereinfachtes Speichermodell · nicht maßstabsgetreu', 'small diagram-muted', 'end');
    }
    render();
  }

  function switchDebugger() {
    const initial = () => ({ pc: 0, pattern: 0 });
    const h = history(initial());
    let excluded = new Set(), mode = 'OFF';
    const editable = new Set([...enumRows, ...switchRows].map(r => r.line));
    function render() {
      const a = analyzeSwitch(excluded, mode), s = h.state;
      scene.replaceChildren(); heading('enum und switch-case');
      const lines = ['enum Mode : uint8_t {', '    OFF,', '    RUNNING,', '    ERROR = 4,', '    READY,', '};', '',
        `Mode mode = ${mode};`, 'uint8_t pattern = 0;', 'switch (mode) {', '    case OFF:', '        pattern = 0x00;', '        break;',
        '    case RUNNING:', '        pattern = 0xAA;', '        break;', '    case ERROR:', '        pattern = 0xFF;', '        break;',
        '    default:', '        pattern = 0x81;', '        break;', '}'];
      const toggle = (line, event) => { if (excluded.has(line)) excluded.delete(line); else excluded.add(line); h.reset(initial()); restoreFocus(render, event); };
      const token = enumRows.some(e => !excluded.has(e.line)) ? {
        line: 7, start: 'Mode mode = '.length, length: mode.length,
        label: 'Klick: nächster Enumerator · Shift + Klick: vorheriger Enumerator',
        activate(event) {
          const next = cycleEnumerator(mode, excluded, event.shiftKey);
          if (next === mode) return;
          mode = next;
          h.reset(initial());
          restoreFocus(render, event);
        }
      } : undefined;
      code(scene, 40, 68, 640, lines, a.errors.length ? -1 : a.trace[s.pc],
        { rowH: 27, excluded, editable, toggle, errors: a.errors, warnings: a.warnings, token });
      panel(scene, 700, 68, 540, 244, 'Mode mode');
      for (const [i, e] of enumRows.entries()) {
        const y = 117 + i * 45, present = e.name in a.values;
        const g = el(scene, 'g', { opacity: present ? 1 : .35 });
        const cls = 'debug-code debug-no-hit' + (mode === e.name ? ' diagram-a debug-selected' : '');
        text(g, 736, y + 27, e.name, cls);
        text(g, 1202, y + 27, present ? String(a.values[e.name]) : '—', cls, 'end');
      }
      panel(scene, 700, 328, 540, 126, 'uint8_t pattern');
      text(scene, 725, 418, hex(s.pattern), 'code-strong');
      bits(scene, 900, 418, s.pattern, null, 36);
      panel(scene, 700, 470, 540, 272, 'Diagnostics');
      let y = 527;
      for (const e of a.errors) {
        text(scene, 720, y, `× Zeile ${e.line + 1}: '${e.name}'`, 'debug-error debug-code');
        text(scene, 745, y + 20, 'was not declared in this scope', 'small diagram-muted');
        y += 46;
      }
      if (a.warnings.length) {
        text(scene, 720, y, '! unreachable code', 'debug-warning label-strong');
        text(scene, 745, y + 21, `Zeilen: ${a.warnings.map(n => n + 1).join(', ')}`, 'small diagram-muted');
      } else if (!a.errors.length) text(scene, 720, y, '✓ No errors', 'label diagram-bit-new');
      controls(scene, 758, { back: e => { h.back(); restoreFocus(render, e); }, canBack: h.canBack },
        e => { h.reset(initial()); restoreFocus(render, e); },
        e => { h.push(switchStep(s, a)); restoreFocus(render, e); }, !!a.errors.length || s.pc >= a.trace.length - 1);
      button(scene, 1010, 758, 230, '↺ Code zurücksetzen', e => { excluded = new Set(); mode = 'OFF'; h.reset(initial()); restoreFocus(render, e); });
    }
    render();
  }

  function functionsDebugger() {
    const h = history(functionState(0));
    const lines = ['uint16_t add(uint8_t a, uint8_t b) {', '    uint16_t sum = a + b;', '    return sum;', '}', '',
      'void setup() {', '    uint16_t result = add(10, 20);', '}'];
    function scope(x, y, w, title, vars, active) {
      panel(scene, x, y, w, 166, title);
      const group = el(scene, 'g', { opacity: active ? 1 : .35 });
      vars.forEach(([name, value], i) => {
        text(group, x + 20, y + 69 + i * 33, name, 'debug-code');
        text(group, x + w - 20, y + 69 + i * 33, value === null ? '—' : value, 'debug-code', 'end');
      });
      if (!active) {
        el(scene, 'path', { d: `M${x + 12} ${y + 12} L${x + w - 12} ${y + 154} M${x + w - 12} ${y + 12} L${x + 12} ${y + 154}`, class: 'debug-scope-cross' });
      }
    }
    function render() {
      const s = h.state;
      scene.replaceChildren(); heading('Funktionen mit Parametern und Rückgabewerten');
      code(scene, 40, 75, 655, lines, [6, 1, 2, 7, -1][s.pc], { rowH: 39 });
      scope(720, 75, 520, 'setup()', [['result', s.result]], s.caller);
      scope(720, 295, 520, 'add()', [['a', s.callee ? 10 : null], ['b', s.callee ? 20 : null], ['sum', s.sum ? 30 : null]], s.callee);
      if (s.pc === 1 || s.pc === 3) {
        const down = s.pc === 1;
        const g = el(scene, 'g');
        el(g, 'path', { d: down ? 'M970 247 V286 l-7 -8 M970 286 l7 -8' : 'M970 286 V247 l-7 8 M970 247 l7 8', class: 'debug-flow' });
        text(g, 989, 274, down ? '10, 20' : 'return 30', 'debug-code diagram-bit-new');
        animate(g, [{ transform: `translateY(${down ? -13 : 13}px)`, opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], 350);
      }
      controls(scene, 480, { back: e => { h.back(); restoreFocus(render, e); }, canBack: h.canBack },
        e => { h.reset(functionState(0)); restoreFocus(render, e); },
        e => { if (s.pc < 4) h.push(functionState(s.pc + 1)); restoreFocus(render, e); }, s.pc >= 4);
    }
    render();
  }
  const demos = { memory, switch: switchDebugger, functions: functionsDebugger };
  demos[root.dataset.debugger]();
})();
