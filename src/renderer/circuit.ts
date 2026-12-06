// ─── Circuit parsing, layout and routing (pure logic, no DOM/React) ──────────
// Everything the simulation view needs to turn an AI-generated Wokwi circuit
// JSON string into a drawable diagram lives here so it can be unit-checked
// and reused outside React (e.g. the standalone showcase page).

export interface CircuitPart {
  id: string;
  type: string;
  top?: number;
  left?: number;
  rotate?: number;
  attrs?: Record<string, string>;
}

export interface CircuitConnection {
  from: string;
  to: string;
  color: string;
}

export interface CircuitIssue {
  kind: 'error' | 'warning';
  message: string;
}

export interface ParsedCircuit {
  parts: CircuitPart[];
  connections: CircuitConnection[];
  issues: CircuitIssue[];
  unsupported: boolean;
  parseError: string | null;
  layout: 'provided' | 'auto' | 'none';
}

// Normalize a connection entry to { from, to, color } regardless of format
export function normalizeConnection(conn: any): CircuitConnection | null {
  if (!conn) return null;

  // Array format: ["partA:pin", "partB:pin", "color", []]
  if (Array.isArray(conn)) {
    if (conn.length >= 2 && conn[0] != null && conn[1] != null) {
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

/**
 * Extract the circuit JSON from an AI response's ```circuit block.
 * Deliberately fence-only: agent responses also contain C++ blocks full of
 * braces, so a bare-{...} scan would misfire there. Callers that receive a
 * standalone circuit-only response may apply their own bare fallback.
 */
export function extractCircuitJson(response: string): string | null {
  if (!response) return null;
  const match = response.match(/```circuit\n([\s\S]*?)```/);
  return match ? match[1].trim() : null;
}

/** Tiny stable string hash (djb2) — used to detect code/diagram staleness. */
export function hashCode(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// ─── Map wokwi part types to their custom element tag names ──────────────────
export const TYPE_TO_TAG: Record<string, string> = {
  'wokwi-arduino-uno': 'wokwi-arduino-uno',
  'wokwi-arduino-mega': 'wokwi-arduino-mega',
  'wokwi-arduino-nano': 'wokwi-arduino-nano',
  'wokwi-esp32-devkit-v1': 'wokwi-esp32-devkit-v1',
  'wokwi-led': 'wokwi-led',
  'wokwi-rgb-led': 'wokwi-rgb-led',
  'wokwi-neopixel': 'wokwi-neopixel',
  'wokwi-resistor': 'wokwi-resistor',
  'wokwi-pushbutton': 'wokwi-pushbutton',
  'wokwi-buzzer': 'wokwi-buzzer',
  'wokwi-servo': 'wokwi-servo',
  'wokwi-lcd1602': 'wokwi-lcd1602',
  'wokwi-lcd2004': 'wokwi-lcd2004',
  'wokwi-7segment': 'wokwi-7segment',
  'wokwi-dht22': 'wokwi-dht22',
  'wokwi-hc-sr04': 'wokwi-hc-sr04',
  'wokwi-potentiometer': 'wokwi-potentiometer',
  'wokwi-ir-receiver': 'wokwi-ir-receiver',
  'wokwi-ir-remote': 'wokwi-ir-remote',
  'wokwi-led-bar-graph': 'wokwi-led-bar-graph',
  'wokwi-dip-switch-8': 'wokwi-dip-switch-8',
  'wokwi-membrane-keypad': 'wokwi-membrane-keypad',
  'wokwi-ds1307': 'wokwi-ds1307',
  'wokwi-stepper-motor': 'wokwi-biaxial-stepper',
  'wokwi-pir-motion-sensor': 'wokwi-pir-motion-sensor',
  'wokwi-photoresistor': 'wokwi-photoresistor-sensor',
  'wokwi-slide-potentiometer': 'wokwi-slide-potentiometer',
  'wokwi-rotary-dialer': 'wokwi-rotary-dialer',
  'wokwi-neopixel-matrix': 'wokwi-neopixel-matrix',
  'wokwi-led-ring': 'wokwi-led-ring',
};

export const SUPPORTED_TYPES = Object.keys(TYPE_TO_TAG);

const BOARD_TYPES = new Set([
  'wokwi-arduino-uno',
  'wokwi-arduino-mega',
  'wokwi-arduino-nano',
  'wokwi-esp32-devkit-v1',
]);

// Bounding box estimates matching the real @wokwi/elements rendered sizes
// (pinInfo coordinate spaces), used for layout, centers and fallback pins.
export const PART_SIZE: Record<string, { w: number; h: number }> = {
  'wokwi-arduino-uno': { w: 274, h: 202 },
  'wokwi-arduino-mega': { w: 388, h: 192 },
  'wokwi-arduino-nano': { w: 170, h: 67 },
  'wokwi-esp32-devkit-v1': { w: 106, h: 168 },
  'wokwi-led': { w: 40, h: 60 },
  'wokwi-rgb-led': { w: 50, h: 60 },
  'wokwi-resistor': { w: 100, h: 30 },
  'wokwi-pushbutton': { w: 67, h: 45 },
  'wokwi-buzzer': { w: 64, h: 90 },
  'wokwi-servo': { w: 100, h: 75 },
  'wokwi-lcd1602': { w: 300, h: 120 },
  'wokwi-lcd2004': { w: 340, h: 140 },
  'wokwi-dht22': { w: 53, h: 120 },
  'wokwi-hc-sr04': { w: 106, h: 100 },
  'wokwi-potentiometer': { w: 78, h: 75 },
  'wokwi-7segment': { w: 80, h: 100 },
  'wokwi-neopixel': { w: 40, h: 40 },
  'wokwi-pir-motion-sensor': { w: 60, h: 80 },
  'wokwi-photoresistor': { w: 50, h: 50 },
  'wokwi-slide-potentiometer': { w: 120, h: 60 },
  'wokwi-ds1307': { w: 80, h: 60 },
  'wokwi-membrane-keypad': { w: 140, h: 180 },
  'wokwi-ir-receiver': { w: 50, h: 60 },
};

export const DEFAULT_SIZE = { w: 100, h: 60 };

export function getPartSize(type: string) {
  return PART_SIZE[type] || DEFAULT_SIZE;
}

export function getPartLabel(type: string): string {
  return type.replace('wokwi-', '').replace(/-/g, ' ');
}

// Approximate pin offsets (fraction of width/height from top-left), derived
// from the real pinInfo coordinates in @wokwi/elements. Used as fallback
// when live pinInfo is not (yet) available from the Wokwi element, so wires
// land on the right pins from the first paint instead of the part center.
export const KNOWN_PIN_OFFSETS: Record<string, Record<string, { xFrac: number; yFrac: number }>> = {
  'wokwi-esp32-devkit-v1': {
    // Left column (top→bottom): EN VP VN D34 D35 D32 D33 D25 D26 D27 D14 D12 D13 GND.2 VIN
    'EN': { xFrac: 0.047, yFrac: 0.143 }, 'VP': { xFrac: 0.047, yFrac: 0.202 },
    'VN': { xFrac: 0.047, yFrac: 0.262 }, 'D34': { xFrac: 0.047, yFrac: 0.316 },
    'D35': { xFrac: 0.047, yFrac: 0.374 }, 'D32': { xFrac: 0.047, yFrac: 0.430 },
    'D33': { xFrac: 0.047, yFrac: 0.486 }, 'D25': { xFrac: 0.047, yFrac: 0.543 },
    'D26': { xFrac: 0.047, yFrac: 0.601 }, 'D27': { xFrac: 0.047, yFrac: 0.660 },
    'D14': { xFrac: 0.047, yFrac: 0.714 }, 'D12': { xFrac: 0.047, yFrac: 0.776 },
    'D13': { xFrac: 0.047, yFrac: 0.830 }, 'GND.2': { xFrac: 0.047, yFrac: 0.887 },
    'VIN': { xFrac: 0.047, yFrac: 0.943 }, '5V': { xFrac: 0.047, yFrac: 0.943 },
    // Right column (top→bottom): D23 D22 TX0 RX0 D21 D19 D18 D5 TX2 RX2 D4 D2 D15 GND.1 3V3
    'D23': { xFrac: 0.956, yFrac: 0.143 }, 'D22': { xFrac: 0.956, yFrac: 0.202 },
    'TX0': { xFrac: 0.956, yFrac: 0.262 }, 'RX0': { xFrac: 0.956, yFrac: 0.316 },
    'D21': { xFrac: 0.956, yFrac: 0.374 }, 'D19': { xFrac: 0.956, yFrac: 0.430 },
    'D18': { xFrac: 0.956, yFrac: 0.486 }, 'D5': { xFrac: 0.956, yFrac: 0.543 },
    'TX2': { xFrac: 0.956, yFrac: 0.601 }, 'RX2': { xFrac: 0.956, yFrac: 0.660 },
    'D4': { xFrac: 0.956, yFrac: 0.714 }, 'D2': { xFrac: 0.956, yFrac: 0.776 },
    'D15': { xFrac: 0.956, yFrac: 0.830 }, 'GND.1': { xFrac: 0.956, yFrac: 0.887 },
    'GND': { xFrac: 0.956, yFrac: 0.887 }, '3V3': { xFrac: 0.956, yFrac: 0.943 },
    '3.3V': { xFrac: 0.956, yFrac: 0.943 },
  },
  'wokwi-arduino-uno': {
    // Top row: A5.2 A4.2 AREF GND.1 13 12 11 10 9 8 7 6 5 4 3 2 1 0
    'A5.2': { xFrac: 0.318, yFrac: 0.045 }, 'A4.2': { xFrac: 0.354, yFrac: 0.045 },
    'AREF': { xFrac: 0.387, yFrac: 0.045 }, 'GND.1': { xFrac: 0.423, yFrac: 0.045 },
    'GND': { xFrac: 0.423, yFrac: 0.045 }, '13': { xFrac: 0.456, yFrac: 0.045 },
    '12': { xFrac: 0.491, yFrac: 0.045 }, '11': { xFrac: 0.526, yFrac: 0.045 },
    '10': { xFrac: 0.560, yFrac: 0.045 }, '9': { xFrac: 0.595, yFrac: 0.045 },
    '8': { xFrac: 0.631, yFrac: 0.045 }, '7': { xFrac: 0.690, yFrac: 0.045 },
    '6': { xFrac: 0.724, yFrac: 0.045 }, '5': { xFrac: 0.759, yFrac: 0.045 },
    '4': { xFrac: 0.794, yFrac: 0.045 }, '3': { xFrac: 0.828, yFrac: 0.045 },
    '2': { xFrac: 0.863, yFrac: 0.045 }, '1': { xFrac: 0.898, yFrac: 0.045 },
    '0': { xFrac: 0.932, yFrac: 0.045 },
    // Bottom row: IOREF RESET 3.3V 5V GND.2 GND.3 VIN A0 A1 A2 A3 A4 A5
    'IOREF': { xFrac: 0.478, yFrac: 0.948 }, 'RESET': { xFrac: 0.513, yFrac: 0.948 },
    '3.3V': { xFrac: 0.547, yFrac: 0.948 }, '5V': { xFrac: 0.584, yFrac: 0.948 },
    'GND.2': { xFrac: 0.618, yFrac: 0.948 }, 'GND.3': { xFrac: 0.653, yFrac: 0.948 },
    'VIN': { xFrac: 0.688, yFrac: 0.948 }, 'A0': { xFrac: 0.759, yFrac: 0.948 },
    'A1': { xFrac: 0.794, yFrac: 0.948 }, 'A2': { xFrac: 0.828, yFrac: 0.948 },
    'A3': { xFrac: 0.863, yFrac: 0.948 }, 'A4': { xFrac: 0.898, yFrac: 0.948 },
    'A5': { xFrac: 0.932, yFrac: 0.948 }, 'SDA': { xFrac: 0.898, yFrac: 0.948 },
    'SCL': { xFrac: 0.932, yFrac: 0.948 },
  },
  'wokwi-arduino-nano': {
    // Top row: 12 11 10 9 8 7 6 5 4 3 2 GND.2 RESET.2 0 1
    '12': { xFrac: 0.116, yFrac: 0.072 }, '11': { xFrac: 0.172, yFrac: 0.072 },
    '10': { xFrac: 0.229, yFrac: 0.072 }, '9': { xFrac: 0.285, yFrac: 0.072 },
    '8': { xFrac: 0.342, yFrac: 0.072 }, '7': { xFrac: 0.398, yFrac: 0.072 },
    '6': { xFrac: 0.455, yFrac: 0.072 }, '5': { xFrac: 0.511, yFrac: 0.072 },
    '4': { xFrac: 0.568, yFrac: 0.072 }, '3': { xFrac: 0.624, yFrac: 0.072 },
    '2': { xFrac: 0.681, yFrac: 0.072 }, 'GND.2': { xFrac: 0.737, yFrac: 0.072 },
    'RESET.2': { xFrac: 0.794, yFrac: 0.072 }, '0': { xFrac: 0.850, yFrac: 0.072 },
    '1': { xFrac: 0.906, yFrac: 0.072 },
    // Bottom row: 13 3.3V AREF A0 A1 A2 A3 A4 A5 A6 A7 5V RESET GND.1 VIN
    '13': { xFrac: 0.116, yFrac: 0.931 }, '3.3V': { xFrac: 0.172, yFrac: 0.931 },
    'AREF': { xFrac: 0.229, yFrac: 0.931 }, 'A0': { xFrac: 0.285, yFrac: 0.931 },
    'A1': { xFrac: 0.342, yFrac: 0.931 }, 'A2': { xFrac: 0.398, yFrac: 0.931 },
    'A3': { xFrac: 0.455, yFrac: 0.931 }, 'A4': { xFrac: 0.511, yFrac: 0.931 },
    'A5': { xFrac: 0.568, yFrac: 0.931 }, 'A6': { xFrac: 0.624, yFrac: 0.931 },
    'A7': { xFrac: 0.681, yFrac: 0.931 }, '5V': { xFrac: 0.737, yFrac: 0.931 },
    'RESET': { xFrac: 0.794, yFrac: 0.931 }, 'GND.1': { xFrac: 0.850, yFrac: 0.931 },
    'GND': { xFrac: 0.850, yFrac: 0.931 }, 'VIN': { xFrac: 0.906, yFrac: 0.931 },
    'SDA': { xFrac: 0.511, yFrac: 0.931 }, 'SCL': { xFrac: 0.568, yFrac: 0.931 },
    // Right-side duplicate pins
    '5V.2': { xFrac: 0.906, yFrac: 0.645 }, '12.2': { xFrac: 0.963, yFrac: 0.645 },
    '13.2': { xFrac: 0.963, yFrac: 0.501 }, '11.2': { xFrac: 0.906, yFrac: 0.501 },
    'RESET.3': { xFrac: 0.963, yFrac: 0.358 }, 'GND.3': { xFrac: 0.906, yFrac: 0.358 },
  },
  'wokwi-arduino-mega': {
    // Top row: SCL SDA AREF GND.1 13..0 14..21
    'SCL': { xFrac: 0.232, yFrac: 0.047 }, 'SDA': { xFrac: 0.258, yFrac: 0.047 },
    'AREF': { xFrac: 0.281, yFrac: 0.047 }, 'GND.1': { xFrac: 0.307, yFrac: 0.047 },
    'GND': { xFrac: 0.307, yFrac: 0.047 }, '13': { xFrac: 0.332, yFrac: 0.047 },
    '12': { xFrac: 0.356, yFrac: 0.047 }, '11': { xFrac: 0.381, yFrac: 0.047 },
    '10': { xFrac: 0.406, yFrac: 0.047 }, '9': { xFrac: 0.432, yFrac: 0.047 },
    '8': { xFrac: 0.456, yFrac: 0.047 }, '7': { xFrac: 0.490, yFrac: 0.047 },
    '6': { xFrac: 0.515, yFrac: 0.047 }, '5': { xFrac: 0.540, yFrac: 0.047 },
    '4': { xFrac: 0.564, yFrac: 0.047 }, '3': { xFrac: 0.589, yFrac: 0.047 },
    '2': { xFrac: 0.613, yFrac: 0.047 }, '1': { xFrac: 0.638, yFrac: 0.047 },
    '0': { xFrac: 0.664, yFrac: 0.047 }, '14': { xFrac: 0.697, yFrac: 0.047 },
    '15': { xFrac: 0.722, yFrac: 0.047 }, '16': { xFrac: 0.746, yFrac: 0.047 },
    '17': { xFrac: 0.771, yFrac: 0.047 }, '18': { xFrac: 0.795, yFrac: 0.047 },
    '19': { xFrac: 0.821, yFrac: 0.047 }, '20': { xFrac: 0.845, yFrac: 0.047 },
    '21': { xFrac: 0.870, yFrac: 0.047 },
    // Right block: 22..53 + power/ground pairs
    '5V.1': { xFrac: 0.930, yFrac: 0.042 }, '5V.2': { xFrac: 0.956, yFrac: 0.042 },
    '22': { xFrac: 0.930, yFrac: 0.091 }, '23': { xFrac: 0.956, yFrac: 0.091 },
    '24': { xFrac: 0.930, yFrac: 0.142 }, '25': { xFrac: 0.956, yFrac: 0.142 },
    '26': { xFrac: 0.930, yFrac: 0.191 }, '27': { xFrac: 0.956, yFrac: 0.191 },
    '28': { xFrac: 0.930, yFrac: 0.241 }, '29': { xFrac: 0.956, yFrac: 0.241 },
    '30': { xFrac: 0.930, yFrac: 0.292 }, '31': { xFrac: 0.956, yFrac: 0.292 },
    '32': { xFrac: 0.930, yFrac: 0.341 }, '33': { xFrac: 0.956, yFrac: 0.341 },
    '34': { xFrac: 0.930, yFrac: 0.391 }, '35': { xFrac: 0.956, yFrac: 0.391 },
    '36': { xFrac: 0.930, yFrac: 0.440 }, '37': { xFrac: 0.956, yFrac: 0.440 },
    '38': { xFrac: 0.930, yFrac: 0.491 }, '39': { xFrac: 0.956, yFrac: 0.491 },
    '40': { xFrac: 0.930, yFrac: 0.540 }, '41': { xFrac: 0.956, yFrac: 0.540 },
    '42': { xFrac: 0.930, yFrac: 0.591 }, '43': { xFrac: 0.956, yFrac: 0.591 },
    '44': { xFrac: 0.930, yFrac: 0.641 }, '45': { xFrac: 0.956, yFrac: 0.641 },
    '46': { xFrac: 0.930, yFrac: 0.691 }, '47': { xFrac: 0.956, yFrac: 0.691 },
    '48': { xFrac: 0.930, yFrac: 0.741 }, '49': { xFrac: 0.956, yFrac: 0.741 },
    '50': { xFrac: 0.930, yFrac: 0.792 }, '51': { xFrac: 0.956, yFrac: 0.792 },
    '52': { xFrac: 0.930, yFrac: 0.841 }, '53': { xFrac: 0.956, yFrac: 0.841 },
    'GND.4': { xFrac: 0.930, yFrac: 0.892 }, 'GND.5': { xFrac: 0.956, yFrac: 0.892 },
    // Bottom row: IOREF RESET 3.3V 5V GND.2 GND.3 VIN A0..A15
    'IOREF': { xFrac: 0.351, yFrac: 0.961 }, 'RESET': { xFrac: 0.375, yFrac: 0.961 },
    '3.3V': { xFrac: 0.399, yFrac: 0.961 }, '5V': { xFrac: 0.424, yFrac: 0.961 },
    '5V.3': { xFrac: 0.424, yFrac: 0.961 }, 'GND.2': { xFrac: 0.449, yFrac: 0.961 },
    'GND.3': { xFrac: 0.474, yFrac: 0.961 }, 'VIN': { xFrac: 0.499, yFrac: 0.961 },
    'A0': { xFrac: 0.537, yFrac: 0.961 }, 'A1': { xFrac: 0.562, yFrac: 0.961 },
    'A2': { xFrac: 0.586, yFrac: 0.961 }, 'A3': { xFrac: 0.611, yFrac: 0.961 },
    'A4': { xFrac: 0.636, yFrac: 0.961 }, 'A5': { xFrac: 0.660, yFrac: 0.961 },
    'A6': { xFrac: 0.686, yFrac: 0.961 }, 'A7': { xFrac: 0.710, yFrac: 0.961 },
    'A8': { xFrac: 0.748, yFrac: 0.961 }, 'A9': { xFrac: 0.773, yFrac: 0.961 },
    'A10': { xFrac: 0.798, yFrac: 0.961 }, 'A11': { xFrac: 0.823, yFrac: 0.961 },
    'A12': { xFrac: 0.847, yFrac: 0.961 }, 'A13': { xFrac: 0.872, yFrac: 0.961 },
    'A14': { xFrac: 0.897, yFrac: 0.961 }, 'A15': { xFrac: 0.922, yFrac: 0.961 },
  },
  'wokwi-hc-sr04': {
    'VCC': { xFrac: 0.673, yFrac: 0.945 },
    'TRIG': { xFrac: 0.767, yFrac: 0.945 },
    'ECHO': { xFrac: 0.861, yFrac: 0.945 },
    'GND': { xFrac: 0.956, yFrac: 0.945 },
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
    '1.l': { xFrac: 0, yFrac: 0.29 },
    '2.l': { xFrac: 0, yFrac: 0.71 },
    '1.r': { xFrac: 1, yFrac: 0.29 },
    '2.r': { xFrac: 1, yFrac: 0.71 },
  },
  'wokwi-dht22': {
    'VCC': { xFrac: 0.28, yFrac: 0.96 },
    'SDA': { xFrac: 0.46, yFrac: 0.96 },
    'NC': { xFrac: 0.64, yFrac: 0.96 },
    'GND': { xFrac: 0.83, yFrac: 0.96 },
  },
  'wokwi-servo': {
    // Real servo pins run down the left edge: GND, V+, PWM
    'GND': { xFrac: 0, yFrac: 0.67 },
    'V+': { xFrac: 0, yFrac: 0.79 },
    'VCC': { xFrac: 0, yFrac: 0.79 },
    'PWM': { xFrac: 0, yFrac: 0.92 },
    'SIG': { xFrac: 0, yFrac: 0.92 },
  },
  'wokwi-buzzer': {
    '1': { xFrac: 0.42, yFrac: 0.93 },
    '2': { xFrac: 0.58, yFrac: 0.93 },
    '+': { xFrac: 0.42, yFrac: 0.93 },
    '-': { xFrac: 0.58, yFrac: 0.93 },
  },
  'wokwi-potentiometer': {
    'GND': { xFrac: 0.37, yFrac: 0.91 },
    'SIG': { xFrac: 0.5, yFrac: 0.91 },
    'VCC': { xFrac: 0.63, yFrac: 0.91 },
  },
  'wokwi-lcd1602': {
    'VSS': { xFrac: 0.05, yFrac: 1 },
    'VDD': { xFrac: 0.10, yFrac: 1 },
    'V0': { xFrac: 0.15, yFrac: 1 },
    'RS': { xFrac: 0.20, yFrac: 1 },
    'RW': { xFrac: 0.25, yFrac: 1 },
    'E': { xFrac: 0.30, yFrac: 1 },
    'D4': { xFrac: 0.50, yFrac: 1 },
    'D5': { xFrac: 0.55, yFrac: 1 },
    'D6': { xFrac: 0.60, yFrac: 1 },
    'D7': { xFrac: 0.65, yFrac: 1 },
    'A': { xFrac: 0.85, yFrac: 1 },
    'K': { xFrac: 0.90, yFrac: 1 },
    'GND': { xFrac: 0.05, yFrac: 1 },
    'VCC': { xFrac: 0.10, yFrac: 1 },
    'SDA': { xFrac: 0.20, yFrac: 1 },
    'SCL': { xFrac: 0.25, yFrac: 1 },
  },
};

/** Fallback pin position (unrotated) from the known-offset tables. */
export function getFallbackPinPos(partType: string, pinName: string, partLeft: number, partTop: number): { cx: number; cy: number } | null {
  const offsets = KNOWN_PIN_OFFSETS[partType];
  if (!offsets || !pinName) return null;

  let offset = offsets[pinName];

  if (!offset) {
    const key = Object.keys(offsets).find(k => k.toLowerCase() === pinName.toLowerCase());
    if (key) offset = offsets[key];
  }

  // "GND.1" → "GND"-style base names, and "GND" → first "GND.x" variant
  if (!offset && pinName.includes('.')) {
    offset = offsets[pinName.split('.')[0]];
  }
  if (!offset) {
    const key = Object.keys(offsets).find(k => k.toLowerCase().startsWith(pinName.toLowerCase() + '.'));
    if (key) offset = offsets[key];
  }

  // Bare numbers ↔ "D<n>" / "GPIO<n>" (ESP32 style)
  if (!offset && /^\d+$/.test(pinName)) {
    offset = offsets['D' + pinName] || offsets['GPIO' + pinName];
  }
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

/** Rotate point (x,y) around center (cx,cy) by deg degrees. */
export function rotatePoint(x: number, y: number, cx: number, cy: number, deg: number): { x: number; y: number } {
  if (!deg) return { x, y };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

// ─── Layout ───────────────────────────────────────────────────────────────────

const LAYOUT_MARGIN = 40;

function rectsOverlap(a: CircuitPart, b: CircuitPart): boolean {
  const sa = getPartSize(a.type);
  const sb = getPartSize(b.type);
  const shrink = 4; // tolerate near-touching boxes
  return (
    (a.left || 0) + shrink < (b.left || 0) + sb.w &&
    (b.left || 0) + shrink < (a.left || 0) + sa.w &&
    (a.top || 0) + shrink < (b.top || 0) + sb.h &&
    (b.top || 0) + shrink < (a.top || 0) + sa.h
  );
}

export function hasOverlappingParts(parts: CircuitPart[]): boolean {
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      if (rectsOverlap(parts[i], parts[j])) return true;
    }
  }
  return false;
}

/**
 * Position parts for display.
 * - If the AI supplied non-overlapping coordinates for every part, honor
 *   them (Wokwi JSON semantics), normalized so the top-left is inset.
 * - Otherwise run a connectivity-aware auto-layout: the board is the root
 *   and each part is placed in the free grid cell closest to its already
 *   placed neighbours, so connected parts stay near each other instead of
 *   being scattered row-by-row.
 */
export function computeLayout(parts: CircuitPart[], connections: CircuitConnection[]): { parts: CircuitPart[]; layout: 'provided' | 'auto' } {
  if (parts.length === 0) return { parts: [], layout: 'auto' };

  const allPositioned = parts.every(p => Number.isFinite(p.left) && Number.isFinite(p.top));
  if (allPositioned && parts.length > 1 && !hasOverlappingParts(parts)) {
    const minLeft = Math.min(...parts.map(p => p.left as number));
    const minTop = Math.min(...parts.map(p => p.top as number));
    return {
      layout: 'provided',
      parts: parts.map(p => ({ ...p, left: (p.left as number) - minLeft + LAYOUT_MARGIN, top: (p.top as number) - minTop + LAYOUT_MARGIN })),
    };
  }
  if (allPositioned && parts.length === 1) {
    return { layout: 'provided', parts: parts.map(p => ({ ...p, left: LAYOUT_MARGIN, top: LAYOUT_MARGIN })) };
  }

  // Adjacency by part id (case-insensitive)
  const byId = new Map<string, CircuitPart>();
  parts.forEach(p => byId.set(p.id.toLowerCase(), p));
  const adjacency = new Map<string, Set<string>>();
  const degree = new Map<string, number>();
  const link = (a: string, b: string) => {
    const ka = a.toLowerCase();
    const kb = b.toLowerCase();
    if (!byId.has(ka) || !byId.has(kb)) return;
    if (!adjacency.has(ka)) adjacency.set(ka, new Set());
    if (!adjacency.has(kb)) adjacency.set(kb, new Set());
    adjacency.get(ka)!.add(kb);
    adjacency.get(kb)!.add(ka);
    degree.set(ka, (degree.get(ka) || 0) + 1);
    degree.set(kb, (degree.get(kb) || 0) + 1);
  };
  connections.forEach(c => {
    link(c.from.split(':')[0], c.to.split(':')[0]);
  });

  // Root: prefer a board, else the most-connected part
  let root = parts.find(p => BOARD_TYPES.has(p.type)) || null;
  if (!root) {
    let best = -1;
    parts.forEach(p => {
      const d = degree.get(p.id.toLowerCase()) || 0;
      if (d > best) { best = d; root = p; }
    });
  }

  // BFS order from the root; leftovers appended by degree
  const order: CircuitPart[] = [];
  const seen = new Set<string>();
  const queue: CircuitPart[] = root ? [root as CircuitPart] : [];
  while (queue.length) {
    const cur = queue.shift() as CircuitPart;
    const key = cur.id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    order.push(cur);
    const neighbours = adjacency.get(key);
    if (neighbours) {
      [...neighbours]
        .map(id => byId.get(id))
        .filter((p): p is CircuitPart => !!p)
        .sort((a, b) => (degree.get(b.id.toLowerCase()) || 0) - (degree.get(a.id.toLowerCase()) || 0))
        .forEach(p => { if (!seen.has(p.id.toLowerCase())) queue.push(p); });
    }
  }
  parts
    .filter(p => !seen.has(p.id.toLowerCase()))
    .sort((a, b) => (degree.get(b.id.toLowerCase()) || 0) - (degree.get(a.id.toLowerCase()) || 0))
    .forEach(p => order.push(p));

  // Grid cells sized to the largest part so nothing overlaps
  const maxW = Math.max(...parts.map(p => getPartSize(p.type).w));
  const maxH = Math.max(...parts.map(p => getPartSize(p.type).h));
  const cellW = Math.max(300, maxW + 110);
  const cellH = Math.max(220, maxH + 120);

  const cellOf = new Map<string, { cx: number; cy: number }>();
  const occupied = new Set<string>();
  const cellKey = (x: number, y: number) => `${x},${y}`;

  order.forEach((part, idx) => {
    const key = part.id.toLowerCase();
    let chosen = { cx: 0, cy: 0 };
    if (idx > 0) {
      const placedNeighbours = [...(adjacency.get(key) || [])]
        .map(id => cellOf.get(id))
        .filter((c): c is { cx: number; cy: number } => !!c);
      const rootCell = cellOf.get((root as CircuitPart).id.toLowerCase()) || { cx: 0, cy: 0 };
      let bestScore = Infinity;
      // Expand search rings until a free cell is found
      for (let radius = 0; radius <= order.length + 2 && bestScore === Infinity; radius++) {
        for (let cy = -radius; cy <= radius; cy++) {
          for (let cx = -radius; cx <= radius; cx++) {
            if (Math.max(Math.abs(cx), Math.abs(cy)) !== radius) continue;
            if (occupied.has(cellKey(cx, cy))) continue;
            let score = Math.abs(cx - rootCell.cx) + Math.abs(cy - rootCell.cy); // mild pull to root
            placedNeighbours.forEach(n => {
              score += (Math.abs(cx - n.cx) + Math.abs(cy - n.cy)) * 4; // strong pull to neighbours
            });
            score += (Math.abs(cy) * 0.01) + (Math.abs(cx) * 0.001); // deterministic tie-break
            if (score < bestScore) { bestScore = score; chosen = { cx, cy }; }
          }
        }
      }
    }
    cellOf.set(key, chosen);
    occupied.add(cellKey(chosen.cx, chosen.cy));
  });

  let minCx = Infinity;
  let minCy = Infinity;
  cellOf.forEach(c => { minCx = Math.min(minCx, c.cx); minCy = Math.min(minCy, c.cy); });

  return {
    layout: 'auto',
    parts: parts.map(p => {
      const size = getPartSize(p.type);
      const cell = cellOf.get(p.id.toLowerCase()) || { cx: 0, cy: 0 };
      return {
        ...p,
        left: (cell.cx - minCx) * cellW + LAYOUT_MARGIN + (cellW - size.w) / 2,
        top: (cell.cy - minCy) * cellH + LAYOUT_MARGIN + (cellH - size.h) / 2,
      };
    }),
  };
}

// ─── Bounds & fit-to-view ─────────────────────────────────────────────────────

export interface CircuitBounds { minX: number; minY: number; width: number; height: number }

export function computeBounds(parts: CircuitPart[]): CircuitBounds {
  if (parts.length === 0) return { minX: 0, minY: 0, width: 800, height: 600 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  parts.forEach(p => {
    const s = getPartSize(p.type);
    const l = p.left || 0;
    const t = p.top || 0;
    minX = Math.min(minX, l);
    minY = Math.min(minY, t);
    maxX = Math.max(maxX, l + s.w);
    maxY = Math.max(maxY, t + s.h);
  });
  // Extra room so routed wires (which dip outside part boxes) stay visible
  const pad = 90;
  return {
    minX: minX - pad,
    minY: minY - pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  };
}

export interface ViewTransform { zoom: number; panX: number; panY: number }

/** Transform that fits bounds into a viewport (with padding), centered. */
export function fitTransform(bounds: CircuitBounds, viewportW: number, viewportH: number, padding = 24): ViewTransform {
  if (!viewportW || !viewportH || bounds.width <= 0 || bounds.height <= 0) {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  const availW = Math.max(1, viewportW - padding * 2);
  const availH = Math.max(1, viewportH - padding * 2);
  const zoom = Math.min(1.5, Math.max(0.05, Math.min(availW / bounds.width, availH / bounds.height)));
  return {
    zoom,
    panX: (viewportW - bounds.width * zoom) / 2 - bounds.minX * zoom,
    panY: (viewportH - bounds.height * zoom) / 2 - bounds.minY * zoom,
  };
}

// ─── Wire routing ─────────────────────────────────────────────────────────────

export interface Point { x: number; y: number }
export type ExitDir = { dx: number; dy: number };

/** Dominant-axis direction from a part's center out through one of its pins. */
export function exitDirection(pin: Point, center: Point): ExitDir {
  const dx = pin.x - center.x;
  const dy = pin.y - center.y;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return { dx: 0, dy: 1 };
  if (Math.abs(dx) >= Math.abs(dy)) return { dx: dx >= 0 ? 1 : -1, dy: 0 };
  return { dx: 0, dy: dy >= 0 ? 1 : -1 };
}

const WIRE_COLOR_MAP: Record<string, string> = {
  red: '#ff4444',
  black: '#9aa4b2', // lightened so ground wires stay visible on the dark canvas
  green: '#44ff88',
  blue: '#44aaff',
  yellow: '#ffd740',
  orange: '#ff9100',
  purple: '#e040fb',
  brown: '#c98a5a',
  white: '#eeeeee',
  gray: '#9aa4b2',
  grey: '#9aa4b2',
};

const WIRE_PALETTE = ['#00e676', '#ff5252', '#40c4ff', '#ffab40', '#e040fb', '#69f0ae', '#ff6e40', '#7c4dff'];

export function resolveWireColor(color: string, index: number): string {
  const c = (color || '').trim().toLowerCase();
  if (c.startsWith('#')) return color.trim();
  if (WIRE_COLOR_MAP[c]) return WIRE_COLOR_MAP[c];
  return WIRE_PALETTE[index % WIRE_PALETTE.length];
}

/** Keep a label box fully inside the canvas (with padding) so text is never
 *  clipped at the diagram edge. */
export function clampLabelBox(center: Point, w: number, h: number, canvasW: number, canvasH: number, pad = 4): Point {
  return {
    x: Math.max(w / 2 + pad, Math.min(canvasW - w / 2 - pad, center.x)),
    y: Math.max(h / 2 + pad, Math.min(canvasH - h / 2 - pad, center.y)),
  };
}

/** Approximate rendered size of a monospace wire label, including padding for its halo box. */
export function estimateLabelSize(text: string, fontSize = 9): { w: number; h: number } {
  return { w: Math.ceil(text.length * fontSize * 0.62) + 10, h: fontSize + 6 };
}

export interface LabelBox { x: number; y: number; w: number; h: number }

/**
 * Nudge overlapping label boxes apart (label x/y are box centers).
 * Deterministic relaxation: each overlapping pair is pushed along its
 * smaller penetration axis, half each. Returns adjusted centers in input order.
 */
export function resolveLabelCollisions(labels: LabelBox[]): Point[] {
  const pos = labels.map(l => ({ x: l.x, y: l.y }));
  const pad = 3;
  for (let pass = 0; pass < 16; pass++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const dx = pos[j].x - pos[i].x;
        const dy = pos[j].y - pos[i].y;
        const overlapX = (labels[i].w + labels[j].w) / 2 + pad - Math.abs(dx);
        const overlapY = (labels[i].h + labels[j].h) / 2 + pad - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapY <= overlapX) {
            const push = overlapY / 2 + 0.5;
            const dir = dy >= 0 ? 1 : -1;
            pos[i].y -= push * dir;
            pos[j].y += push * dir;
          } else {
            const push = overlapX / 2 + 0.5;
            const dir = dx >= 0 ? 1 : -1;
            pos[i].x -= push * dir;
            pos[j].x += push * dir;
          }
        }
      }
    }
    if (!moved) break;
  }
  return pos;
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Label center for a routed path: offset perpendicular off the longest
 *  segment, shifted along it by stagger (see routeWire). */
function labelOnPath(pts: Point[], stagger: number, labelWidth: number, fontSize: number, a: Point, b: Point): Point {
  const labelH = fontSize + 6;
  let label: Point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - labelH / 2 - 3 };
  let longest = -1;
  let longestIdx = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
    if (len > longest) { longest = len; longestIdx = i; }
  }
  if (longestIdx >= 0) {
    const p = pts[longestIdx];
    const q = pts[longestIdx + 1];
    let frac = 0.5;
    if (longest > 60) {
      frac = Math.min(0.78, Math.max(0.22, 0.5 + ((stagger % 5) - 2) * 0.07));
    }
    const mx = p.x + (q.x - p.x) * frac;
    const my = p.y + (q.y - p.y) * frac;
    if (Math.abs(q.y - p.y) < Math.abs(q.x - p.x)) {
      label = { x: mx, y: my - labelH / 2 - 3 }; // horizontal run: sit above it
    } else {
      label = { x: mx + labelWidth / 2 + 7, y: my }; // vertical run: sit right of it
    }
  }
  return label;
}

function pointsToPath(pts: Point[]): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${Math.round(p.x * 10) / 10} ${Math.round(p.y * 10) / 10}`).join(' ');
}

/**
 * Route a wire between two pins as an orthogonal path with short exit stubs
 * leaving each part along its pin's outward edge. `stagger` (0-based count
 * of wires already using these pins) fans parallel wires apart near the
 * parts instead of growing a global detour per wire index.
 *
 * The returned label is the CENTER of the label box, offset perpendicular
 * off the longest segment (above a horizontal run, right of a vertical one)
 * and shifted along that segment by stagger so parallel-wire labels don't
 * stack at the same spot. Pass the estimated labelWidth/fontSize so the
 * halo box clears the wire.
 */
export function routeWire(a: Point, b: Point, aCenter: Point, bCenter: Point, stagger = 0, labelWidth = 0, fontSize = 9): { path: string; label: Point; points: Point[] } {
  const dirA = exitDirection(a, aCenter);
  const dirB = exitDirection(b, bCenter);
  const stub = 18 + Math.min(stagger, 6) * 8;
  const a2: Point = { x: a.x + dirA.dx * stub, y: a.y + dirA.dy * stub };
  const b2: Point = { x: b.x + dirB.dx * stub, y: b.y + dirB.dy * stub };

  const pts: Point[] = [a, a2];
  const aHoriz = dirA.dy === 0;
  const bHoriz = dirB.dy === 0;
  if (aHoriz && bHoriz) {
    const midY = (a2.y + b2.y) / 2;
    pts.push({ x: a2.x, y: midY }, { x: b2.x, y: midY });
  } else if (!aHoriz && !bHoriz) {
    const midX = (a2.x + b2.x) / 2;
    pts.push({ x: midX, y: a2.y }, { x: midX, y: b2.y });
  } else if (aHoriz) {
    pts.push({ x: b2.x, y: a2.y });
  } else {
    pts.push({ x: a2.x, y: b2.y });
  }
  pts.push(b2, b);

  // Drop duplicate / collinear-ish consecutive points
  const clean = pts.filter((p, i) => i === 0 || Math.abs(p.x - pts[i - 1].x) > 0.5 || Math.abs(p.y - pts[i - 1].y) > 0.5);

  return {
    path: pointsToPath(clean),
    label: labelOnPath(clean, stagger, labelWidth, fontSize, a, b),
    points: clean,
  };
}

/** 10-color choice palette for click-to-recolor (wires + colorable parts). */
export const WIRE_COLOR_CHOICES = [
  '#ff5252', '#ff9100', '#ffd740', '#69f0ae', '#00e5ff',
  '#40c4ff', '#7c4dff', '#ff4081', '#eeeeee', '#9aa4b2',
];

/** Part types whose Wokwi element accepts a `color` attribute. */
export const COLORABLE_PART_TYPES = new Set([
  'wokwi-led', 'wokwi-rgb-led', 'wokwi-neopixel', 'wokwi-neopixel-matrix',
  'wokwi-led-ring', 'wokwi-led-bar-graph',
]);

/** Stable override key for a wire, direction-independent. */
export function wireOverrideKey(from: string, to: string): string {
  return [from.toLowerCase(), to.toLowerCase()].sort().join('|');
}

function congestionCellKey(x: number, y: number): string {
  return `${Math.floor(x / 8)},${Math.floor(y / 8)}`;
}

/** Record a routed wire's cells so subsequent wires steer into free lanes
 *  instead of overlapping it (pass the same Map to routeWireAvoiding). */
export function markWireCongestion(points: Point[], congestion: Map<string, number>): void {
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i], q = points[i + 1];
    const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    const steps = Math.max(1, Math.round(len / 4));
    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const key = congestionCellKey(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t);
      congestion.set(key, (congestion.get(key) || 0) + 1);
    }
  }
}

/**
 * Like routeWire, but the path bends around component rectangles instead of
 * crossing them — Wokwi-style. A* over a Hanan grid (endpoint + obstacle-edge
 * coordinates) with a bend penalty; forced exit stubs at both pins. Falls
 * back to routeWire if no obstacle-free path exists.
 */
export function routeWireAvoiding(
  a: Point, b: Point, aCenter: Point, bCenter: Point,
  obstacles: Rect[], stagger = 0, labelWidth = 0, fontSize = 9,
  congestion?: Map<string, number>,
): { path: string; label: Point; points: Point[] } {
  const fallback = () => routeWire(a, b, aCenter, bCenter, stagger, labelWidth, fontSize);
  if (!obstacles.length) return fallback();

  const dirA = exitDirection(a, aCenter);
  const dirB = exitDirection(b, bCenter);
  const baseStub = 18 + Math.min(stagger, 6) * 8;

  const solve = (margin: number, stubLen: number): Point[] | null => {
    const a2: Point = { x: a.x + dirA.dx * stubLen, y: a.y + dirA.dy * stubLen };
    const b2: Point = { x: b.x + dirB.dx * stubLen, y: b.y + dirB.dy * stubLen };
    const inflated = obstacles.map(o => ({ x: o.x - margin, y: o.y - margin, w: o.w + margin * 2, h: o.h + margin * 2 }));
    const insideAny = (p: Point) => inflated.some(r => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h);
    if (insideAny(a2) || insideAny(b2)) return null;

    const round1 = (v: number) => Math.round(v * 10) / 10;
    // Parallel lanes 9px outside each obstacle edge give later wires a
    // separate corridor instead of drawing exactly on top of earlier ones
    // (skipped for very crowded boards to bound the grid size).
    const lane = (v: number) => (inflated.length <= 10 ? [v - 9, v + 9] : []);
    const xs = [...new Set([a2.x, b2.x, ...inflated.flatMap(r => [r.x, r.x + r.w, ...lane(r.x), ...lane(r.x + r.w)])].map(round1))].sort((p, q) => p - q);
    const ys = [...new Set([a2.y, b2.y, ...inflated.flatMap(r => [r.y, r.y + r.h, ...lane(r.y), ...lane(r.y + r.h)])].map(round1))].sort((p, q) => p - q);
    const startIx = xs.indexOf(round1(a2.x));
    const startIy = ys.indexOf(round1(a2.y));
    const goalIx = xs.indexOf(round1(b2.x));
    const goalIy = ys.indexOf(round1(b2.y));
    if (startIx < 0 || startIy < 0 || goalIx < 0 || goalIy < 0) return null;

    const pointBlocked = (ix: number, iy: number) => insideAny({ x: xs[ix], y: ys[iy] });
    const segmentBlocked = (ix1: number, iy1: number, ix2: number, iy2: number) => {
      const x1 = xs[ix1], y1 = ys[iy1], x2 = xs[ix2], y2 = ys[iy2];
      return inflated.some(r => {
        if (y1 === y2) {
          if (!(y1 > r.y && y1 < r.y + r.h)) return false;
          const lo = Math.max(Math.min(x1, x2), r.x);
          const hi = Math.min(Math.max(x1, x2), r.x + r.w);
          return hi > lo;
        }
        if (!(x1 > r.x && x1 < r.x + r.w)) return false;
        const lo = Math.max(Math.min(y1, y2), r.y);
        const hi = Math.min(Math.max(y1, y2), r.y + r.h);
        return hi > lo;
      });
    };

    // A* over (ix, iy, entryDir); dir 0..3 = E,S,W,N steps, 4 = start
    const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
    const BEND = 16;
    const key = (ix: number, iy: number, d: number) => `${ix},${iy},${d}`;
    const dist = new Map<string, number>();
    const cameFrom = new Map<string, string>();
    const startKey = key(startIx, startIy, 4);
    dist.set(startKey, 0);
    // Binary-heap open list (grid can reach ~50×50 with lane coordinates)
    type OpenNode = { k: string; ix: number; iy: number; d: number; f: number; seq: number };
    const heap: OpenNode[] = [];
    let seq = 0;
    const heapPush = (n: OpenNode) => {
      heap.push(n);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p].f < heap[i].f || (heap[p].f === heap[i].f && heap[p].seq < heap[i].seq)) break;
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p;
      }
    };
    const heapPop = (): OpenNode => {
      const top = heap[0];
      const last = heap.pop() as OpenNode;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && (heap[l].f < heap[m].f || (heap[l].f === heap[m].f && heap[l].seq < heap[m].seq))) m = l;
          if (r < heap.length && (heap[r].f < heap[m].f || (heap[r].f === heap[m].f && heap[r].seq < heap[m].seq))) m = r;
          if (m === i) break;
          const tmp = heap[i]; heap[i] = heap[m]; heap[m] = tmp; i = m;
        }
      }
      return top;
    };
    heapPush({ k: startKey, ix: startIx, iy: startIy, d: 4, f: Math.abs(b2.x - a2.x) + Math.abs(b2.y - a2.y), seq: seq++ });
    let goalKey: string | null = null;

    const congestionCost = (ix1: number, iy1: number, ix2: number, iy2: number, stepLen: number): number => {
      if (!congestion || !congestion.size) return 0;
      let extra = 0;
      const samples = Math.max(1, Math.round(stepLen / 4));
      for (let s = 1; s <= samples; s++) {
        const t = s / samples;
        const px = xs[ix1] + (xs[ix2] - xs[ix1]) * t;
        const py = ys[iy1] + (ys[iy2] - ys[iy1]) * t;
        extra += (congestion.get(congestionCellKey(px, py)) || 0) * 7;
      }
      return extra;
    };

    while (heap.length) {
      const cur = heapPop();
      const curDist = dist.get(cur.k) ?? Infinity;
      const heuristic = Math.abs(xs[goalIx] - xs[cur.ix]) + Math.abs(ys[goalIy] - ys[cur.iy]);
      if (curDist + heuristic > cur.f + 0.5) continue;
      if (cur.ix === goalIx && cur.iy === goalIy) { goalKey = cur.k; break; }

      for (let d = 0; d < 4; d++) {
        const nix = cur.ix + DIRS[d][0];
        const niy = cur.iy + DIRS[d][1];
        if (nix < 0 || niy < 0 || nix >= xs.length || niy >= ys.length) continue;
        if (pointBlocked(nix, niy)) continue;
        if (segmentBlocked(cur.ix, cur.iy, nix, niy)) continue;
        const stepLen = Math.abs(xs[nix] - xs[cur.ix]) + Math.abs(ys[niy] - ys[cur.iy]);
        const bend = cur.d !== 4 && cur.d !== d ? BEND : 0;
        const nd = curDist + stepLen + bend + congestionCost(cur.ix, cur.iy, nix, niy, stepLen);
        const nk = key(nix, niy, d);
        if (nd < (dist.get(nk) ?? Infinity)) {
          dist.set(nk, nd);
          cameFrom.set(nk, cur.k);
          heapPush({ k: nk, ix: nix, iy: niy, d, f: nd + Math.abs(xs[goalIx] - xs[nix]) + Math.abs(ys[goalIy] - ys[niy]), seq: seq++ });
        }
      }
    }
    if (!goalKey) return null;

    const gridPts: Point[] = [];
    let kk: string | undefined = goalKey;
    while (kk) {
      const [ix, iy] = kk.split(',').map(Number);
      gridPts.push({ x: xs[ix], y: ys[iy] });
      kk = cameFrom.get(kk);
    }
    gridPts.reverse();
    return [a, ...gridPts, b];
  };

  // Prefer generous clearance; tighten margin/stub only if a pin sits too
  // close to a neighbour for the stricter configuration to be usable.
  const attempts: Array<[number, number]> = [
    [10, baseStub],
    [5, baseStub],
    [5, Math.max(12, baseStub * 0.55)],
    [3, Math.max(12, baseStub * 0.55)],
  ];
  for (const [margin, stubLen] of attempts) {
    const raw = solve(margin, stubLen);
    if (!raw) continue;
    const pts: Point[] = [];
    raw.forEach(p => {
      const last = pts[pts.length - 1];
      if (!last || Math.abs(p.x - last.x) > 0.5 || Math.abs(p.y - last.y) > 0.5) pts.push(p);
    });
    const clean = pts.filter((p, i) => {
      if (i === 0 || i === pts.length - 1) return true;
      const prev = pts[i - 1], next = pts[i + 1];
      const collinear =
        (Math.abs(prev.x - p.x) < 0.5 && Math.abs(next.x - p.x) < 0.5) ||
        (Math.abs(prev.y - p.y) < 0.5 && Math.abs(next.y - p.y) < 0.5);
      return !collinear;
    });
    return {
      path: pointsToPath(clean),
      label: labelOnPath(clean, stagger, labelWidth, fontSize, a, b),
      points: clean,
    };
  }
  return fallback();
}

// ─── Full parse pipeline ──────────────────────────────────────────────────────

/**
 * Parse + validate a circuit JSON string. Never throws: malformed input is
 * reported via `parseError`/`issues` so the UI can explain what happened
 * instead of silently showing an empty diagram. Duplicate parts/wires,
 * self-wires and wires referencing missing parts are dropped with a warning.
 */
export function parseCircuit(circuitJson: string | null): ParsedCircuit {
  const empty: ParsedCircuit = { parts: [], connections: [], issues: [], unsupported: false, parseError: null, layout: 'none' };
  if (!circuitJson || !circuitJson.trim()) return empty;
  if (circuitJson.trim() === 'UNSUPPORTED') return { ...empty, unsupported: true };

  let parsed: any;
  try {
    parsed = JSON.parse(circuitJson);
  } catch (e: any) {
    return { ...empty, parseError: `Circuit JSON is not valid: ${e?.message || e}` };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.parts)) {
    return { ...empty, parseError: 'Circuit JSON has no "parts" array.' };
  }

  const issues: CircuitIssue[] = [];

  // Validate + dedupe parts
  const seenIds = new Set<string>();
  const parts: CircuitPart[] = [];
  (parsed.parts as any[]).forEach((raw, i) => {
    if (!raw || typeof raw !== 'object' || raw.id == null || raw.type == null) {
      issues.push({ kind: 'warning', message: `Part #${i + 1} is missing an id or type and was dropped.` });
      return;
    }
    const id = String(raw.id);
    const key = id.toLowerCase();
    if (seenIds.has(key)) {
      issues.push({ kind: 'warning', message: `Duplicate part id "${id}" — only the first occurrence is shown.` });
      return;
    }
    seenIds.add(key);
    const type = String(raw.type);
    if (!TYPE_TO_TAG[type]) {
      issues.push({ kind: 'warning', message: `"${id}" (${type}) is not a supported part type — shown as a placeholder box.` });
    }
    parts.push({
      id,
      type,
      top: Number.isFinite(raw.top) ? raw.top : undefined,
      left: Number.isFinite(raw.left) ? raw.left : undefined,
      rotate: Number.isFinite(raw.rotate) ? raw.rotate : undefined,
      attrs: raw.attrs && typeof raw.attrs === 'object' ? raw.attrs : undefined,
    });
  });

  // Validate connections
  const rawConns: any[] = Array.isArray(parsed.connections) ? parsed.connections : [];
  const connections: CircuitConnection[] = [];
  const seenWires = new Set<string>();
  rawConns.forEach((raw, i) => {
    const conn = normalizeConnection(raw);
    if (!conn) {
      issues.push({ kind: 'warning', message: `Wire #${i + 1} could not be read and was dropped.` });
      return;
    }
    const fromPart = conn.from.split(':')[0].toLowerCase();
    const toPart = conn.to.split(':')[0].toLowerCase();
    if (!seenIds.has(fromPart) || !seenIds.has(toPart)) {
      const missing = !seenIds.has(fromPart) ? conn.from.split(':')[0] : conn.to.split(':')[0];
      issues.push({ kind: 'warning', message: `Wire "${conn.from}" → "${conn.to}" dropped: part "${missing}" is not in the diagram.` });
      return;
    }
    if (conn.from.toLowerCase() === conn.to.toLowerCase()) {
      issues.push({ kind: 'warning', message: `Wire "${conn.from}" → "${conn.to}" dropped: both ends are the same pin.` });
      return;
    }
    const wireKey = [conn.from.toLowerCase(), conn.to.toLowerCase()].sort().join('|');
    if (seenWires.has(wireKey)) {
      issues.push({ kind: 'warning', message: `Duplicate wire "${conn.from}" → "${conn.to}" dropped.` });
      return;
    }
    seenWires.add(wireKey);
    connections.push(conn);
  });

  const { parts: laidOut, layout } = computeLayout(parts, connections);
  if (layout === 'auto' && parts.length > 1 && parts.every(p => Number.isFinite(p.left) && Number.isFinite(p.top))) {
    issues.push({ kind: 'warning', message: 'The generated part positions overlap, so an auto-layout was applied instead.' });
  }

  return { parts: laidOut, connections, issues, unsupported: false, parseError: null, layout };
}
