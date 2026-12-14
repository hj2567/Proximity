(function () {
    var body = document.body;
    var mixer = document.getElementById('mixer');
    var progress = document.getElementById('progress');
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var blobs = [];
    var idle;

    function setPlaying(on) {body.classList.toggle('is-playing', on);}

    if (progress && 'MutationObserver' in window) {
        new MutationObserver(function () {
            setPlaying(true);
            clearTimeout(idle);
            idle = setTimeout(function () { setPlaying(false); }, 700);
        }).observe(progress, { attributes: true, attributeFilter: ['style'] });
    }

    document.addEventListener('playing', function () { setPlaying(true); }, true);
    ['pause', 'ended'].forEach(function (type) {
        document.addEventListener(type, function () { setPlaying(false); }, true);
    });

    var STOPS = [
        [0.00, '#ffe27a'],
        [0.14, '#fff2b3'],
        [0.28, '#ffc93d'],
        [0.40, '#c06a1c'],
        [0.52, '#f5a623'],
        [0.66, '#ffd45e'],
        [0.80, '#e08a26'],
        [0.90, '#ffe9a0'],
        [1.00, '#ffe27a']
    ];

    function rimGradient(ctx, cx, cy, r, angle) {
        var g;
        if (ctx.createConicGradient) {
            g = ctx.createConicGradient(angle, cx, cy);
        } else {
            g = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
        }
        STOPS.forEach(function (s) { g.addColorStop(s[0], s[1]); });
        return g;
    }

    function attach(track, index) {
        if (track.querySelector('canvas')) return;
        var canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        track.insertBefore(canvas, track.firstChild);
        blobs.push({
            track: track,
            channel: track.closest('.channel'),
            fill: track.querySelector('.channel-fill'),
            canvas: canvas,
            ctx: canvas.getContext('2d'),
            level: 0.6,
            glow: 0,
            act: 0,
            t: index * 3.1,
            seed: index * 1.913 + 0.37,
            size: 0
        });
    }

    function scan() {
        if (!mixer) return;
        var tracks = mixer.querySelectorAll('.channel-track');
        for (var i = 0; i < tracks.length; i++) attach(tracks[i], i);
        blobs = blobs.filter(function (b) { return b.track.isConnected; });
    }

    var OFF = ['muted', 'is-muted', 'off', 'is-off', 'disabled', 'inactive'];

    function isOff(b) {
        var c = b.channel;
        if (!c) return false;
        for (var i = 0; i < OFF.length; i++) {
            if (c.classList.contains(OFF[i])) return true;
        }
        return c.getAttribute('aria-pressed') === 'false' || c.getAttribute('data-muted') === 'true';
    }

    function readLevel(b) {
        if (isOff(b)) return 0;
        var h = b.fill && b.fill.style.height;
        var v = parseFloat(h);
        return isNaN(v) ? b.level : Math.max(0, Math.min(1, v / 100));
    }

    function fit(b) {
        var w = b.canvas.clientWidth;
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (w && (w !== b.size || b.dpr !== dpr)) {
            b.size = w;
            b.dpr = dpr;
            b.canvas.width = Math.round(w * dpr);
            b.canvas.height = Math.round(w * dpr);
        }
    }

    function shape(b, t, energy) {
        var S = b.size, cx = S / 2, cy = S / 2;
        var R = S * 0.29;
        var k = b.seed, a = 0.55 + energy;
        var path = new Path2D();
        var N = 96;
        for (var i = 0; i <= N; i++) {
            var th = (i / N) * Math.PI * 2;
            var r = R * (1 +
                a * 0.085 * Math.sin(2 * th + t * 0.62 + k) +
                a * 0.060 * Math.sin(3 * th - t * 0.81 + k * 2.1) +
                a * 0.035 * Math.sin(5 * th + t * 1.17 + k * 3.7) +
                a * 0.020 * Math.sin(7 * th - t * 1.53 + k * 1.3));
            var x = cx + Math.cos(th) * r;
            var y = cy + Math.sin(th) * r * 0.94;
            if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
        }
        path.closePath();
        return { path: path, cx: cx, cy: cy, R: R };
    }

    function draw(b, dt, playing) {
        fit(b);
        if (!b.size) return;

        var ctx = b.ctx;
        var target = readLevel(b);
        b.level += (target - b.level) * 0.12;

        var sounding = playing && target > 0.02;
        b.act += ((sounding ? 1 : 0) - b.act) * 0.06;
        b.glow = b.act * (0.35 + b.level * 0.65);

        if (!reduceMotion) b.t += dt * (b.act * (0.9 + b.level * 1.6));
        var t = b.t;

        b.fillv = (b.fillv || 0) + (((playing ? b.level : 0)) - (b.fillv || 0)) * 0.05;
        var lv = b.fillv;
        var energy = 0.12 + b.act * (0.35 + b.level * 0.8);
        var s = shape(b, t, energy);
        var spin = t * 0.35 + b.seed;
        var rim = rimGradient(ctx, s.cx, s.cy, s.R, spin);

        ctx.setTransform(b.dpr, 0, 0, b.dpr, 0, 0);
        ctx.clearRect(0, 0, b.size, b.size);

        if (b.glow > 0.01) {
            ctx.save();
            ctx.filter = 'blur(' + Math.round(s.R * 0.2) + 'px)';
            ctx.globalAlpha = 0.55 * b.glow;
            ctx.lineWidth = s.R * 0.2;
            ctx.strokeStyle = rim;
            ctx.stroke(s.path);
            ctx.restore();
        }

        var shade = ctx.createRadialGradient(
            s.cx - s.R * 0.25, s.cy - s.R * 0.3, s.R * 0.1,
            s.cx, s.cy, s.R * 1.15);
        shade.addColorStop(0, '#1c160b');
        shade.addColorStop(1, '#040302');
        ctx.fillStyle = shade;
        ctx.fill(s.path);

        ctx.save();
        ctx.clip(s.path);

        if (lv > 0.005) {
            ctx.save();
            ctx.filter = 'blur(' + Math.round(s.R * (0.2 + lv * 0.3)) + 'px)';
            ctx.globalAlpha = 0.25 + lv * 0.7;
            ctx.lineWidth = s.R * (0.12 + lv * 2.3);
            ctx.strokeStyle = rim;
            ctx.stroke(s.path);
            ctx.restore();

            var core = ctx.createRadialGradient(
                s.cx, s.cy + s.R * 0.15, 0, s.cx, s.cy, s.R * 1.1);
            core.addColorStop(0, 'rgba(255, 214, 110,' + (lv * lv * 0.55) + ')');
            core.addColorStop(1, 'rgba(255, 214, 110, 0)');
            ctx.fillStyle = core;
            ctx.fill(s.path);
        }

        var rimA = 0.04 + b.act * 0.71;
        ctx.save();
        ctx.filter = 'blur(' + Math.max(2, Math.round(s.R * 0.08)) + 'px)';
        ctx.globalAlpha = rimA;
        ctx.lineWidth = s.R * 0.12;
        ctx.strokeStyle = rim;
        ctx.stroke(s.path);
        ctx.restore();

        var sheen = ctx.createRadialGradient(
            s.cx - s.R * 0.2, s.cy - s.R * 0.7, 0,
            s.cx - s.R * 0.2, s.cy - s.R * 0.7, s.R * 0.8);
        sheen.addColorStop(0, 'rgba(255,255,255,.08)');
        sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen;
        ctx.fill(s.path);

        ctx.restore();

        ctx.save();
        ctx.globalAlpha = (0.35 + lv * 0.3) * (0.1 + b.act * 0.9);
        ctx.lineWidth = 1;
        ctx.strokeStyle = rim;
        ctx.stroke(s.path);
        ctx.restore();
    }

    var last = 0, lastFrame = 0;

    function frame(now) {
        requestAnimationFrame(frame);
        if (now - lastFrame < 33) return;      
        lastFrame = now;

        var playing = body.classList.contains('is-playing');
        var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
        last = now;
        for (var i = 0; i < blobs.length; i++) draw(blobs[i], dt, playing);
    }

    if (mixer) {
        new MutationObserver(scan).observe(mixer, { childList: true, subtree: true });
        scan();
        requestAnimationFrame(frame);
    }
})();
