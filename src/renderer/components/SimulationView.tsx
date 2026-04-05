import React, { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { useApp } from '../AppContext';

// Import wokwi-elements — this registers all custom elements globally
import '@wokwi/elements';

interface Part {
  id: string;
  type: string;
  top?: number;
  left?: number;
  rotate?: number;
  attrs?: Record<string, string>;
}

type Connection = [string, string, string, unknown[]];

// ─── Map wokwi part types to their custom element tag names ──────────────────
const TYPE_TO_TAG: Record<string, string> = {
  'wokwi-arduino-uno':       'wokwi-arduino-uno',
  'wokwi-arduino-mega':      'wokwi-arduino-mega',
  'wokwi-arduino-nano':      'wokwi-arduino-nano',
  'wokwi-esp32-devkit-v1':   'wokwi-esp32-devkit-v1',
  'wokwi-led':               'wokwi-led',
  'wokwi-rgb-led':           'wokwi-rgb-led',
  'wokwi-neopixel':          'wokwi-neopixel',
  'wokwi-resistor':          'wokwi-resistor',
  'wokwi-pushbutton':        'wokwi-pushbutton',
  'wokwi-buzzer':            'wokwi-buzzer',
  'wokwi-servo':             'wokwi-servo',
  'wokwi-lcd1602':           'wokwi-lcd1602',
  'wokwi-lcd2004':           'wokwi-lcd2004',
  'wokwi-7segment':          'wokwi-7segment',
  'wokwi-dht22':             'wokwi-dht22',
  'wokwi-hc-sr04':           'wokwi-hc-sr04',
  'wokwi-potentiometer':     'wokwi-potentiometer',
  'wokwi-ir-receiver':       'wokwi-ir-receiver',
  'wokwi-ir-remote':         'wokwi-ir-remote',
  'wokwi-led-bar-graph':     'wokwi-led-bar-graph',
  'wokwi-dip-switch-8':      'wokwi-dip-switch-8',
  'wokwi-membrane-keypad':   'wokwi-membrane-keypad',
  'wokwi-ds1307':            'wokwi-ds1307',
  'wokwi-stepper-motor':     'wokwi-biaxial-stepper',
  'wokwi-pir-motion-sensor': 'wokwi-pir-motion-sensor',
  'wokwi-photoresistor':     'wokwi-photoresistor-sensor',
  'wokwi-slide-potentiometer': 'wokwi-slide-potentiometer',
  'wokwi-rotary-dialer':     'wokwi-rotary-dialer',
  'wokwi-neopixel-matrix':   'wokwi-neopixel-matrix',
  'wokwi-led-ring':          'wokwi-led-ring',
};

// Rough bounding box estimates for layout
const PART_SIZE: Record<string, { w: number; h: number }> = {
  'wokwi-arduino-uno':  { w: 280, h: 200 },
  'wokwi-arduino-mega': { w: 340, h: 200 },
  'wokwi-arduino-nano': { w: 200, h: 100 },
  'wokwi-esp32-devkit-v1': { w: 200, h: 130 },
  'wokwi-led':          { w: 40,  h: 60  },
  'wokwi-rgb-led':      { w: 50,  h: 60  },
  'wokwi-resistor':     { w: 100, h: 30  },
  'wokwi-pushbutton':   { w: 60,  h: 60  },
  'wokwi-buzzer':       { w: 60,  h: 60  },
  'wokwi-servo':        { w: 120, h: 60  },
  'wokwi-lcd1602':      { w: 300, h: 120 },
  'wokwi-lcd2004':      { w: 340, h: 140 },
  'wokwi-dht22':        { w: 60,  h: 80  },
  'wokwi-hc-sr04':      { w: 140, h: 80  },
  'wokwi-potentiometer':{ w: 80,  h: 80  },
  'wokwi-7segment':     { w: 80,  h: 100 },
  'wokwi-neopixel':     { w: 40,  h: 40  },
};

const DEFAULT_SIZE = { w: 100, h: 60 };

function getPartSize(type: string) {
  return PART_SIZE[type] || DEFAULT_SIZE;
}

function getPartLabel(type: string): string {
  return type.replace('wokwi-', '').replace(/-/g, ' ');
}

/** Auto-layout parts if all have zero coords */
function computeLayout(parts: Part[]): Part[] {
  const allZero = parts.every(p => (!p.top || p.top === 0) && (!p.left || p.left === 0));
  if (!allZero) return parts;

  // Place the first part (usually a board) at top-left, rest flow to its right and wrap
  const cols = 4;
  const gap = 40;
  return parts.map((p, i) => {
    const size = getPartSize(p.type);
    return {
      ...p,
      left: (i % cols) * (size.w + gap) + 40,
      top:  Math.floor(i / cols) * (200 + gap) + 40,
    };
  });
}

interface ElementPin {
  name: string;
  x: number;
  y: number;
  signals?: string[];
}

function WokwiPart({ part, onPinsLoaded }: { part: Part, onPinsLoaded?: (partId: string, pins: ElementPin[]) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [localPins, setLocalPins] = useState<ElementPin[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;

    // Clear previous content
    containerRef.current.innerHTML = '';

    const tagName = TYPE_TO_TAG[part.type];
    if (!tagName) {
      // Fallback: render a labeled box for unknown types
      const fallback = document.createElement('div');
      fallback.className = 'wokwi-fallback-part';
      fallback.textContent = getPartLabel(part.type);
      containerRef.current.appendChild(fallback);
      return;
    }

    const el = document.createElement(tagName) as any;

    // Apply attributes from the circuit JSON
    if (part.attrs) {
      Object.entries(part.attrs).forEach(([key, val]) => {
        el.setAttribute(key, val);
      });
    }

    containerRef.current.appendChild(el);

    // After appending, try to load pin logic
    Promise.resolve().then(async () => {
      // Give the lit element time to initialize
      if (el.updateComplete) await el.updateComplete;
      
      setTimeout(() => {
        if (el.pinInfo) {
          setLocalPins(el.pinInfo);
          if (onPinsLoaded) onPinsLoaded(part.id, el.pinInfo);
        }
      }, 50);
    });

  }, [part.type, part.id, part.attrs, onPinsLoaded]);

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
            cursor: 'crosshair',
            zIndex: 10,
            boxShadow: '0 0 6px rgba(0, 255, 128, 0.6)'
          }}
        />
      ))}
    </div>
  );
}

// ─── Wire renderer (SVG overlay) ─────────────────────────────────────────────
function WireOverlay({ connections, partMap }: {
  connections: Connection[];
  partMap: Record<string, { cx: number; cy: number }>;
}) {
  return (
    <svg className="wokwi-wire-overlay" style={{ pointerEvents: 'none' }}>
      {connections.map(([from, to, color], i) => {
        // format could be partId:pinId (e.g. "esp:TX0")
        const a = partMap[from];
        const b = partMap[to];
        if (!a || !b) return null;

        const wireColor = color === 'black' ? '#555' : (color || '#aaa');
        
        // draw cubic bezier curve with some slack
        const dx = Math.abs(a.cx - b.cx);
        const slack = Math.max(40, dx * 0.4);
        const controlAx = a.cx;
        const controlAy = a.cy + slack;
        const controlBx = b.cx;
        const controlBy = b.cy + slack;

        return (
          <path
            key={i}
            d={`M${a.cx},${a.cy} C${controlAx},${controlAy} ${controlBx},${controlBy} ${b.cx},${b.cy}`}
            stroke={wireColor}
            strokeWidth={4}
            fill="none"
            strokeOpacity={0.9}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}

// ─── Main SimulationView ─────────────────────────────────────────────────────
export default function SimulationView() {
  const { circuitJson, editorCode, selectedBoard, setCircuitJson } = useApp();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isGenerating, setIsGenerating] = useState(false);
  const [partPins, setPartPins] = useState<Record<string, ElementPin[]>>({});
  const isDragging = useRef(false);
  const dragStart = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const hasAttemptedGen = useRef(false);

  const handlePinsLoaded = useCallback((partId: string, pins: ElementPin[]) => {
    setPartPins(prev => ({ ...prev, [partId]: pins }));
  }, []);

  const handleGenerate = useCallback(async () => {
    setIsGenerating(true);
    try {
      const response = await window.electronAPI.aiGenerateCircuit({
        code: editorCode,
        board: selectedBoard.name,
      });
      const match = response.match(/```circuit\n([\s\S]*?)```/);
      if (match) {
        setCircuitJson(match[1].trim());
      } else if (response.includes('{')) {
        const jsonStart = response.indexOf('{');
        const jsonEnd = response.lastIndexOf('}');
        setCircuitJson(response.slice(jsonStart, jsonEnd + 1));
      } else if (response.includes('UNSUPPORTED')) {
        setCircuitJson('UNSUPPORTED');
      }
    } catch (e) {
      console.error(e);
    }
    setIsGenerating(false);
  }, [editorCode, selectedBoard.name, setCircuitJson]);

  useEffect(() => {
    hasAttemptedGen.current = false;
  }, [editorCode, circuitJson]);

  useEffect(() => {
    if (!circuitJson && editorCode.trim().length > 0 && !hasAttemptedGen.current && !isGenerating) {
      hasAttemptedGen.current = true;
      handleGenerate();
    }
  }, [circuitJson, editorCode, handleGenerate, isGenerating]);

  const { parts, connections } = useMemo(() => {
    if (!circuitJson) return { parts: [] as Part[], connections: [] as Connection[] };
    try {
      const j = JSON.parse(circuitJson);
      return {
        parts: computeLayout((j.parts || []) as Part[]),
        connections: (j.connections || []) as Connection[],
      };
    } catch {
      return { parts: [] as Part[], connections: [] as Connection[] };
    }
  }, [circuitJson]);

  const partCenters = useMemo(() => {
    const m: Record<string, { cx: number; cy: number }> = {};
    parts.forEach(p => {
      const size = getPartSize(p.type);
      const centerX = (p.left || 0) + size.w / 2;
      const centerY = (p.top || 0) + size.h / 2;
      const rotate = p.rotate || 0;
      const rad = (rotate * Math.PI) / 180;
      
      // Fallback: component center if pin name is omitted or missing
      m[p.id] = { cx: centerX, cy: centerY };

      const pins = partPins[p.id];
      if (pins) {
        pins.forEach(pin => {
          // coordinate relative to center to apply rotation
          const relX = pin.x - size.w / 2;
          const relY = pin.y - size.h / 2;
          
          const rotX = relX * Math.cos(rad) - relY * Math.sin(rad);
          const rotY = relX * Math.sin(rad) + relY * Math.cos(rad);
          
          m[`${p.id}:${pin.name}`] = {
            cx: centerX + rotX,
            cy: centerY + rotY
          };
        });
      }
    });
    return m;
  }, [parts, partPins]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging.current = true;
    dragStart.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
  }, [pan]);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging.current) return;
    setPan({
      x: dragStart.current.px + (e.clientX - dragStart.current.mx),
      y: dragStart.current.py + (e.clientY - dragStart.current.my),
    });
  }, []);

  const onMouseUp = useCallback(() => { isDragging.current = false; }, []);

  const onWheel = useCallback((e: React.WheelEvent) => {
    setZoom(z => Math.min(3, Math.max(0.2, z - e.deltaY * 0.001)));
  }, []);

  if (!circuitJson || parts.length === 0) {
    return (
      <div className="simulation-container empty">
        <div className="sim-empty-icon text-error">
          {isGenerating ? <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3, borderTopColor: 'currentColor' }} /> : (
            <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
            </svg>
          )}
        </div>
        
        {circuitJson === 'UNSUPPORTED' ? (
          <>
            <h3>Simulation Not Supported</h3>
            <p>I'm sorry, but simulation is not supported for the <strong>{selectedBoard.name}</strong> board yet. Please build and run this directly on the hardware.</p>
          </>
        ) : (
          <>
            <h3>{isGenerating ? "Generating Circuit..." : "No Circuit Diagram"}</h3>
            <p>Ask the AI to generate a circuit and it will appear here with Wokwi visuals.</p>
          </>
        )}

        {!isGenerating && circuitJson !== 'UNSUPPORTED' && (
          <button
            onClick={handleGenerate}
            style={{ marginTop: 16, background: 'var(--accent-color)', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit', fontWeight: '500' }}
          >
            Generate Diagram from Code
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
        <span style={{ color: 'var(--text-muted)', marginLeft: 'auto', fontSize: 11 }}>
          Drag to pan · Scroll to zoom
        </span>
      </div>

      <div
        className="circuit-diagram-wrap"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        onWheel={onWheel}
        style={{ cursor: isDragging.current ? 'grabbing' : 'grab' }}
      >
        <div
          className="circuit-canvas"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
        >
          {/* Wire overlay */}
          <WireOverlay connections={connections} partMap={partCenters} />

          {/* Parts */}
          {parts.map(part => (
            <WokwiPart key={part.id} part={part} onPinsLoaded={handlePinsLoaded} />
          ))}
        </div>
      </div>

      {/* Zoom controls */}
      <div className="circuit-zoom-controls">
        <button onClick={() => setZoom(z => Math.min(3, z + 0.2))}>+</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom(z => Math.max(0.2, z - 0.2))}>−</button>
        <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>⌂</button>
      </div>
    </div>
  );
}
