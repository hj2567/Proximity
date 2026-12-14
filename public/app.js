const instruments = [
    {
        name: "Violin I",
        files: ["Violin_1.flac"]
    },
    {
        name: "Violin II",
        files: ["Violin_2.flac"]
    },
    {
        name: "Viola",
        files: ["Viola.flac"]
    },
    {
        name: "Cello",
        files: ["Cello.flac"]
    },
    {
        name: "Double Bass",
        files: ["Bass.flac"]
    },
    {
        name: "Flute",
        files: ["Flute.flac"]
    },
    {
        name: "Oboe",
        files: ["Oboe_1.flac", "Oboe_2.flac"]
    },
    {
        name: "Clarinet",
        files: ["Clarinet_1.flac", "Clarinet_2.flac"]
    },
    {
        name: "Bassoon",
        files: ["Bassoon_1.flac", "Bassoon_2.flac"]
    },
    {
        name: "French Horn",
        files: ["Horn_1.flac", "Horn_2.flac"]
    }
];

let volumes = Array(10).fill(64);
let selected = 0;

// AUDIO RESPONSE CONFIGURATION

// Higher exponent = more dramatic contrast
const GAIN_EXPONENT = 2.0;

// Overall playback volume
const MASTER_VOLUME = 0.15;

// Audio transition duration in seconds
const GAIN_TRANSITION = 0.08;

// Convert control volume to actual audio gain
function calculateGain(volume) {
    const normalized = Math.max(0, Math.min(100, volume)) / 100;
    return Math.pow(normalized, GAIN_EXPONENT);
}

// AUDIO CONFIGURATION

const audioContext = new (window.AudioContext || window.webkitAudioContext)({
    sampleRate: 48000
});

// Master gain
const masterGain = audioContext.createGain();
masterGain.gain.value = MASTER_VOLUME;

// Compressor for clipping protection
const compressor = audioContext.createDynamicsCompressor();

// Preserve more dynamic contrast
compressor.threshold.value = -6;
compressor.knee.value = 6;
compressor.ratio.value = 3;
compressor.attack.value = 0.003;
compressor.release.value = 0.15;

// Audio signal chain
masterGain.connect(compressor);
compressor.connect(audioContext.destination);

const gains = [];
const tracks = [];

let sources = [];

let ready = false;
let playing = false;
let starting = false;

let duration = 0;
let offset = 0;
let startTime = 0;
let playbackRequest = 0;

// INTERFACE ELEMENTS

const mixer = document.getElementById("mixer");
const playButton = document.getElementById("play");
const stopButton = document.getElementById("stop");
const restartButton = document.getElementById("restart");
const loadingStatus = document.getElementById("loading-status");
const progress = document.getElementById("progress");
const currentTime = document.getElementById("current-time");
const totalTime = document.getElementById("total-time");

// CREATE MIXER

function createMixer() {
    instruments.forEach((instrument, index) => {
        const gain = audioContext.createGain();

        const initialGain =calculateGain(volumes[index]);
        gain.gain.value = initialGain;
        gain.lastTarget = initialGain;

        gain.connect(masterGain);

        gains.push(gain);

        // Create visual mixer channel
        const channel = document.createElement("div");

        channel.className = "channel";
        channel.id = `channel-${index}`;

        channel.innerHTML = `
            <div class="channel-track">
                <div class="channel-fill"
                     id="fill-${index}">
                </div>
            </div>

            <div class="channel-name">
                ${instrument.name}
            </div>

            <div class="channel-volume"
                 id="volume-${index}">
                64%
            </div>
        `;

        mixer.appendChild(channel);

    });

    updateMixer();

}

// UPDATE MIXER AND AUDIO GAINS

function updateMixer() {
    instruments.forEach((instrument, index) => {

        const volume = Math.max(0, Math.min(100, volumes[index]));

        // Update visual volume bar
        document.getElementById(
            `fill-${index}`
        ).style.height = `${volume}%`;

        // Update percentage
        document.getElementById(
            `volume-${index}`
        ).textContent = `${Math.round(volume)}%`;

        // Highlight selected instrument
        document.getElementById(
            `channel-${index}`
        ).classList.toggle(
            "selected",
            index === selected
        );

        // Nonlinear gain curve
        const targetGain = calculateGain(volume);

        const node = gains[index];

        // Avoid restarting unchanged gain ramps
        if (node.lastTarget === targetGain) {
            return;
        }

        node.lastTarget = targetGain;

        const time = audioContext.currentTime;
        const parameter = node.gain;

        // Update immediately when audio is suspended
        if (audioContext.state !== "running") {
            parameter.cancelScheduledValues(time);
            parameter.setValueAtTime(targetGain, time);
            return;
        }

        // Preserve current gain during transition
        if (typeof parameter.cancelAndHoldAtTime === "function") {
            parameter.cancelAndHoldAtTime(time);
        } else {
            const currentGain = parameter.value;
            parameter.cancelScheduledValues(time);
            parameter.setValueAtTime(currentGain, time);
        }

        // Smooth transition to target gain
        // Reaches exactly zero when muted
        parameter.linearRampToValueAtTime(targetGain, time + GAIN_TRANSITION);
    });

}

// LOAD AUDIO TRACKS

async function loadAudio() {

    let loaded = 0;

    const total = instruments.reduce(
        (sum, instrument) => sum + instrument.files.length, 0
    );

    try {

        // Load sequentially to reduce memory spikes
        for (let index = 0; index < instruments.length; index++) {
            for (const filename of instruments[index].files) {
                loadingStatus.textContent =`Loading ${filename} (${loaded}/${total})`;
                const response = await fetch(`audio/${filename}`);

                if (!response.ok) {
                    throw new Error(
                        `Cannot load ${filename}`
                    );

                }

                const arrayBuffer = await response.arrayBuffer();
                const buffer = await audioContext.decodeAudioData(arrayBuffer);

                tracks.push({
                    instrument: index,
                    filename,
                    buffer
                });

                duration = Math.max(
                    duration,
                    buffer.duration
                );

                loaded++;

                loadingStatus.textContent =
                    `Loading recordings (${loaded}/${total})`;

            }
        }

        ready = true;

        playButton.disabled = false;
        stopButton.disabled = false;
        restartButton.disabled = false;

        totalTime.textContent = formatTime(duration);
        loadingStatus.textContent = `${loaded} tracks ready`;

        console.log("All audio tracks loaded");

        console.table(
            tracks.map(track => ({
                file: track.filename,
                duration: track.buffer.duration,
                sampleRate: track.buffer.sampleRate
            }))
        );

    } catch (error) {
        console.error(error);
        loadingStatus.textContent = `Audio loading failed: ${error.message}`;
    }

}

// SYNCHRONIZED PLAYBACK

async function play() {
    if (!ready || playing || starting) {
        return;
    }

    starting = true;
    const request = ++playbackRequest;

    try {
        await audioContext.resume();

        // Cancel if stop was pressed during startup
        if (request !== playbackRequest) {
            return;
        }

        if (offset >= duration) {
            offset = 0;
        }

        // Apply latest instrument volumes
        gains.forEach((node, index) => {

            const time = audioContext.currentTime;
            const target = calculateGain(volumes[index]);

            node.gain.cancelScheduledValues(time);
            node.gain.setValueAtTime(target,time);
            node.lastTarget = target;
        });

        // Shared start time for every audio source
        const scheduledTime = audioContext.currentTime + 0.1;
        sources = [];

        tracks.forEach(track => {

            if (offset >= track.buffer.duration) {
                return;
            }

            const source = audioContext.createBufferSource();
            source.buffer = track.buffer;

            // Connect to corresponding instrument
            source.connect(gains[track.instrument]);

            source.start(scheduledTime, offset);
            sources.push(source);
        });

        startTime = scheduledTime - offset;

        playing = true;

        playButton.textContent = "Ⅱ";

        loadingStatus.textContent = "";

    } catch (error) {

        stopSources();
        playing = false;
        console.error(error);
        loadingStatus.textContent = `Playback failed: ${error.message}`;

    } finally {

        if (request === playbackRequest) {
            starting = false;
        }

    }

}

// PAUSE

function pause() {

    if (!playing) {
        return;
    }

    offset = Math.max(0, audioContext.currentTime - startTime);
    offset = Math.min(offset,duration);
    stopSources();
    playing = false;
    playButton.textContent = "▶";
}

// STOP AUDIO SOURCES

function stopSources() {
    sources.forEach(source => {

        try {
            source.stop();
        } catch (error) {
        }
        source.disconnect();

    });

    sources = [];

}

// STOP PLAYBACK

function stop() {

    // Cancel pending playback requests
    playbackRequest++;
    starting = false;

    stopSources();

    playing = false;
    offset = 0;

    playButton.textContent = "▶";

    progress.style.width = "0%";

    currentTime.textContent = "0:00";

}

// RESTART PLAYBACK

async function restart() {

    stop();

    await play();

}

// FORMAT PLAYBACK TIME

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60);
    return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

// PLAYBACK PROGRESS

function updateProgress() {

    if (playing) {

        const elapsed = Math.max(0,audioContext.currentTime - startTime);
        
        if (elapsed >= duration) {
            stop();
        } else {

            const percentage = (elapsed / duration) * 100;
            progress.style.width = `${percentage}%`;
            currentTime.textContent = formatTime(elapsed);

        }

    }

    requestAnimationFrame(updateProgress);

}

// WEBSOCKET CONNECTION

function connectWebSocket() {

    const protocol =
        location.protocol === "https:"
        ? "wss"
        : "ws";

    const socket = new WebSocket(
        `${protocol}://${location.host}`
    );

    const connection = document.getElementById("connection");
    const connectionText = document.getElementById("connection-text");

    socket.onopen = () => {

        console.log("Connected to Proximity server");
        connection.classList.add("connected");
        connectionText.textContent = "Server connected";

    };

    socket.onmessage = event => {

        try {

            const data = JSON.parse(event.data);

            // Receive complete instrument state
            if (data.type === "state") {

                if (
                    Array.isArray(data.volumes) &&
                    data.volumes.length === instruments.length &&
                    data.volumes.every(Number.isFinite)
                ) {

                    volumes = data.volumes.map(
                        volume => Math.max(
                            0,
                            Math.min(100, volume)
                        )
                    );

                }

                if (
                    Number.isInteger(data.selected) &&
                    data.selected >= 0 &&
                    data.selected < instruments.length
                ) {

                    selected = data.selected;

                }

                updateMixer();

            }

        } catch (error) {

            console.error(
                "Invalid message:",
                event.data
            );

        }

    };

    socket.onclose = () => {

        connection.classList.remove("connected");

        connectionText.textContent =
            "Disconnected";

        setTimeout(connectWebSocket, 3000);

    };

    socket.onerror = () => {

        socket.close();

    };

}

// PLAYBACK CONTROLS

playButton.addEventListener("click", () => {

    if (playing) {
        pause();
    } else {
        play();
    }

});

stopButton.addEventListener(
    "click",
    stop
);

restartButton.addEventListener(
    "click",
    restart
);

// INITIALIZE APPLICATION

createMixer();
connectWebSocket();
loadAudio();
updateProgress();