# Sensors — Wiring & Code Patterns

## Ultrasonic Distance (HC-SR04)

```cpp
#define TRIG_PIN 12
#define ECHO_PIN 11

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
}

float getDistance() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);  // 30ms timeout
  if (duration == 0) return -1;  // timeout / out of range
  return duration * 0.0343 / 2;  // cm
}

void loop() {
  float dist = getDistance();
  Serial.printf("Distance: %.1f cm\n", dist);
  delay(100);
}
```

**Range:** 2 cm – 400 cm  
**Voltage:** 5V (use voltage divider on ECHO for 3.3V MCUs)

---

## IR Obstacle / Line Sensor

```cpp
#define IR_PIN 7

void setup() {
  pinMode(IR_PIN, INPUT);
}

void loop() {
  bool obstacle = (digitalRead(IR_PIN) == LOW);  // LOW = obstacle detected
}
```

**For analog IR (Sharp GP2Y0A21):**
```cpp
#define IR_ANALOG A0

float sharpDistance() {
  int raw = analogRead(IR_ANALOG);
  float voltage = raw * (5.0 / 1023.0);
  return 27.728 * pow(voltage, -1.2045);  // cm, calibrated for GP2Y0A21
}
```

---

## DHT22 Temperature & Humidity

```cpp
#include <DHT.h>

#define DHT_PIN  4
#define DHT_TYPE DHT22

DHT dht(DHT_PIN, DHT_TYPE);

void setup() {
  Serial.begin(115200);
  dht.begin();
}

void loop() {
  delay(2000);  // DHT22 needs 2s between reads
  float humidity    = dht.readHumidity();
  float temperature = dht.readTemperature();  // Celsius

  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("Failed to read DHT22!");
    return;
  }
  Serial.printf("Temp: %.1f°C  Humidity: %.1f%%\n", temperature, humidity);
}
```

**Wiring:**
- Pin 1 → VCC (3.3V or 5V)
- Pin 2 → DATA (with 10kΩ pullup to VCC)
- Pin 4 → GND

**⚠ Timing note:** DHT22 minimum sampling interval = 2 seconds

---

## BMP280 Pressure & Altitude

```cpp
#include <Wire.h>
#include <Adafruit_BMP280.h>

Adafruit_BMP280 bmp;

void setup() {
  Wire.begin();
  if (!bmp.begin(0x76)) {
    Serial.println("BMP280 not found!");
    while (1);
  }
}

void loop() {
  Serial.printf("Temp: %.2f°C  Pressure: %.2f hPa  Alt: %.2f m\n",
    bmp.readTemperature(), bmp.readPressure() / 100.0, bmp.readAltitude(1013.25));
  delay(1000);
}
```

**I2C address:** 0x76 (SDO→GND) or 0x77 (SDO→VCC)

---

## Voltage Mismatch Reference

| MCU     | GPIO Logic | 5V Sensor on Analog | Fix                      |
|---------|------------|----------------------|--------------------------|
| Arduino Uno  | 5V    | ✅ Direct           | —                        |
| ESP32   | 3.3V        | ⚠ 3.3V max ADC     | Voltage divider required |
| RPi Pico | 3.3V       | ⚠ 3.3V max         | Level shifter            |
