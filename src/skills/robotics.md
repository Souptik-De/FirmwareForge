# Robotics & Motor Control

## DC Motor Control

### L298N Dual H-Bridge
```cpp
// L298N Motor Control
#define IN1 26
#define IN2 27
#define ENA 14  // PWM pin

void motorForward(int speed) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  analogWrite(ENA, speed);  // 0-255
}

void motorReverse(int speed) {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  analogWrite(ENA, speed);
}

void motorStop() {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
}
```

**Wiring:**
- ENA → PWM pin (ESP32: GPIO14)
- IN1 → GPIO26, IN2 → GPIO27
- VCC → 6-12V, GND → common ground

### L293D Motor Shield (Arduino)
```cpp
#include <AFMotor.h>
AF_DCMotor motor(1);  // Motor port 1

void setup() {
  motor.setSpeed(200);
}

void loop() {
  motor.run(FORWARD);
  delay(2000);
  motor.run(BACKWARD);
  delay(2000);
  motor.run(RELEASE);
}
```

---

## Encoders

### Quadrature Encoder (interrupt-based)
```cpp
#define ENC_A 2
#define ENC_B 3

volatile long encoderCount = 0;

void encoderISR() {
  if (digitalRead(ENC_B) == HIGH) encoderCount++;
  else encoderCount--;
}

void setup() {
  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(ENC_A), encoderISR, RISING);
}
```

---

## PID Control

```cpp
float Kp = 1.0, Ki = 0.05, Kd = 0.1;
float setpoint = 0, input = 0, output = 0;
float prevError = 0, integral = 0;
unsigned long lastTime = 0;

float computePID(float sp, float pv) {
  unsigned long now = millis();
  float dt = (now - lastTime) / 1000.0;
  lastTime = now;

  float error = sp - pv;
  integral += error * dt;
  float derivative = (error - prevError) / dt;
  prevError = error;

  return Kp * error + Ki * integral + Kd * derivative;
}
```

**Tuning guide:**
1. Start with Kp only, increase until oscillation
2. Add Kd to dampen oscillation
3. Add Ki to eliminate steady-state error

---

## Stepper Motors

### A4988 Driver
```cpp
#include <AccelStepper.h>

#define STEP_PIN 4
#define DIR_PIN  5

AccelStepper stepper(AccelStepper::DRIVER, STEP_PIN, DIR_PIN);

void setup() {
  stepper.setMaxSpeed(1000);
  stepper.setAcceleration(200);
}

void loop() {
  stepper.moveTo(800);  // 200 steps/rev × 4 microsteps
  stepper.run();
}
```

**Pin conflict notes:**
- STEP/DIR must be digital pins
- On ESP32, avoid GPIO 0, 2, 12 (boot-sensitive)
- Enable pin pulls low to enable driver
