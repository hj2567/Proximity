# Proximity: A Tangible Orchestra

**Proximity** is an interactive musical installation that allows users to reshape an orchestral performance through physical movement. Using an ultrasonic distance sensor connected to an ESP32, users can select individual instruments and adjust their volume by moving a sliding knob along a track engraved with musical dynamics. The project uses fourteen synchronized recordings of Mozart's Symphony No. 40, organized into ten independently controllable instrument sections. A browser-based interface visualizes the orchestral balance through animated liquid forms that respond to changes in volume in real time.

## Project Demo

https://github.com/user-attachments/assets/ec5b7cef-1501-43e4-9fe9-9bdb8619f0d9

## Recreation

### What You Need

**Hardware**

- LILYGO TTGO T-Display ESP32
- HC-SR04 Ultrasonic Distance Sensor (3.3V-compatible version)
- 4 Female-to-Female Jumper Wires
- USB-C Cable
- 3D Printer and Filament
- Computer with Audio Output

**Software**

- [Arduino IDE](https://www.arduino.cc/en/software)
- [Google Chrome](https://www.google.com/chrome/)
- [Node.js](https://nodejs.org/en/download)

**Arduino Libraries**

- [TFT_eSPI](https://github.com/Bodmer/TFT_eSPI) by Bodmer
- [WebSockets](https://github.com/Links2004/arduinoWebSockets) by Markus Sattler
- WiFi (included with the ESP32 board package)

### Hardware Assembly

1. Clone or download this repository.
2. Download the [CAD files](./cad) provided in this repository.
3. Using a 3D printer, print the four enclosure components:
   - Base
   - Sensor and ESP32 Housing
   - Sliding Knob
   - End Stop
4. Connect the ultrasonic sensor to the ESP32 using four female-to-female jumper wires. Follow the pin connections below:

   <img width="790" height="402" alt="Screenshot 2026-12-14 at 8 40 48 PM" src="https://github.com/user-attachments/assets/61b9fa00-76a1-47c4-abbd-a1e552d4661c" />

5. Insert the ultrasonic sensor into the enclosure, aligning the transmitter and receiver with the two circular openings.
6. Insert the ESP32 into the friction-fit mounting slot at the top of the enclosure, with the USB-C port facing outward.
7. Insert the sliding knob into the track and attach the end stop.
8. Connect the ESP32 to your computer using a USB-C cable.

### Audio Dataset Setup

Proximity uses fourteen individual stereo recordings of Wolfgang Amadeus Mozart's Symphony No. 40 in G minor, K. 550, from The Spheres Dataset.

Due to their large file sizes, the audio recordings are not included in this repository and must be downloaded separately.

1. Visit [The Spheres Dataset on Zenodo](https://zenodo.org/records/17347681).
2. Download `TheSpheresDataset-StereoMix.zip`.
3. Extract the downloaded archive and locate the individual stereo recordings of Mozart's Symphony No. 40.
4. Create a folder named `audio` inside the [public](./public) directory.
5. Copy the fourteen FLAC recordings into the folder. Ensure that the filenames match the following structure exactly:

   ```
   public/
   └── audio/
       ├── Violin_1.flac
       ├── Violin_2.flac
       ├── Viola.flac
       ├── Cello.flac
       ├── Bass.flac
       ├── Flute.flac
       ├── Oboe_1.flac
       ├── Oboe_2.flac
       ├── Clarinet_1.flac
       ├── Clarinet_2.flac
       ├── Bassoon_1.flac
       ├── Bassoon_2.flac
       ├── Horn_1.flac
       └── Horn_2.flac
   ```

The fourteen recordings are organized into ten instrument sections. The paired oboe, clarinet, bassoon, and French horn recordings share their respective volume controls.

### Server Setup

1. Download and install [Node.js](https://nodejs.org/en/download).
2. Open Terminal and navigate to the downloaded `Proximity` folder.
3. Install the required dependencies:

   ```bash
   npm ci
   ```

4. Start the local server:

   ```bash
   node server.js
   ```

5. The Terminal will display the local server address and your computer's network IP address. Take note of the network IP address, as it will be required when configuring the ESP32.
6. Keep the server running while using the project.

The [Node.js server](./server.js) uses Express to host the browser interface and audio recordings, and WebSocket to establish real-time communication between the ESP32 and the browser.

### ESP32 Setup

1. Download and install the [Arduino IDE](https://www.arduino.cc/en/software).
2. Add ESP32 support to the IDE following the [Arduino-ESP32 installation guide](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html).
3. Install the TFT_eSPI and WebSockets libraries through the Arduino Library Manager.
4. Configure TFT_eSPI for the original TTGO T-Display ESP32 and its built-in ST7789 display. Ensure that `LOAD_GFXFF` is enabled in the library configuration.
5. Open [Proximity.ino](./firmware/Proximity/Proximity.ino) in the Arduino IDE.
6. Locate the following Wi-Fi and server configuration variables:

   ```cpp
   const char* ssid = "YOUR_WIFI";
   const char* password = "YOUR_WIFI_PW";
   const char* serverIP = "YOUR_SERVER_IP";
   const int serverPort = 3000;
   ```

7. Replace the Wi-Fi name and password with your own network credentials.
8. Replace the server IP address with your computer's local network IP address displayed in the Terminal.
9. Ensure that both the ESP32 and your computer are connected to the same Wi-Fi network. The ESP32 requires a 2.4 GHz-compatible network.
10. Connect the ESP32 to your computer using a USB-C cable.
11. In the Arduino IDE, select the appropriate ESP32 board and serial port under **Tools**.
12. Upload the sketch to the ESP32.
13. Open the Serial Monitor at **115200 baud** to verify that the ESP32 successfully connects to Wi-Fi and the WebSocket server.

14. The distance readings are calibrated for the dimensions of the provided enclosure. If a different sensor or enclosure is used, the calibration values in the firmware may need to be adjusted.

### Running the Project

1. Make sure the Node.js server is running and the ESP32 is powered on.
2. Open Google Chrome and navigate to `http://localhost:3000`.
3. Wait for all fourteen audio recordings to finish loading.
4. Verify that the interface displays **Server connected**.
5. Click the play button to begin the orchestral performance.
6. Use the two built-in buttons on the ESP32 to navigate between the ten instrument sections.
7. Move the sliding knob toward or away from the ultrasonic sensor to adjust the selected instrument's volume.
8. Observe how the animated liquid forms respond to changes in the orchestral balance.
9. Experiment with different combinations of instruments and create your own interpretation of Mozart's Symphony No. 40!

### Controls

| Control | Function |
| --- | --- |
| ESP32 Left Button | Select previous instrument |
| ESP32 Right Button | Select next instrument |
| Slide Knob Toward Sensor | Increase volume |
| Slide Knob Away from Sensor | Decrease volume |
| Play / Pause | Play or pause the performance |
| Restart | Restart the performance |
| Stop | Stop playback and return to the beginning |

All ten instrument sections initialize at 64% volume. Each instrument retains its assigned volume when another instrument is selected. Moving the knob after selecting a new instrument applies the corresponding volume adjustment.

The six musical dynamics engraved on the base serve as physical references for volume adjustment:

| Dynamic | Meaning |
| --- | --- |
| ff | Fortissimo — Very Loud |
| f | Forte — Loud |
| mf | Mezzo-forte — Moderately Loud |
| mp | Mezzo-piano — Moderately Soft |
| p | Piano — Soft |
| pp | Pianissimo — Very Soft |

## Credits

The orchestral recordings of Mozart's Symphony No. 40 in G minor,
K. 550 are sourced from [The Spheres Dataset](https://zenodo.org/records/17347681).

DOI: 10.5281/zenodo.17347681

## Project Blog

For more about the concept, artistic vision, enclosure design, technical challenges, and development process behind **Proximity**, visit my [Project Blog](https://plump-line-d3b.notion.site/Final-Project-42f28368cff980dc908fe7e05c1d601e).
