import React, { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { useApp } from '../AppContext';
import {
  TYPE_TO_TAG, getPartSize, getPartLabel, getFallbackPinPos, KNOWN_PIN_OFFSETS,
  rotatePoint, parseCircuit, extractCircuitJson, computeBounds, fitTransform,
  routeWire, resolveWireColor, hashCode, estimateLabelSize, resolveLabelCollisions,
} from '../circuit';
import type { CircuitPart, CircuitConnection } from '../circuit';

// Import wokwi-elements — this registers all custom elements globally
import '@wokwi/elements';

interface ElementPin {
  name: string;
  x: number;
  y: number;
  signals?: string[];
}

// Remember (per file) which code hash each diagram was generated for, and
// which code versions we already auto-generated for. Module-level so the
// memory survives switching between code/simulation views — previously
// every visit to the simulation view fired a fresh AI request, and stale
// diagrams were indistinguishable from up-to-date ones.
const attemptedGenerations = new Set<string>();
const circuitCodeHashes = new Map<string, string>();

// ─── Wokwi part (custom element host) ─────────────────────────────────────────
const WokwiPart = React.memo(function WokwiPart({ part, onPinsLoaded }: {
  part: CircuitPart;
  onPinsLoaded?: (partId: string, partType: string, pins: ElementPin[]) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [localPins, setLocalPins] = useState<ElementPin[]>([]);
  // Depend on the serialized attrs, not object identity: parents rebuild
  // part objects freely, and this effect recreates the DOM element.
  const attrsKey = JSON.stringify(part.attrs || {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    container.innerHTML = '';

    const tagName = TYPE_TO_TAG[part.type];
    if (!tagName) {
      // Fallback: render a labeled box for unknown types
      const fallback = document.createElement('div');
      fallback.className = 'wokwi-fallback-part';
      fallback.textContent = getPartLabel(part.type);
      container.appendChild(fallback);
      setLocalPins([]);
      return;
    }

    const el = document.createElement(tagName) as any;
    try {
      Object.entries(JSON.parse(attrsKey)).forEach(([key, val]) => {
        el.setAttribute(key, String(val));
      });
    } catch { /* attrs already validated as an object upstream */ }
    container.appendChild(el);

    // Poll for pinInfo instead of a single 50ms shot: elements that are not
    // upgraded yet simply have no pinInfo, and a missed read previously
    // left every wire for that part attached to its center forever.
    (async () => {
      try { if (el.updateComplete) await el.updateComplete; } catch { /* noop */ }
      for (let attempt = 0; attempt < 25 && !cancelled; attempt++) {
        if (el.pinInfo && el.pinInfo.length) {
          setLocalPins(el.pinInfo);
          if (onPinsLoaded) onPinsLoaded(part.id, part.type, el.pinInfo);
          break;
        }
        await new Promise(r => setTimeout(r, 40));
      }
    })();

    return () => {
      cancelled = true;
      container.innerHTML = '';
    };
  }, [part.type, part.id, attrsKey, onPinsLoaded]);

  const x = part.left || 0;
  const y = part.top || 0;

  return (
    <div
      className="wokwi-part-container"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        transform: part.rotate ? `rotate(${part.rotate}deg)` : undefined,
      }}
    >
      <div ref={containerRef} className="wokwi-part-element" />
      <div className="wokwi-part-label">{part.id}</div>

      {/* Pin overlay points */}
      {localPins.map(pin => (
        <div
          key={pin.name}
          title={`${getPartLabel(part.type)} (${part.id}) - Pin: ${pin.name}`}
          className="wokwi-pin-point"
          style={{
            position: 'absolute',
            left: pin.x,
            top: pin.y,
            width: 8,
            height: 8,
            backgroundColor: '#00ff80',
            border: '2px solid rgba(0, 0, 0, 0.4)',
            borderRadius: '50%',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'auto',
            cursor: 'pointer',
            zIndex: 10,
            boxShadow: '0 0 6px rgba(0, 255, 128, 0.6)'
          }}
        />
      ))}
    </div>
  );
});

// ─── Wire renderer (SVG overlay) ─────────────────────────────────────────────
const WireOverlay = React.memo(function WireOverlay({ connections, parts, partMap, width, height, zoom }: {
  connections: CircuitConnection[];
  parts: CircuitPart[];
  partMap: Record<string, { cx: number; cy: number }>;
  width: number;
  height: number;
  zoom: number;
}) {
  const partById = useMemo(() => {
    const map: Record<string, CircuitPart> = {};
    parts.forEach(p => { map[p.id.toLowerCase()] = p; });
    return map;
  }, [parts]);

  const lowerMap = useMemo(() => {
    const map: Record<string, { cx: number; cy: number }> = {};
    Object.keys(partMap).forEach(k => { map[k.toLowerCase()] = partMap[k]; });
    return map;
  }, [partMap]);

  const findPin = useCallback((ref: string): { cx: number; cy: number } | undefined => {
    if (!ref || typeof ref !== 'string') return undefined;
    const lower = ref.toLowerCase();
    if (lowerMap[lower]) return lowerMap[lower];

    const colonIdx = ref.indexOf(':');
    const partId = colonIdx >= 0 ? ref.slice(0, colonIdx) : ref;
    const pinName = colonIdx >= 0 ? ref.slice(colonIdx + 1) : '';
    const partKey = partId.toLowerCase();

    if (pinName) {
      // "esp:GND" → "esp:GND.1", "esp:GND.2" → "esp:GND", pins like "D5" ↔ "5"
      const candidates = [
        `${partKey}:${pinName}`,
        `${partKey}:${pinName}.1`,
        `${partKey}:${pinName}.2`,
        `${partKey}:${pinName.split('.')[0]}`,
        `${partKey}:${pinName.replace(/^\D+/, '')}`,
        `${partKey}:D${pinName}`,
      ];
      for (const cand of candidates) {
        const hit = lowerMap[cand.toLowerCase()];
        if (hit) return hit;
      }
      // Any numbered variant of the same pin ("GND" → "GND.3")
      const fuzzyKey = Object.keys(lowerMap).find(k => k.startsWith(`${partKey}:${pinName.toLowerCase()}.`));
      if (fuzzyKey) return lowerMap[fuzzyKey];
    }

    // Fall back to the component center
    if (lowerMap[partKey]) return lowerMap[partKey];
    const part = partById[partKey];
    if (part) {
      const size = getPartSize(part.type);
      return { cx: (part.left || 0) + size.w / 2, cy: (part.top || 0) + size.h / 2 };
    }
    return undefined;
  }, [lowerMap, partById]);

  // Stagger counts per endpoint pin so parallel wires fan out near the
  // parts (routeWire caps the effect) instead of every wire detouring
  // further than the previous one based on its global index.
  const pinUseCounts = new Map<string, number>();

  // Label size grows slightly as the user zooms out so text stays legible
  // at fit-to-view scales instead of shrinking to ~5px on screen.
  const fontSize = Math.min(13, Math.max(9, 9 / Math.max(zoom, 0.2)));

  const wires: Array<{
    path: string;
    a: { cx: number; cy: number };
    b: { cx: number; cy: number };
    color: string;
    text: string;
    label: { x: number; y: number };
    labelW: number;
    labelH: number;
  }> = [];

  connections.forEach((conn, i) => {
    const { from, to, color } = conn;
    const a = findPin(from);
    const b = findPin(to);
    if (!a || !b) return;

    const fromKey = from.toLowerCase();
    const toKey = to.toLowerCase();
    const stagger = Math.max(pinUseCounts.get(fromKey) || 0, pinUseCounts.get(toKey) || 0);
    pinUseCounts.set(fromKey, (pinUseCounts.get(fromKey) || 0) + 1);
    pinUseCounts.set(toKey, (pinUseCounts.get(toKey) || 0) + 1);

    const partA = partById[from.split(':')[0].toLowerCase()];
    const partB = partById[to.split(':')[0].toLowerCase()];
    const centerOf = (p: CircuitPart | undefined, pin: { cx: number; cy: number }) => {
      if (!p) return { x: pin.cx, y: pin.cy };
      const s = getPartSize(p.type);
      return { x: (p.left || 0) + s.w / 2, y: (p.top || 0) + s.h / 2 };
    };

    const text = `${from} → ${to}`;
    const est = estimateLabelSize(text, fontSize);
    const { path, label } = routeWire(
      { x: a.cx, y: a.cy },
      { x: b.cx, y: b.cy },
      centerOf(partA, a),
      centerOf(partB, b),
      stagger,
      est.w,
      fontSize,
    );
    wires.push({ path, a, b, color: resolveWireColor(color, i), text, label, labelW: est.w, labelH: est.h });
  });

  // Spread colliding labels apart before painting anything.
  const resolvedLabels = resolveLabelCollisions(wires.map(w => ({ x: w.label.x, y: w.label.y, w: w.labelW, h: w.labelH })));

  return (
    <svg
      className="wokwi-wire-overlay"
      style={{
        pointerEvents: 'none',
        position: 'absolute',
        top: 0, left: 0,
        width: `${width}px`,
        height: `${height}px`,
        overflow: 'visible',
        zIndex: 5,
      }}
    >
      {/* Pass 1: every wire path + endpoints */}
      {wires.map((w, i) => (
        <g key={`wire-${i}`}>
          <path d={w.path} stroke="rgba(0,0,0,0.4)" strokeWidth={5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <path d={w.path} stroke={w.color} strokeWidth={2.5} fill="none" strokeOpacity={0.95} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={w.a.cx} cy={w.a.cy} r={4} fill={w.color} stroke="#000" strokeWidth={1} opacity={0.9} />
          <circle cx={w.b.cx} cy={w.b.cy} r={4} fill={w.color} stroke="#000" strokeWidth={1} opacity={0.9} />
        </g>
      ))}
      {/* Pass 2: labels on top, each with a dark halo so no wire can strike
          through the text, at collision-resolved positions */}
      {wires.map((w, i) => {
        const lx = resolvedLabels[i].x;
        const ly = resolvedLabels[i].y;
        return (
          <g key={`label-${i}`}>
            <rect
              x={lx - w.labelW / 2}
              y={ly - w.labelH / 2}
              width={w.labelW}
              height={w.labelH}
              rx={3}
              fill="#0f1729"
              fillOpacity={0.88}
              stroke={w.color}
              strokeOpacity={0.3}
            />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="central"
              fill={w.color}
              fontSize={fontSize}
              fontFamily="monospace"
              fontWeight="bold"
            >
              {w.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
});
// ─── Main SimulationView ─────────────────────────────────────────────────────
export default function SimulationView() {
  const { circuitJson, editorCode, selectedBoard, setCircuitJson, activeFileId } = useApp();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [partPins, setPartPins] = useState<Record<string, { type: string; pins: ElementPin[] }>>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const draggingRef = useRef(false);
  const generatingRef = useRef(false);
  const fittedForRef = useRef<string | null>(null);
  const pinSigRef = useRef<Record<string, string>>({});

  const handlePinsLoaded = useCallback((partId: string, partType: string, pins: ElementPin[]) => {
    const sig = `${partType}|${pins.map(p => `${p.name}:${p.x},${p.y}`).join(';')}`;
    if (pinSigRef.current[partId] === sig) return; // avoid re-render storms
    pinSigRef.current[partId] = sig;
    setPartPins(prev => ({ ...prev, [partId]: { type: partType, pins } }));
  }, []);

  const handleGenerate = useCallback(async () => {
    if (generatingRef.current) return;
    generatingRef.current = true;
    const codeAtStart = editorCode;
    const fileAtStart = activeFileId;
    setGenError(null);
    setIsGenerating(true);
    try {
      const response = await window.electronAPI.aiGenerateCircuit({
        code: codeAtStart,
        board: selectedBoard.name,
      });
      let extracted = extractCircuitJson(response);
      if (!extracted && response.includes('{')) {
        // Standalone generator may return bare JSON without the fence
        const start = response.indexOf('{');
        const end = response.lastIndexOf('}');
        if (end > start) extracted = response.slice(start, end + 1);
      }
      if (extracted) {
        setCircuitJson(extracted);
        if (fileAtStart) circuitCodeHashes.set(fileAtStart, hashCode(codeAtStart));
      } else if (response.includes('UNSUPPORTED')) {
        setCircuitJson('UNSUPPORTED');
      } else {
        setGenError('The AI response did not contain a usable circuit. Use “Refresh Diagram” to try again.');
      }
    } catch (e) {
      console.error(e);
      setGenError('Circuit generation failed — check your connection / API keys, then try Refresh.');
    }
    generatingRef.current = false;
    setIsGenerating(false);
  }, [editorCode, selectedBoard.name, setCircuitJson, activeFileId]);

  // Auto-generate at most once per (file, code version), remembered across
  // view switches so reopening the simulation tab doesn't re-bill the API.
  useEffect(() => {
    if (circuitJson || !editorCode.trim() || generatingRef.current) return;
    const key = `${activeFileId}:${hashCode(editorCode)}`;
    if (attemptedGenerations.has(key)) return;
    attemptedGenerations.add(key);
    handleGenerate();
  }, [circuitJson, editorCode, activeFileId, handleGenerate]);

  const parsed = useMemo(() => parseCircuit(circuitJson), [circuitJson]);
  const { parts, connections, issues, parseError, unsupported } = parsed;
  const bounds = useMemo(() => computeBounds(parts), [parts]);

  const isStale = !!(
    activeFileId &&
    circuitJson &&
    circuitCodeHashes.get(activeFileId) &&
    circuitCodeHashes.get(activeFileId) !== hashCode(editorCode)
  );

  const fitToView = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const t = fitTransform(bounds, el.clientWidth, el.clientHeight);
    setZoom(t.zoom);
    setPan({ x: t.panX, y: t.panY });
  }, [bounds]);

  // Frame a newly generated/loaded diagram instead of leaving it at 100%
  // zoom anchored to the top-left corner.
  useEffect(() => {
    if (circuitJson && parts.length > 0 && fittedForRef.current !== circuitJson) {
      fittedForRef.current = circuitJson;
      fitToView();
    }
  }, [circuitJson, parts.length, fitToView]);

  // Pin positions: live pinInfo wins, known-offset fallbacks fill any gaps
  // (and cover the first paint before elements upgrade). Both are rotated
  // around the part center so rotated parts keep correct wire endpoints —
  // the fallback path previously ignored rotation entirely.
  const partCenters = useMemo(() => {
    const m: Record<string, { cx: number; cy: number }> = {};
    parts.forEach(p => {
      const size = getPartSize(p.type);
      const partLeft = p.left || 0;
      const partTop = p.top || 0;
      const centerX = partLeft + size.w / 2;
      const centerY = partTop + size.h / 2;
      const rotate = p.rotate || 0;

      m[p.id] = { cx: centerX, cy: centerY };

      const offsets = KNOWN_PIN_OFFSETS[p.type];
      if (offsets) {
        Object.keys(offsets).forEach(pinName => {
          const pos = getFallbackPinPos(p.type, pinName, partLeft, partTop);
          if (pos) {
            const r = rotatePoint(pos.cx, pos.cy, centerX, centerY, rotate);
            m[`${p.id}:${pinName}`] = { cx: r.x, cy: r.y };
          }
        });
      }

      const entry = partPins[p.id];
      if (entry && entry.type === p.type && entry.pins.length > 0) {
        entry.pins.forEach(pin => {
          const relX = pin.x - size.w / 2;
          const relY = pin.y - size.h / 2;
          const rad = (rotate * Math.PI) / 180;
          const rotX = relX * Math.cos(rad) - relY * Math.sin(rad);
          const rotY = relX * Math.sin(rad) + relY * Math.cos(rad);
          m[`${p.id}:${pin.name}`] = { cx: centerX + rotX, cy: centerY + rotY };
        });
      }
    });
    return m;
  }, [parts, partPins]);

  const zoomAt = useCallback((clientX: number, clientY: number, nextZoom: number) => {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const clamped = Math.min(3, Math.max(0.2, nextZoom));
    // Keep the canvas point under the cursor stationary (zoom-to-cursor)
    setPan({
      x: mx - (mx - pan.x) * (clamped / zoom),
      y: my - (my - pan.y) * (clamped / zoom),
    });
    setZoom(clamped);
  }, [pan, zoom]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    // Don't steal drags that start on a component — pushbuttons,
    // potentiometers and friends are meant to be interacted with.
    if ((e.target as HTMLElement).closest('.wokwi-part-container')) return;
    draggingRef.current = true;
    setIsDragging(true);
    dragStart.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
  }, [pan]);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!draggingRef.current) return;
    setPan({
      x: dragStart.current.px + (e.clientX - dragStart.current.mx),
      y: dragStart.current.py + (e.clientY - dragStart.current.my),
    });
  }, []);

  const onMouseUp = useCallback(() => {
    draggingRef.current = false;
    setIsDragging(false);
  }, []);

  const onWheel = useCallback((e: React.WheelEvent) => {
    zoomAt(e.clientX, e.clientY, zoom - e.deltaY * 0.001 * zoom);
  }, [zoom, zoomAt]);

  const zoomByStep = useCallback((delta: number) => {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, zoom + delta);
  }, [zoom, zoomAt]);

  if (!circuitJson || parts.length === 0) {
    return (
      <div className="simulation-container empty">
        <div className="sim-empty-icon text-error">
          {isGenerating ? <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3, borderTopColor: 'currentColor' }} /> : (
            <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          )}
        </div>

        {unsupported ? (
          <>
            <h3>Simulation Not Supported</h3>
            <p>I'm sorry, but simulation is not supported for the <strong>{selectedBoard.name}</strong> board yet. Please build and run this directly on the hardware.</p>
          </>
        ) : parseError ? (
          <>
            <h3>Circuit Could Not Be Read</h3>
            <p style={{ maxWidth: 440 }}>{parseError}</p>
            {genError && <p style={{ maxWidth: 440 }}>{genError}</p>}
          </>
        ) : (
          <>
            <h3>{isGenerating ? "Generating Circuit..." : "No Circuit Diagram"}</h3>
            <p>Ask the AI to generate a circuit and it will appear here with Wokwi visuals.</p>
            {genError && <p style={{ maxWidth: 440 }}>{genError}</p>}
          </>
        )}

        {!isGenerating && !unsupported && (
          <button
            onClick={handleGenerate}
            style={{ marginTop: 16, background: 'var(--accent-color)', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit', fontWeight: '500' }}
          >
            {parseError ? 'Regenerate Diagram' : 'Generate Diagram from Code'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="simulation-container">
      <div className="sim-info-bar">
        <span>🔌 {parts.length} component{parts.length !== 1 ? 's' : ''}</span>
        <span>⟵ {connections.length} wire{connections.length !== 1 ? 's' : ''}</span>
        <button
          onClick={handleGenerate}
          disabled={isGenerating}
          style={{ marginLeft: 16, border: 'none', background: 'transparent', color: 'var(--accent-color)', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}
        >
          {isGenerating ? <div className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} /> : "↻"}
          {isGenerating ? "Generating..." : "Refresh Diagram"}
        </button>
        {isStale && (
          <span className="sim-stale-badge" title="The code changed after this diagram was generated">
            ⚠ Code changed — diagram may be out of date
          </span>
        )}
        {genError && <span className="sim-gen-error">{genError}</span>}
        {issues.length > 0 && (
          <button
            className="sim-issues-toggle"
            onClick={() => setShowIssues(v => !v)}
            title={issues.map(i => i.message).join('\n')}
          >
            ⚠ {issues.length} issue{issues.length !== 1 ? 's' : ''}
          </button>
        )}
        <span style={{ color: 'var(--text-muted)', marginLeft: 'auto', fontSize: 11 }}>
          Drag empty space to pan · Scroll to zoom · Double-click to fit
        </span>
      </div>

      {showIssues && issues.length > 0 && (
        <div className="sim-issues">
          <ul>
            {issues.map((issue, i) => (
              <li key={i}>{issue.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div
        className="circuit-diagram-wrap"
        ref={wrapRef}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        onWheel={onWheel}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('.wokwi-part-container')) return;
          fitToView();
        }}
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      >
        <div
          className="circuit-canvas"
          style={{
            width: bounds.width,
            height: bounds.height,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
        >
          {/* Parts (render first so wires draw on top) */}
          {parts.map(part => (
            <WokwiPart key={part.id} part={part} onPinsLoaded={handlePinsLoaded} />
          ))}

          {/* Wire overlay (rendered after parts so it's on top) */}
          <WireOverlay connections={connections} parts={parts} partMap={partCenters} width={bounds.width} height={bounds.height} zoom={zoom} />
        </div>
      </div>

      {/* Zoom controls */}
      <div className="circuit-zoom-controls">
        <button onClick={() => zoomByStep(0.2)} title="Zoom in">+</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button onClick={() => zoomByStep(-0.2)} title="Zoom out">−</button>
        <button onClick={fitToView} title="Fit diagram to view">⤢</button>
      </div>
    </div>
  );
}
