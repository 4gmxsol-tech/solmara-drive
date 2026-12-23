// SOLMARA DRIVE - core utilities: math, seeded randomness, procedural canvas textures.
import * as THREE from './three.module.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

export function shortestAngle(from, to) {
    let d = (to - from) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
}

export class RNG {
    constructor(seed = 1) { this.s = seed >>> 0; }
    next() {
        let t = (this.s += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(this.range(a, b + 0.999999)); }
    pick(list) { return list[Math.floor(this.next() * list.length) % list.length]; }
    chance(p) { return this.next() < p; }
}

export function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
}

function noiseFill(ctx, w, h, rng, amount, alpha) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        const n = (rng.next() - 0.5) * amount;
        d[i] = clamp(d[i] + n, 0, 255);
        d[i + 1] = clamp(d[i + 1] + n, 0, 255);
        d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    ctx.putImageData(img, 0, 0);
    if (alpha) { ctx.globalAlpha = alpha; ctx.globalAlpha = 1; }
}

function tex(canvas, repeatX = 1, repeatY = 1, aniso = 4) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
}

function dataTex(canvas, repeatX = 1, repeatY = 1) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.needsUpdate = true;
    return t;
}

// ---------------------------------------------------------------- asphalt
export function asphaltTextures(seed = 7) {
    const S = 512;
    const rng = new RNG(seed);
    const c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#6f757a'; ctx.fillRect(0, 0, S, S);
    // aggregate speckle
    for (let i = 0; i < 9000; i++) {
        const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(0.6, 2.2);
        const v = rng.range(0.6, 1.35);
        ctx.fillStyle = `rgba(${Math.floor(186 * v)},${Math.floor(190 * v)},${Math.floor(192 * v)},${rng.range(0.18, 0.45)})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    // darker patches (repairs)
    for (let i = 0; i < 8; i++) {
        const x = rng.range(0, S), y = rng.range(0, S), w = rng.range(30, 120), h = rng.range(30, 120);
        ctx.fillStyle = `rgba(28,31,33,${rng.range(0.12, 0.3)})`;
        ctx.beginPath();
        ctx.ellipse(x, y, w * 0.5, h * 0.5, rng.range(0, TAU), 0, TAU);
        ctx.fill();
    }
    // cracks
    ctx.strokeStyle = 'rgba(20,22,24,0.55)'; ctx.lineWidth = 1.1;
    for (let i = 0; i < 14; i++) {
        let x = rng.range(0, S), y = rng.range(0, S);
        ctx.beginPath(); ctx.moveTo(x, y);
        const steps = rng.int(4, 12);
        for (let s = 0; s < steps; s++) {
            x += rng.range(-22, 22); y += rng.range(-22, 22);
            ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    // oil stains
    for (let i = 0; i < 5; i++) {
        const x = rng.range(0, S), y = rng.range(0, S);
        const g = ctx.createRadialGradient(x, y, 1, x, y, rng.range(12, 30));
        g.addColorStop(0, 'rgba(12,12,14,0.45)');
        g.addColorStop(1, 'rgba(12,12,14,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 30, 0, TAU); ctx.fill();
    }
    noiseFill(ctx, S, S, rng, 16);

    const rc = makeCanvas(S, S), rctx = rc.getContext('2d');
    rctx.fillStyle = '#b4b4b4'; rctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 6000; i++) {
        const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(0.8, 3);
        const v = Math.floor(rng.range(150, 240));
        rctx.fillStyle = `rgb(${v},${v},${v})`;
        rctx.beginPath(); rctx.arc(x, y, r, 0, TAU); rctx.fill();
    }
    for (let i = 0; i < 10; i++) {
        const x = rng.range(0, S), y = rng.range(0, S);
        const g = rctx.createRadialGradient(x, y, 1, x, y, rng.range(20, 70));
        g.addColorStop(0, 'rgba(90,90,90,0.5)');
        g.addColorStop(1, 'rgba(90,90,90,0)');
        rctx.fillStyle = g; rctx.beginPath(); rctx.arc(x, y, 70, 0, TAU); rctx.fill();
    }
    return { map: tex(c), roughnessMap: dataTex(rc) };
}

// ---------------------------------------------------------------- concrete / paving
export function concreteTextures(seed = 11) {
    const S = 256, rng = new RNG(seed);
    const c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#9a978f'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 5200; i++) {
        const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(0.5, 2);
        const v = rng.range(0.82, 1.12);
        ctx.fillStyle = `rgba(${Math.floor(160 * v)},${Math.floor(156 * v)},${Math.floor(146 * v)},0.5)`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    // paving joints
    ctx.strokeStyle = 'rgba(90,88,82,0.75)'; ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, S, S);
    ctx.beginPath(); ctx.moveTo(0, S / 2); ctx.lineTo(S, S / 2); ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S); ctx.stroke();
    noiseFill(ctx, S, S, rng, 14);
    return { map: tex(c) };
}

// ---------------------------------------------------------------- building facades
// One texture cell = one window bay. Caller scales UVs so a cell covers CELL_W x CELL_H metres.
export const CELL_W = 4.2, CELL_H = 3.6;

export function facadeTexture(opts) {
    const {
        seed = 3, wall = '#8d8378', frame = '#5d564e', glass = '#33424c',
        lit = '#ffd9a0', litChance = 0.18, cols = 2, rows = 2,
        blinds = true, style = 'plain'
    } = opts;
    const S = 256;
    const rng = new RNG(seed);
    const c = makeCanvas(S, S), ctx = c.getContext('2d');
    const e = makeCanvas(S, S), ectx = e.getContext('2d');
    ectx.fillStyle = '#000'; ectx.fillRect(0, 0, S, S);

    ctx.fillStyle = wall; ctx.fillRect(0, 0, S, S);
    // subtle wall grain
    for (let i = 0; i < 2600; i++) {
        const x = rng.range(0, S), y = rng.range(0, S);
        ctx.fillStyle = `rgba(0,0,0,${rng.range(0.01, 0.06)})`;
        ctx.fillRect(x, y, rng.range(1, 3), rng.range(1, 3));
    }
    const cw = S / cols, ch = S / rows;
    for (let cx = 0; cx < cols; cx++) {
        for (let cy = 0; cy < rows; cy++) {
            const ox = cx * cw, oy = cy * ch;
            const wpad = cw * (style === 'glass' ? 0.06 : 0.2);
            const hpad = ch * (style === 'glass' ? 0.08 : 0.24);
            const wx = ox + wpad, wy = oy + hpad, ww = cw - wpad * 2, wh = ch - hpad * 2;
            // frame
            ctx.fillStyle = frame;
            ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
            // glass
            const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
            g.addColorStop(0, glass);
            g.addColorStop(0.55, '#4b6270');
            g.addColorStop(1, '#2a373f');
            ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
            // mullion
            ctx.fillStyle = frame;
            ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
            if (blinds && rng.chance(0.45)) {
                ctx.fillStyle = `rgba(${200 + rng.int(0, 40)},${190 + rng.int(0, 40)},${170 + rng.int(0, 40)},0.5)`;
                ctx.fillRect(wx, wy, ww, wh * rng.range(0.2, 0.6));
            }
            if (rng.chance(litChance)) {
                ectx.fillStyle = lit;
                ectx.fillRect(wx, wy, ww, wh);
                ectx.fillStyle = 'rgba(0,0,0,0.35)';
                if (rng.chance(0.5)) ectx.fillRect(wx, wy, ww, wh * 0.35);
            }
        }
    }
    // grime at the bottom of the cell
    const gr = ctx.createLinearGradient(0, S, 0, S * 0.55);
    gr.addColorStop(0, 'rgba(40,38,34,0.35)');
    gr.addColorStop(1, 'rgba(40,38,34,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
    return { map: tex(c), emissiveMap: tex(e) };
}

export function roofTexture(seed = 5) {
    const S = 128, rng = new RNG(seed);
    const c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#57565a'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) {
        const v = rng.range(0.8, 1.15);
        ctx.fillStyle = `rgba(${Math.floor(96 * v)},${Math.floor(96 * v)},${Math.floor(100 * v)},0.7)`;
        ctx.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 3), rng.range(1, 3));
    }
    return { map: tex(c) };
}

export function shopfrontTexture(seed = 9) {
    const S = 512;
    const rng = new RNG(seed);
    const c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#2b2b2e'; ctx.fillRect(0, 0, S, S);
    const names = ['CAFE', 'BANK', 'MARKET', 'BAKERY', 'BOOKS', 'PHARMACY', 'STUDIO', 'DELI', 'OPTIC', 'HOTEL'];
    const bays = 4;
    for (let i = 0; i < bays; i++) {
        const x = (i * S) / bays + 6, w = S / bays - 12;
        // glazing
        const g = ctx.createLinearGradient(x, 0, x + w, S);
        g.addColorStop(0, '#4a5a63'); g.addColorStop(0.5, '#6d7d84'); g.addColorStop(1, '#39454c');
        ctx.fillStyle = g; ctx.fillRect(x, 40, w, S - 80);
        // awning
        ctx.fillStyle = rng.pick(['#8c3b32', '#1f5c56', '#2f4a72', '#6a4a2a', '#3b3b3b']);
        ctx.fillRect(x, 24, w, 18);
        // sign
        ctx.fillStyle = '#12161a';
        ctx.fillRect(x, 2, w, 20);
        ctx.fillStyle = '#efe6d2';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(rng.pick(names), x + w / 2, 17);
        // door
        ctx.fillStyle = 'rgba(20,24,28,0.85)';
        ctx.fillRect(x + w * 0.62, S - 90, w * 0.3, 84);
    }
    noiseFill(ctx, S, S, rng, 10);
    return { map: tex(c) };
}

export function glowSprite(size = 64, inner = 'rgba(255,238,200,1)', outer = 'rgba(255,190,120,0)') {
    const c = makeCanvas(size, size), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, 'rgba(255,220,160,0.55)');
    g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

// ---------------------------------------------------------------- sky
// A richer procedural sky: layered atmosphere, a soft sun disc with scattering,
// thin cloud bands and a haze floor. Cheap enough for a phone: no textures, one draw.
export function makeSky(sunDir, opts = {}) {
    const uniforms = {
        uTop: { value: new THREE.Color(opts.top ?? '#1d4a75') },
        uMid: { value: new THREE.Color(opts.mid ?? '#8fb6cf') },
        uHorizon: { value: new THREE.Color(opts.horizon ?? '#f3c9a0') },
        uSunColor: { value: new THREE.Color(opts.sunColor ?? '#ffd9a8') },
        uSunDir: { value: sunDir.clone().normalize() },
        uCloud: { value: opts.cloud ?? 0.45 },
        uHaze: { value: new THREE.Color(opts.haze ?? '#e8d3b8') },
        uNight: { value: 0.0 },
        uTime: { value: 0 }
    };
    const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms,
        vertexShader: /* glsl */`
            varying vec3 vDir;
            void main() {
                vDir = normalize(position);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: /* glsl */`
            varying vec3 vDir;
            uniform vec3 uTop, uMid, uHorizon, uSunColor, uSunDir, uHaze;
            uniform float uCloud, uNight, uTime;

            float hash(vec2 p) {
                return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }
            float vnoise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = hash(i), b = hash(i + vec2(1.0, 0.0));
                float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
                return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
            }
            float fbm(vec2 p) {
                float v = 0.0, a = 0.5;
                for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
                return v;
            }

            void main() {
                vec3 d = normalize(vDir);
                float h = d.y;
                float up = clamp(h, 0.0, 1.0);

                vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, up));
                col = mix(col, uTop, smoothstep(0.16, 0.92, up));

                float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
                float scatter = pow(sunDot, 3.0) * 0.35 + pow(sunDot, 16.0) * 0.5;
                col += uSunColor * scatter * (0.9 - 0.35 * up);
                float disc = smoothstep(0.99965, 0.99992, sunDot);
                col += uSunColor * disc * 6.0;
                col += uSunColor * pow(max(0.0, 1.0 - abs(h) * 5.0), 2.0) * pow(sunDot, 1.5) * 0.35;

                if (h > 0.0 && uCloud > 0.01) {
                    vec2 cp = d.xz / max(h + 0.16, 0.16);
                    float n = fbm(cp * 1.15 + vec2(uTime * 0.004, uTime * 0.002));
                    float bands = smoothstep(0.52, 0.86, n) * smoothstep(0.0, 0.28, h) * (1.0 - smoothstep(0.55, 0.95, h));
                    vec3 cloudCol = mix(uHaze, uSunColor, clamp(pow(sunDot, 2.0) * 0.9, 0.0, 1.0));
                    col = mix(col, cloudCol, bands * uCloud);
                }

                col = mix(col, uHaze * 0.72, smoothstep(0.02, -0.12, h));

                if (uNight > 0.01 && h > 0.02) {
                    vec2 sp = floor(d.xz / max(h, 0.08) * 42.0);
                    float st = step(0.9975, hash(sp)) * smoothstep(0.05, 0.4, h);
                    col += vec3(0.85, 0.9, 1.0) * st * uNight * 0.9;
                }

                gl_FragColor = vec4(col, 1.0);
                #include <colorspace_fragment>
            }`
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    return { mesh, uniforms };
}
