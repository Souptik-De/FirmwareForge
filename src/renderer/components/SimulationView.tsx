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

type Connection = any; // Can be [string, string, string, unknown[]] or { from, to, color } object

// Normalize a connection entry to { from, to, color } regardless of format
function normalizeConnection(conn: any): { from: string; to: string; color: string } | null {
  if (!conn) return null;
  
  // Array format: ["partA:pin", "partB:pin", "color", []]
  if (Array.isArray(conn)) {
    if (conn.length >= 2) {
      return { from: String(conn[0]), to: String(conn[1]), color: String(conn[2] || '') };
    }
    return null;
  }
  
  // Object format: { from: "...", to: "...", color: "..." }
  if (typeof conn === 'object') {
    const from = conn.from || conn.source || conn.a || conn.start || '';
    const to = conn.to || conn.target || conn.b || conn.end || '';
    const color = conn.color || conn.colour || '';
    if (from && to) return { from: String(from), to: String(to), color: String(color) };
  }
  
  return null;
}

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

// Approximate pin offsets for known component types (fraction of width/height from top-left)
// Used as fallback when pinInfo is not available from the Wokwi element
const KNOWN_PIN_OFFSETS: Record<string, Record<string, { xFrac: number; yFrac: number }>> = {
  'wokwi-esp32-devkit-v1': {
    // Left side pins (top to bottom)
    '3V3': { xFrac: 0, yFrac: 0.15 },
    'EN': { xFrac: 0, yFrac: 0.22 },
    'VP': { xFrac: 0, yFrac: 0.29 },
    'VN': { xFrac: 0, yFrac: 0.36 },
    'D34': { xFrac: 0, yFrac: 0.43 },
    '34': { xFrac: 0, yFrac: 0.43 },
    'D35': { xFrac: 0, yFrac: 0.50 },
    '35': { xFrac: 0, yFrac: 0.50 },
    'D32': { xFrac: 0, yFrac: 0.57 },
    '32': { xFrac: 0, yFrac: 0.57 },
    'D33': { xFrac: 0, yFrac: 0.64 },
    '33': { xFrac: 0, yFrac: 0.64 },
    'D25': { xFrac: 0, yFrac: 0.71 },
    '25': { xFrac: 0, yFrac: 0.71 },
    'D26': { xFrac: 0, yFrac: 0.78 },
    '26': { xFrac: 0, yFrac: 0.78 },
    'D27': { xFrac: 0, yFrac: 0.85 },
    '27': { xFrac: 0, yFrac: 0.85 },
    'D14': { xFrac: 0, yFrac: 0.92 },
    '14': { xFrac: 0, yFrac: 0.92 },
    'D12': { xFrac: 0, yFrac: 0.99 },
    '12': { xFrac: 0, yFrac: 0.99 },
    // Right side pins (top to bottom)
    'VIN': { xFrac: 1, yFrac: 0.15 },
    'GND': { xFrac: 1, yFrac: 0.22 },
    'GND.1': { xFrac: 1, yFrac: 0.85 },
    'GND.2': { xFrac: 0, yFrac: 0.99 },
    'D13': { xFrac: 1, yFrac: 0.29 },
    '13': { xFrac: 1, yFrac: 0.29 },
    'D2': { xFrac: 1, yFrac: 0.36 },
    '2': { xFrac: 1, yFrac: 0.36 },
    'D4': { xFrac: 1, yFrac: 0.43 },
    '4': { xFrac: 1, yFrac: 0.43 },
    'RX2': { xFrac: 1, yFrac: 0.50 },
    '16': { xFrac: 1, yFrac: 0.50 },
    'TX2': { xFrac: 1, yFrac: 0.57 },
    '17': { xFrac: 1, yFrac: 0.57 },
    'D5': { xFrac: 1, yFrac: 0.64 },
    '5': { xFrac: 1, yFrac: 0.64 },
    'D18': { xFrac: 1, yFrac: 0.71 },
    '18': { xFrac: 1, yFrac: 0.71 },
    'D19': { xFrac: 1, yFrac: 0.78 },
    '19': { xFrac: 1, yFrac: 0.78 },
    'D21': { xFrac: 1, yFrac: 0.85 },
    '21': { xFrac: 1, yFrac: 0.85 },
    'RX0': { xFrac: 1, yFrac: 0.92 },
    '3': { xFrac: 1, yFrac: 0.92 },
    'TX0': { xFrac: 1, yFrac: 0.99 },
    '1': { xFrac: 1, yFrac: 0.99 },
    'D22': { xFrac: 1, yFrac: 0.43 },
    '22': { xFrac: 1, yFrac: 0.43 },
    'D23': { xFrac: 1, yFrac: 0.50 },
    '23': { xFrac: 1, yFrac: 0.50 },
    '5V': { xFrac: 1, yFrac: 0.08 },
    'USB_5V': { xFrac: 1, yFrac: 0.08 },
    '3.3V': { xFrac: 0, yFrac: 0.15 },
    'D15': { xFrac: 0, yFrac: 0.36 },
    '15': { xFrac: 0, yFrac: 0.36 },
    'GPIO26': { xFrac: 0, yFrac: 0.78 },
    'GPIO27': { xFrac: 0, yFrac: 0.85 },
    'GPIO25': { xFrac: 0, yFrac: 0.71 },
    'GPIO32': { xFrac: 0, yFrac: 0.57 },
    'GPIO33': { xFrac: 0, yFrac: 0.64 },
    'GPIO34': { xFrac: 0, yFrac: 0.43 },
    'GPIO35': { xFrac: 0, yFrac: 0.50 },
    'GPIO14': { xFrac: 0, yFrac: 0.92 },
    'GPIO12': { xFrac: 0, yFrac: 0.99 },
    'GPIO13': { xFrac: 1, yFrac: 0.29 },
    'GPIO2': { xFrac: 1, yFrac: 0.36 },
    'GPIO4': { xFrac: 1, yFrac: 0.43 },
    'GPIO5': { xFrac: 1, yFrac: 0.64 },
    'GPIO18': { xFrac: 1, yFrac: 0.71 },
    'GPIO19': { xFrac: 1, yFrac: 0.78 },
    'GPIO21': { xFrac: 1, yFrac: 0.85 },
    'GPIO22': { xFrac: 1, yFrac: 0.43 },
    'GPIO23': { xFrac: 1, yFrac: 0.50 },
  },
  'wokwi-hc-sr04': {
    'VCC': { xFrac: 0.25, yFrac: 1 },
    'TRIG': { xFrac: 0.40, yFrac: 1 },
    'ECHO': { xFrac: 0.55, yFrac: 1 },
    'GND': { xFrac: 0.70, yFrac: 1 },
  },
  'wokwi-led': {
    'A': { xFrac: 0.35, yFrac: 1 },
    'C': { xFrac: 0.65, yFrac: 1 },
  },
  'wokwi-resistor': {
    '1': { xFrac: 0, yFrac: 0.5 },
    '2': { xFrac: 1, yFrac: 0.5 },
  },
  'wokwi-pushbutton': {
    '1.l': { xFrac: 0, yFrac: 0.3 },
    '2.l': { xFrac: 0, yFrac: 0.7 },
    '1.r': { xFrac: 1, yFrac: 0.3 },
    '2.r': { xFrac: 1, yFrac: 0.7 },
  },
  'wokwi-dht22': {
    'VCC': { xFrac: 0.25, yFrac: 1 },
    'SDA': { xFrac: 0.50, yFrac: 1 },
    'NC':  { xFrac: 0.50, yFrac: 1 },
    'GND': { xFrac: 0.75, yFrac: 1 },
  },
  'wokwi-servo': {
    'PWM': { xFrac: 0.3, yFrac: 1 },
    'V+':  { xFrac: 0.5, yFrac: 1 },
    'GND': { xFrac: 0.7, yFrac: 1 },
  },
  'wokwi-buzzer': {
    '1': { xFrac: 0.35, yFrac: 1 },
    '2': { xFrac: 0.65, yFrac: 1 },
  },
  'wokwi-potentiometer': {
    'GND': { xFrac: 0.2, yFrac: 1 },
    'SIG': { xFrac: 0.5, yFrac: 1 },
    'VCC': { xFrac: 0.8, yFrac: 1 },
  },
  'wokwi-lcd1602': {
    'VSS': { xFrac: 0.05, yFrac: 1 },
    'VDD': { xFrac: 0.10, yFrac: 1 },
    'V0':  { xFrac: 0.15, yFrac: 1 },
    'RS':  { xFrac: 0.20, yFrac: 1 },
    'RW':  { xFrac: 0.25, yFrac: 1 },
    'E':   { xFrac: 0.30, yFrac: 1 },
    'D4':  { xFrac: 0.50, yFrac: 1 },
    'D5':  { xFrac: 0.55, yFrac: 1 },
    'D6':  { xFrac: 0.60, yFrac: 1 },
    'D7':  { xFrac: 0.65, yFrac: 1 },
    'A':   { xFrac: 0.85, yFrac: 1 },
    'K':   { xFrac: 0.90, yFrac: 1 },
    'GND': { xFrac: 0.05, yFrac: 1 },
    'VCC': { xFrac: 0.10, yFrac: 1 },
    'SDA': { xFrac: 0.20, yFrac: 1 },
    'SCL': { xFrac: 0.25, yFrac: 1 },
  },
};

// Get fallback pin position based on known offsets
function getFallbackPinPos(partType: string, pinName: string, partLeft: number, partTop: number): { cx: number; cy: number } | null {
  const offsets = KNOWN_PIN_OFFSETS[partType];
  if (!offsets) return null;
  
  // Try exact match first
  let offset = offsets[pinName];
  
  // Try case-insensitive
  if (!offset) {
    const key = Object.keys(offsets).find(k => k.toLowerCase() === pinName.toLowerCase());
    if (key) offset = offsets[key];
  }
  
  // Try without trailing numbers (e.g., GND.1 -> GND)
  if (!offset && pinName.includes('.')) {
    const base = pinName.split('.')[0];
    offset = offsets[base];
  }
  
  // Try adding 'D' prefix for bare numbers (e.g., '26' -> 'D26')
  if (!offset && /^\d+$/.test(pinName)) {
    offset = offsets['D' + pinName] || offsets['GPIO' + pinName];
  }
  
  // Try removing 'D' or 'GPIO' prefix
  if (!offset && pinName.startsWith('D')) {
    offset = offsets[pinName.slice(1)];
  }
  if (!offset && pinName.startsWith('GPIO')) {
    offset = offsets[pinName.slice(4)] || offsets['D' + pinName.slice(4)];
  }
  
  if (!offset) return null;
  
  const size = getPartSize(partType);
  return {
    cx: partLeft + offset.xFrac * size.w,
    cy: partTop + offset.yFrac * size.h,
  };
}

function getPartLabel(type: string): string {
  return type.replace('wokwi-', '').replace(/-/g, ' ');
}

/** Auto-layout parts if all have zero coords or to force separation */
function computeLayout(parts: Part[]): Part[] {
  // Always auto-layout to ensure "virtual box" separation and prevent overlap.
  // We'll give each part a chunky box.
  const cols = 3;
  const colWidth = 350;
  const rowHeight = 250;
  
  return parts.map((p, i) => {
    const size = getPartSize(p.type);
    
    // Calculate cell center
    const bx = (i % cols) * colWidth + colWidth / 2;
    const by = Math.floor(i / cols) * rowHeight + rowHeight / 2;
    
    return {
      ...p,
      left: bx - size.w / 2,
      top: by - size.h / 2,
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
            cursor: 'pointer',
            zIndex: 10,
            boxShadow: '0 0 6px rgba(0, 255, 128, 0.6)'
          }}
        />
      ))}
    </div>
  );
}

// ─── Default bright wire colors by index ────────────────────────────────────
const WIRE_COLORS = ['#00e676', '#ff5252', '#40c4ff', '#ffab40', '#e040fb', '#69f0ae', '#ff6e40', '#7c4dff'];

// ─── Wire renderer (SVG overlay) ─────────────────────────────────────────────
function WireOverlay({ connections, parts, partMap }: {
  connections: Connection[];
  parts: Part[];
  partMap: Record<string, { cx: number; cy: number }>;
}) {
  // Build a lookup from part ID → part type for position resolution
  const partById = useMemo(() => {
    const map: Record<string, Part> = {};
    parts.forEach(p => { map[p.id] = p; });
    return map;
  }, [parts]);

  // findPin: given a ref like "esp:TRIG" or "ultrasonic:GND", resolve to coordinates
  const findPin = useCallback((ref: string): { cx: number; cy: number } | undefined => {
    if (!ref || typeof ref !== 'string') return undefined;
    
    // Direct match in partMap
    if (partMap[ref]) return partMap[ref];
    
    // Fuzzy: esp:GND matches esp:GND.1
    const fuzzyKey = Object.keys(partMap).find(k => 
      k.startsWith(ref + '.') || k.toLowerCase() === ref.toLowerCase()
    );
    if (fuzzyKey) return partMap[fuzzyKey];
    
    // Extract part ID from ref
    const colonIdx = ref.indexOf(':');
    const partId = colonIdx >= 0 ? ref.slice(0, colonIdx) : ref;
    const pinName = colonIdx >= 0 ? ref.slice(colonIdx + 1) : '';
    
    // If we have a pin name, try to find it with the part ID
    if (pinName) {
      const pinKey = `${partId}:${pinName}`;
      if (partMap[pinKey]) return partMap[pinKey];
      
      // Case-insensitive pin match
      const insensKey = Object.keys(partMap).find(k => 
        k.toLowerCase() === pinKey.toLowerCase()
      );
      if (insensKey) return partMap[insensKey];
    }
    
    // Fallback to component center
    if (partMap[partId]) return partMap[partId];
    
    // Case-insensitive component match
    const compKey = Object.keys(partMap).find(k => 
      !k.includes(':') && k.toLowerCase() === partId.toLowerCase()
    );
    if (compKey) return partMap[compKey];
    
    // Try to get a position from the Part directly using known offsets
    const part = partById[partId] || Object.values(partById).find(p => p.id.toLowerCase() === partId.toLowerCase());
    if (part) {
      const pos = pinName ? getFallbackPinPos(part.type, pinName, part.left || 0, part.top || 0) : null;
      if (pos) return pos;
      
      // Ultimate fallback: return part center from part data
      const size = getPartSize(part.type);
      return {
        cx: (part.left || 0) + size.w / 2,
        cy: (part.top || 0) + size.h / 2,
      };
    }
    
    return undefined;
  }, [partMap, partById]);

  // Debug: log on every render
  useEffect(() => {
    console.log('[WireOverlay] connections:', JSON.stringify(connections));
    console.log('[WireOverlay] partMap keys:', Object.keys(partMap));
    console.log('[WireOverlay] parts:', parts.map(p => `${p.id}(${p.type})`));
    
    connections.forEach((conn: any, i: number) => {
      const normalized = normalizeConnection(conn);
      if (!normalized) {
        console.warn(`[Wire ${i}] Could not normalize connection:`, conn);
        return;
      }
      const a = findPin(normalized.from);
      const b = findPin(normalized.to);
      console.log(`[Wire ${i}] "${normalized.from}" → "${normalized.to}" (color: ${normalized.color}) | resolved: A=${a ? `(${a.cx.toFixed(0)},${a.cy.toFixed(0)})` : 'MISS'} B=${b ? `(${b.cx.toFixed(0)},${b.cy.toFixed(0)})` : 'MISS'}`);
    });
  }, [connections, partMap, parts, findPin]);

  const wireElements = connections.map((conn: any, i: number) => {
    const normalized = normalizeConnection(conn);
    if (!normalized) return null;
    
    const { from, to, color } = normalized;
    const a = findPin(from);
    const b = findPin(to);
    
    if (!a || !b) return null;

    // Determine wire color based on connection type
    let wireColor = color || WIRE_COLORS[i % WIRE_COLORS.length];
    if (wireColor === 'black') wireColor = '#aaa'; // lighter gray on dark bg
    if (wireColor === 'white') wireColor = '#eee';
    if (wireColor === 'red') wireColor = '#ff4444';
    if (wireColor === 'green') wireColor = '#44ff88';
    if (wireColor === 'blue') wireColor = '#44aaff';
    
    // Extract pin labels for display
    const fromPin = from.includes(':') ? from.split(':')[1] : from;
    const toPin = to.includes(':') ? to.split(':')[1] : to;
    const wireLabel = `${fromPin} → ${toPin}`;
    
    // Better Manhattan routing: each wire gets unique vertical spacing
    // to prevent overlapping
    const totalWires = connections.length;
    const wireSpacing = 20;
    const baseOffset = 40 + i * wireSpacing;
    
    let pathData = '';
    const midX = (a.cx + b.cx) / 2;
    
    if (Math.abs(a.cy - b.cy) < 10) {
      // Nearly same height — simple horizontal with slight dip
      const dipY = Math.max(a.cy, b.cy) + baseOffset;
      pathData = `M ${a.cx} ${a.cy} L ${a.cx} ${dipY} L ${b.cx} ${dipY} L ${b.cx} ${b.cy}`;
    } else if (a.cx === b.cx) {
      // Same X — simple vertical
      pathData = `M ${a.cx} ${a.cy} L ${b.cx} ${b.cy}`;
    } else {
      // General case: L-shaped routing
      // Alternate routing direction based on wire index to spread them out
      if (i % 2 === 0) {
        // Route: go down from A, then horizontal, then to B
        const midY = Math.max(a.cy, b.cy) + baseOffset;
        pathData = `M ${a.cx} ${a.cy} L ${a.cx} ${midY} L ${b.cx} ${midY} L ${b.cx} ${b.cy}`;
      } else {
        // Route: go horizontal from A, then vertical to B
        const midY = Math.min(a.cy, b.cy) - baseOffset;
        pathData = `M ${a.cx} ${a.cy} L ${a.cx} ${midY} L ${b.cx} ${midY} L ${b.cx} ${b.cy}`;
      }
    }

    // Calculate label position at midpoint of path
    const labelX = midX;
    const labelY = Math.abs(a.cy - b.cy) < 10 
      ? Math.max(a.cy, b.cy) + baseOffset - 6
      : (i % 2 === 0 
        ? Math.max(a.cy, b.cy) + baseOffset - 6
        : Math.min(a.cy, b.cy) - baseOffset - 6);

    return (
      <g key={`wire-${i}`}>
        {/* Wire shadow for depth */}
        <path
          d={pathData}
          stroke="rgba(0,0,0,0.4)"
          strokeWidth={5}
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Main wire */}
        <path
          d={pathData}
          stroke={wireColor}
          strokeWidth={2.5}
          fill="none"
          strokeOpacity={0.95}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Endpoint dots */}
        <circle cx={a.cx} cy={a.cy} r={4} fill={wireColor} stroke="#000" strokeWidth={1} opacity={0.9} />
        <circle cx={b.cx} cy={b.cy} r={4} fill={wireColor} stroke="#000" strokeWidth={1} opacity={0.9} />
        {/* Wire label on the horizontal segment */}
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fill={wireColor}
          fontSize={9}
          fontFamily="monospace"
          fontWeight="bold"
          style={{ textShadow: '0 0 4px rgba(0,0,0,0.8), 0 1px 2px rgba(0,0,0,0.9)' } as React.CSSProperties}
        >
          {wireLabel}
        </text>
      </g>
    );
  });

  return (
    <svg 
      className="wokwi-wire-overlay" 
      style={{ 
        pointerEvents: 'none', 
        position: 'absolute', 
        top: 0, left: 0, 
        width: '3000px', 
        height: '2000px', 
        overflow: 'visible',
        zIndex: 5,
      }}
    >
      {wireElements}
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
      const parsedParts = computeLayout((j.parts || []) as Part[]);
      const partIds = new Set(parsedParts.map(p => p.id.toLowerCase()));
      
      // Filter connections: only keep wires where BOTH endpoints reference parts that exist
      const rawConns = (j.connections || []) as Connection[];
      const validConns = rawConns.filter((conn: any) => {
        const normalized = normalizeConnection(conn);
        if (!normalized) return false;
        
        const fromPart = normalized.from.split(':')[0].toLowerCase();
        const toPart = normalized.to.split(':')[0].toLowerCase();
        
        const fromExists = partIds.has(fromPart);
        const toExists = partIds.has(toPart);
        
        if (!fromExists || !toExists) {
          console.warn(`[Circuit] Dropping wire "${normalized.from}" → "${normalized.to}": part "${!fromExists ? fromPart : toPart}" not in diagram`);
        }
        return fromExists && toExists;
      });
      
      console.log(`[Circuit] ${rawConns.length} raw connections → ${validConns.length} valid (${rawConns.length - validConns.length} dropped)`);
      
      return {
        parts: parsedParts,
        connections: validConns,
      };
    } catch {
      return { parts: [] as Part[], connections: [] as Connection[] };
    }
  }, [circuitJson]);

  const partCenters = useMemo(() => {
    const m: Record<string, { cx: number; cy: number }> = {};
    parts.forEach(p => {
      const size = getPartSize(p.type);
      const partLeft = p.left || 0;
      const partTop = p.top || 0;
      const centerX = partLeft + size.w / 2;
      const centerY = partTop + size.h / 2;
      const rotate = p.rotate || 0;
      const rad = (rotate * Math.PI) / 180;
      
      // Fallback: component center if pin name is omitted or missing
      m[p.id] = { cx: centerX, cy: centerY };

      // First: use live pinInfo from the Wokwi element if available
      const pins = partPins[p.id];
      if (pins && pins.length > 0) {
        pins.forEach(pin => {
          const relX = pin.x - size.w / 2;
          const relY = pin.y - size.h / 2;
          
          const rotX = relX * Math.cos(rad) - relY * Math.sin(rad);
          const rotY = relX * Math.sin(rad) + relY * Math.cos(rad);
          
          m[`${p.id}:${pin.name}`] = {
            cx: centerX + rotX,
            cy: centerY + rotY
          };
        });
      } else {
        // Fallback: use known pin offsets for this component type
        const offsets = KNOWN_PIN_OFFSETS[p.type];
        if (offsets) {
          Object.keys(offsets).forEach(pinName => {
            const pos = getFallbackPinPos(p.type, pinName, partLeft, partTop);
            if (pos) {
              m[`${p.id}:${pinName}`] = pos;
            }
          });
        }
      }
    });
    console.log('[SimulationView] partCenters map:', Object.keys(m));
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
          {/* Parts (render first so wires draw on top) */}
          {parts.map(part => (
            <WokwiPart key={part.id} part={part} onPinsLoaded={handlePinsLoaded} />
          ))}

          {/* Wire overlay (rendered after parts so it's on top) */}
          <WireOverlay connections={connections} parts={parts} partMap={partCenters} />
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
