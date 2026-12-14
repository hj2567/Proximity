const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");
const os = require("os");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = 3000;

let volumes = Array(10).fill(64);
let selected = 0;

app.use(express.static(path.join(__dirname, "public")));

wss.on("connection", (ws) => {

    console.log("Client connected");

    // Send current state to newly connected clients
    ws.send(JSON.stringify({type: "state", volumes, selected}));

    ws.on("message", (message) => {

        try {
            const data = JSON.parse(message.toString());

            // Update instrument volume
            if (Number.isInteger(data.instrument) && data.instrument >= 0 && data.instrument < 10 && Number.isFinite(data.volume)) {
                volumes[data.instrument] = Math.max(0, Math.min(100, data.volume));
            }

            // Update selected instrument
            if (Number.isInteger(data.selected) && data.selected >= 0 && data.selected < 10) {
                selected = data.selected;
            }

            console.log("Received:", data);

            // Broadcast current state
            const state = JSON.stringify({type: "state", volumes, selected});

            wss.clients.forEach((client) => {
                if (client !== ws && client.readyState === WebSocket.OPEN) {client.send(state);}
            });

        } catch (error) {
            console.log("Received:", message.toString());
        }
    });

    ws.on("close", () => {console.log("Client disconnected");});
    ws.on("error", console.error);
});

server.listen(PORT, "0.0.0.0", () => {
    console.log("\nProximity server running");
    console.log(`Local: http://localhost:${PORT}`);

    const interfaces = os.networkInterfaces();

    for (const name of Object.keys(interfaces)) {
        for (const net of interfaces[name]) {
            if (net.family === "IPv4" && !net.internal) {
                console.log(`${name}: http://${net.address}:${PORT}`);
            }
        }
    }
});
