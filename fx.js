// SOLMARA DRIVE - effects: tyre marks on the road, dust and smoke from the tyres.
import * as THREE from './three.module.js';
import { clamp, makeCanvas } from './core.js';

export class SkidMarks {
    constructor(scene, maxQuads = 900) {
        this.max = maxQuads;
        this.cursor = 0;
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array(maxQuads * 4 * 3);
        const col = new Float32Array(maxQuads * 4 * 4);
        const idx = new Uint32Array(maxQuads * 6);
        for (let i = 0; i < maxQuads; i++) {
            const v = i * 4;
            idx[i * 6 + 0] = v; idx[i * 6 + 1] = v + 1; idx[i * 6 + 2] = v + 2;
            idx[i * 6 + 3] = v; idx[i * 6 + 4] = v + 2; idx[i * 6 + 5] = v + 3;
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.setDrawRange(0, maxQuads * 6);
        this.geo = geo;
        const mat = new THREE.MeshBasicMaterial({
            color: 0x14181c, transparent: true, vertexColors: true, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6
        });
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.frustumCulled = false;
        scene.add(this.mesh);
        this.posAttr = geo.getAttribute('position');
        this.colAttr = geo.getAttribute('color');
    }

    // one quad per wheel, laid between the previous point and this one
    add(x0, z0, x1, z1, halfWidth, alpha, y = 0.055) {
        const dx = x1 - x0, dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        if (len < 0.02) return;
        const nx = -dz / len * halfWidth, nz = dx / len * halfWidth;
        const i = this.cursor % this.max;
        this.cursor++;
        const v = i * 4;
        const p = this.posAttr.array, c = this.colAttr.array;
        const set = (k, px, pz) => {
            p[(v + k) * 3 + 0] = px; p[(v + k) * 3 + 1] = y; p[(v + k) * 3 + 2] = pz;
            c[(v + k) * 4 + 0] = 1; c[(v + k) * 4 + 1] = 1; c[(v + k) * 4 + 2] = 1; c[(v + k) * 4 + 3] = alpha;
        };
        set(0, x0 + nx, z0 + nz);
        set(1, x0 - nx, z0 - nz);
        set(2, x1 - nx, z1 - nz);
        set(3, x1 + nx, z1 + nz);
        this.posAttr.needsUpdate = true;
        this.colAttr.needsUpdate = true;
    }

    clear() {
        this.colAttr.array.fill(0);
        this.colAttr.needsUpdate = true;
        this.cursor = 0;
    }
}

export class Dust {
    constructor(scene, max = 220) {
        this.max = max;
        this.parts = [];
        const geo = new THREE.BufferGeometry();
        this.pos = new Float32Array(max * 3);
        this.alpha = new Float32Array(max);
        this.size = new Float32Array(max);
        for (let i = 0; i < max; i++) { this.pos[i * 3 + 1] = -100; this.parts.push({ life: 0, vx: 0, vy: 0, vz: 0, max: 1 }); }
        geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
        geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));

        const tex = (() => {
            const c = makeCanvas(64, 64), ctx = c.getContext('2d');
            const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
            g.addColorStop(0, 'rgba(255,255,255,0.9)');
            g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
            const t = new THREE.CanvasTexture(c);
            return t;
        })();

        const mat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false,
            uniforms: { uMap: { value: tex }, uColor: { value: new THREE.Color('#cfc4ae') } },
            vertexShader: /* glsl */`
                attribute float aAlpha; attribute float aSize;
                varying float vA;
                void main() {
                    vA = aAlpha;
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    gl_PointSize = aSize * (260.0 / max(-mv.z, 1.0));
                    gl_Position = projectionMatrix * mv;
                }`,
            fragmentShader: /* glsl */`
                uniform sampler2D uMap; uniform vec3 uColor;
                varying float vA;
                void main() {
                    vec4 t = texture2D(uMap, gl_PointCoord);
                    if (t.a * vA < 0.01) discard;
                    gl_FragColor = vec4(uColor, t.a * vA);
                }`
        });
        this.points = new THREE.Points(geo, mat);
        this.points.frustumCulled = false;
        scene.add(this.points);
        this.geo = geo;
        this.cursor = 0;
    }

    spawn(x, y, z, vx, vy, vz, life, size) {
        const i = this.cursor % this.max;
        this.cursor++;
        const p = this.parts[i];
        p.life = life; p.max = life; p.vx = vx; p.vy = vy; p.vz = vz;
        this.pos[i * 3 + 0] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.size[i] = size;
        this.alpha[i] = 0.55;
    }

    update(dt) {
        let live = false;
        for (let i = 0; i < this.max; i++) {
            const p = this.parts[i];
            if (p.life <= 0) continue;
            live = true;
            p.life -= dt;
            const t = clamp(p.life / p.max, 0, 1);
            this.pos[i * 3 + 0] += p.vx * dt;
            this.pos[i * 3 + 1] += p.vy * dt;
            this.pos[i * 3 + 2] += p.vz * dt;
            p.vy -= 0.6 * dt;
            p.vx *= 1 - 1.2 * dt; p.vz *= 1 - 1.2 * dt;
            this.alpha[i] = t * t * 0.6;
            this.size[i] += dt * 1.6;
            if (p.life <= 0) { this.alpha[i] = 0; this.pos[i * 3 + 1] = -100; }
        }
        if (live) {
            this.geo.getAttribute('position').needsUpdate = true;
            this.geo.getAttribute('aAlpha').needsUpdate = true;
            this.geo.getAttribute('aSize').needsUpdate = true;
        }
    }
}

// ---------------------------------------------------------------- rain
// Falling streaks in a box that follows the camera. One draw call.
export class Rain {
    constructor(scene, count = 1500) {
        this.count = count;
        this.drops = [];
        const positions = new Float32Array(count * 2 * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.LineBasicMaterial({ color: 0xbdd4de, transparent: true, opacity: 0.0, depthWrite: false });
        this.mesh = new THREE.LineSegments(geo, mat);
        this.mesh.frustumCulled = false;
        this.mesh.visible = false;
        scene.add(this.mesh);
        this.geo = geo;
        this.mat = mat;
        this.positions = positions;
        for (let i = 0; i < count; i++) {
            this.drops.push({
                x: (Math.random() - 0.5) * 70,
                y: Math.random() * 34,
                z: (Math.random() - 0.5) * 70,
                v: 26 + Math.random() * 12,
                len: 0.7 + Math.random() * 0.9
            });
        }
        this.intensity = 0;
    }

    setIntensity(v) {
        this.intensity = v;
        this.mat.opacity = 0.5 * v;
        this.mesh.visible = v > 0.01;
    }

    update(dt, cameraPos) {
        if (this.intensity <= 0.01) return;
        const wind = 2.2;
        const p = this.positions;
        for (let i = 0; i < this.count; i++) {
            const d = this.drops[i];
            d.y -= d.v * dt;
            d.x += wind * dt;
            if (d.y < -6) {
                d.y = 30 + Math.random() * 8;
                d.x = (Math.random() - 0.5) * 70;
                d.z = (Math.random() - 0.5) * 70;
            }
            const wx = cameraPos.x + d.x;
            const wy = cameraPos.y + d.y - 14;
            const wz = cameraPos.z + d.z;
            const k = i * 6;
            p[k + 0] = wx; p[k + 1] = wy; p[k + 2] = wz;
            p[k + 3] = wx + wind * 0.06; p[k + 4] = wy - d.len; p[k + 5] = wz;
        }
        this.geo.getAttribute('position').needsUpdate = true;
    }
}
