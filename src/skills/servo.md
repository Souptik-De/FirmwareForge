# Servo Motor Control

## Standard Servo (SG90, MG996R)

### Arduino
```cpp
#include <Servo.h>

Servo myServo;
#define SERVO_PIN 9   // Must be PWM-capable pin

void setup() {
  myServo.attach(SERVO_PIN);
}

void loop() {
  myServo.write(0);    // 0°
  delay(1000);
  myServo.write(90);   // 90°
  delay(1000);
  myServo.write(180);  // 180°
  delay(1000);
}
```

### ESP32 (use ESP32Servo library)
```cpp
#include <ESP32Servo.h>

Servo myServo;
#define SERVO_PIN 18   // Any GPIO on ESP32

void setup() {
  myServo.attach(SERVO_PIN, 500, 2400);  // min/max pulse width µs
  myServo.write(90);
}
```

---

## PWM Waveform
- Standard servo signal: 50 Hz (20ms period)
- Pulse width: 500µs (0°) → 1500µs (90°) → 2500µs (180°)
- Voltage: 4.8–6V (SG90), 6V (MG996R)

**⚠ Power Warning:**
- Do NOT power servo from Arduino 5V pin for loads > 1 servo
- Use an external 5V/2A supply with common GND

---

## Multiple Servos with PCA9685

```cpp
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>

Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver();
#define SERVOMIN  150   // pulse length count (0-4095)
#define SERVOMAX  600

void setup() {
  pwm.begin();
  pwm.setPWMFreq(60);
}

void setServoAngle(uint8_t channel, int angle) {
  int pulse = map(angle, 0, 180, SERVOMIN, SERVOMAX);
  pwm.setPWM(channel, 0, pulse);
}
```

**Wiring PCA9685:**
- SDA → A4 (Arduino) / GPIO21 (ESP32)
- SCL → A5 (Arduino) / GPIO22 (ESP32)
- VCC → 3.3V, V+ → 5-6V for servos

---

## Smooth Servo Movement

```cpp
void sweepTo(Servo &s, int target, int stepDelay = 15) {
  int current = s.read();
  int step = (target > current) ? 1 : -1;
  while (current != target) {
    current += step;
    s.write(current);
    delay(stepDelay);
  }
}
```
