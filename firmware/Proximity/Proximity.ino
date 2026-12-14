#include <TFT_eSPI.h>
#include <SPI.h>
#include <WiFi.h>
#include <WebSocketsClient.h>

// NETWORK CONFIGURATION

const char* ssid = "YOUR_WIFI";
const char* password = "YOUR_WIFI_PW";

const char* serverIP = "YOUR_SERVER_IP";
const int serverPort = 3000;

WebSocketsClient webSocket;
bool wifiConnected = false;

// HARDWARE CONFIGURATION

#define TRIG_PIN 12
#define ECHO_PIN 13
#define RIGHT_BUTTON 35
#define LEFT_BUTTON 0
#define BACKLIGHT_PIN 4

TFT_eSPI tft = TFT_eSPI();

// DISTANCE CALIBRATION

const float MIN_DISTANCE = 3.26;
const float MAX_DISTANCE = 10.38;

const float ENDPOINT_MARGIN = 0.50;
const float ENDPOINT_HYSTERESIS = 0.25;

const float LOUD_DISTANCE = MIN_DISTANCE + ENDPOINT_MARGIN;

const float QUIET_DISTANCE = MAX_DISTANCE - ENDPOINT_MARGIN;

const float MIN_VOLUME = 0.0;
const float MAX_VOLUME = 100.0;

// INSTRUMENT CONFIGURATION

const int NUM_INSTRUMENTS = 10;

const char* instruments[] = {
  "Violin I",
  "Violin II",
  "Viola",
  "Cello",
  "Double Bass",
  "Flute",
  "Oboe",
  "Clarinet",
  "Bassoon",
  "French Horn"
};

const char* line1[] = {
  "Violin", "Violin", "Viola", "Cello",
  "Double", "Flute", "Oboe", "Clarinet",
  "Bassoon", "French"
};

const char* line2[] = {
  "I", "II", "", "", "Bass",
  "", "", "", "", "Horn"
};

float volumes[NUM_INSTRUMENTS];

int selected = 0;

// SENSOR CONFIGURATION

const int FILTER_SIZE = 5;

float distanceBuffer[FILTER_SIZE];

int bufferIndex = 0;
int bufferCount = 0;

float smoothedDistance = 0;
float referenceDistance = 0;

bool initialized = false;
bool knobActive = false;

const float SMOOTHING = 0.40;
const float MOVEMENT_THRESHOLD = 0.30;
const float VOLUME_THRESHOLD = 3.0;

unsigned long lastMeasurement = 0;
const unsigned long SENSOR_INTERVAL = 60;

unsigned long selectionTime = 0;
const unsigned long SELECTION_SETTLE = 300;

int endpointState = 0;

// BUTTON CONFIGURATION

bool lastRight = HIGH;
bool lastLeft = HIGH;

unsigned long lastButtonPress = 0;
const unsigned long BUTTON_DEBOUNCE = 200;

// NETWORK MESSAGES

void sendVolume(int instrument) {

  if (WiFi.status() != WL_CONNECTED || !webSocket.isConnected()) {
    return;
  }

  char message[100];

  snprintf(message, sizeof(message), "{\"instrument\":%d,\"volume\":%.1f}", instrument, volumes[instrument]);

  webSocket.sendTXT(message);
}

void sendSelection() {

  if (WiFi.status() != WL_CONNECTED || !webSocket.isConnected()) {
    return;
  }

  char message[100];

  snprintf(message, sizeof(message), "{\"selected\":%d}", selected);

  webSocket.sendTXT(message);
}

void syncAllVolumes() {

  for (int i = 0; i < NUM_INSTRUMENTS; i++) {
    sendVolume(i);
  }

  sendSelection();

  Serial.println("All volumes synchronized");
}

// WEBSOCKET EVENTS

void webSocketEvent(WStype_t type, uint8_t* payload, size_t length) {

  switch (type) {

    case WStype_CONNECTED:
      Serial.println("WebSocket connected!");
      syncAllVolumes();
      break;

    case WStype_DISCONNECTED:
      Serial.println("WebSocket disconnected");
      break;

    case WStype_ERROR:
      Serial.println("WebSocket error");
      break;

    default:
      break;
  }
}

// TFT DISPLAY

void drawInstrument() {

  tft.fillScreen(TFT_BLACK);

  tft.setFreeFont(&FreeSerif12pt7b);

  tft.setTextColor(
    tft.color565(245, 242, 232),
    TFT_BLACK
  );

  tft.setTextDatum(MC_DATUM);

  int centerX = tft.width() / 2;
  int centerY = tft.height() / 2;

  if (strlen(line2[selected]) == 0) {

    tft.drawString(line1[selected], centerX, centerY);

  } else {

    tft.drawString(line1[selected], centerX, centerY - 15);

    tft.drawString(line2[selected], centerX, centerY + 15);
  }
}

// ULTRASONIC SENSOR

float readDistance() {

  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);

  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);

  digitalWrite(TRIG_PIN, LOW);

  unsigned long duration =
    pulseIn(ECHO_PIN, HIGH, 30000);

  if (duration == 0) {
    return -1;
  }

  return duration * 0.0343 / 2.0;
}

// MEDIAN FILTER

float medianFilter(float distance) {

  distanceBuffer[bufferIndex] = distance;

  bufferIndex = (bufferIndex + 1) % FILTER_SIZE;

  if (bufferCount < FILTER_SIZE) {
    bufferCount++;
  }

  float sorted[FILTER_SIZE];

  for (int i = 0; i < bufferCount; i++) {
    sorted[i] = distanceBuffer[i];
  }

  // Sort readings
  for (int i = 0; i < bufferCount - 1; i++) {

    for (int j = i + 1; j < bufferCount; j++) {

      if (sorted[j] < sorted[i]) {

        float temp = sorted[i];
        sorted[i] = sorted[j];
        sorted[j] = temp;
      }
    }
  }

  if (bufferCount % 2 == 0) {
    return (sorted[bufferCount / 2 - 1] + sorted[bufferCount / 2]) / 2.0;
  }

  return sorted[bufferCount / 2];
}

// VOLUME MAPPING WITH ENDPOINT HYSTERESIS

float getVolume(float distance) {

  if (endpointState == 1) {

    if (distance <= LOUD_DISTANCE + ENDPOINT_HYSTERESIS) {
      return 100.0;
    }

    endpointState = 0;
  }

  if (endpointState == -1) {

    if (distance >= QUIET_DISTANCE - ENDPOINT_HYSTERESIS) {
      return 0.0;
    }

    endpointState = 0;
  }

  // Snap to maximum
  if (distance <= LOUD_DISTANCE) {
    endpointState = 1;
    return 100.0;
  }

  // Snap to mute
  if (distance >= QUIET_DISTANCE) {
    endpointState = -1;
    return 0.0;
  }

  float ratio = (distance - LOUD_DISTANCE) / (QUIET_DISTANCE - LOUD_DISTANCE);
  ratio = constrain(ratio, 0.0f, 1.0f);
  return 100.0f * (1.0f - ratio);
}

// BUTTON NAVIGATION

void handleButton() {

  bool right = digitalRead(RIGHT_BUTTON);
  bool left = digitalRead(LEFT_BUTTON);

  int previous = selected;

  if (millis() - lastButtonPress > BUTTON_DEBOUNCE) {

    if (right == LOW && lastRight == HIGH) {

      selected = (selected + 1) % NUM_INSTRUMENTS;

      lastButtonPress = millis();

    } else if (left == LOW && lastLeft == HIGH) {

      selected = (selected - 1 + NUM_INSTRUMENTS) % NUM_INSTRUMENTS;
      lastButtonPress = millis();
    }
  }

  lastRight = right;
  lastLeft = left;

  if (selected != previous) {

    referenceDistance = smoothedDistance;

    knobActive = false;
    endpointState = 0;

    selectionTime = millis();

    drawInstrument();
    sendSelection();

    Serial.print("Selected: ");
    Serial.println(instruments[selected]);

    Serial.print("Stored volume: ");
    Serial.print(volumes[selected], 1);
    Serial.println("%");
  }
}

// SENSOR AND VOLUME CONTROL

void handleSensor() {

  if (millis() - lastMeasurement < SENSOR_INTERVAL) {
    return;
  }

  lastMeasurement = millis();

  float rawDistance = readDistance();

  if (rawDistance < 2 || rawDistance > 20) {
    return;
  }

  float filteredDistance = medianFilter(rawDistance);

  if (!initialized) {

    smoothedDistance = filteredDistance;
    referenceDistance = filteredDistance;

    initialized = true;

    return;
  }

  // Exponential smoothing
  smoothedDistance = SMOOTHING * filteredDistance + (1.0 - SMOOTHING) * smoothedDistance;

  if (millis() - selectionTime < SELECTION_SETTLE) {
    referenceDistance = smoothedDistance;
    return;
  }

  if (!knobActive) {

    if (abs(smoothedDistance - referenceDistance) < MOVEMENT_THRESHOLD) {
      return;
    }

    knobActive = true;
  }

  float newVolume = getVolume(smoothedDistance);
  newVolume = roundf(newVolume);

  bool reachedEndpoint = newVolume == 0.0 || newVolume == 100.0;
  bool leavingEndpoint = volumes[selected] == 0.0 || volumes[selected] == 100.0;

  float difference = abs(newVolume - volumes[selected]);

  // Suppress small fluctuations, but allow
  // exact 0% and 100% values
  if (difference > 0 && (difference >= VOLUME_THRESHOLD || reachedEndpoint || leavingEndpoint)) {

    volumes[selected] = newVolume;

    sendVolume(selected);

    Serial.print(instruments[selected]);

    Serial.print(" | Raw: ");
    Serial.print(rawDistance, 2);

    Serial.print(" | Filtered: ");
    Serial.print(smoothedDistance, 2);

    Serial.print(" cm | Volume: ");
    Serial.print(volumes[selected], 0);
    Serial.println("%");
  }
}

// NETWORK MANAGEMENT

void handleNetwork() {

  if (WiFi.status() == WL_CONNECTED) {

    if (!wifiConnected) {

      wifiConnected = true;

      Serial.println("Wi-Fi connected!");

      Serial.print("ESP32 IP: ");
      Serial.println(WiFi.localIP());

      webSocket.begin(serverIP, serverPort, "/");
      webSocket.onEvent(webSocketEvent);
      webSocket.setReconnectInterval(3000);

      Serial.println("Connecting to WebSocket...");
    }

    webSocket.loop();

  } else {

    if (wifiConnected) {
      wifiConnected = false;
      webSocket.disconnect();
      Serial.println("Wi-Fi disconnected");
    }
  }
}

// SETUP

void setup() {

  Serial.begin(115200);

  delay(500);

  Serial.println("Starting Proximity...");

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  digitalWrite(TRIG_PIN, LOW);

  pinMode(RIGHT_BUTTON, INPUT);
  pinMode(LEFT_BUTTON, INPUT_PULLUP);

  pinMode(BACKLIGHT_PIN, OUTPUT);
  digitalWrite(BACKLIGHT_PIN, HIGH);

  tft.init();
  tft.setRotation(0);

  Serial.println("Display initialized");

  // Initial instrument volumes
  for (int i = 0; i < NUM_INSTRUMENTS; i++) {
    volumes[i] = 64.0;
  }

  drawInstrument();
  Serial.println("Instrument volumes initialized");

  // Previously successful Wi-Fi method
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);

  Serial.print("Connecting to Wi-Fi");

  unsigned long startTime = millis();

  while (WiFi.status() != WL_CONNECTED) {

    delay(500);
    Serial.print(".");

    if (millis() - startTime > 30000) {

      Serial.println();
      Serial.println("Wi-Fi connection timed out");

      Serial.print("Wi-Fi status: ");
      Serial.println(WiFi.status());

      break;
    }
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println();
    Serial.println("Wi-Fi connection successful");
  }

  Serial.println("Proximity initialized");
}

// MAIN LOOP

void loop() {

  handleNetwork();
  handleButton();
  handleSensor();

  delay(5);
}