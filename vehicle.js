// SOLMARA DRIVE - player vehicle: procedural model + arcade vehicle physics.
import * as THREE from './three.module.js';
import { clamp, damp, makeCanvas } from './core.js';

export const CAR_PRESETS = {
    coupe: {
        name: 'Vantis RS', cls: 'Sports coupe', mass: 1380, wheelbase: 2.60, track: 1.62, cg: 0.46,
        power: 340, torque: 460, redline: 7600, idle: 850, gears: [3.9, 2.4, 1.7, 1.28, 1.0, 0.82], finalDrive: 3.6,
        topSpeed: 268, brakeForce: 15200, drag: 0.36, downforce: 0.6, steerLock: 0.58, gripF: 1.24, gripR: 1.16,
        handbrakeGrip: 0.42, wheelRadius: 0.34, drive: 'rwd', paint: '#1f7d8a', accent: '#0d3b41',
        dims: { L: 4.30, W: 2.02, sill: 0.20, nose: 0.66, hood: 0.82, belt: 0.90, deck: 0.84, roof: 1.12, roofRear: -0.50, roofFront: 0.28, cabinRear: -0.86, cabinFront: 1.00, windBase: 0.92, hoodEnd: 1.52, wing: true },
        shell: [1, 1, 1], price: 0, blurb: 'Quickest off the line. The tail steps out if you ask it to.'
    },
    sedan: {
        name: 'Meridian 400', cls: 'Luxury sedan', mass: 1780, wheelbase: 3.00, track: 1.60, cg: 0.48,
        power: 265, torque: 400, redline: 6500, idle: 700, gears: [3.1, 2.0, 1.45, 1.1, 0.86, 0.7], finalDrive: 3.2,
        topSpeed: 235, brakeForce: 16000, drag: 0.33, downforce: 0.58, steerLock: 0.5, gripF: 1.54, gripR: 1.56,
        handbrakeGrip: 0.62, wheelRadius: 0.36, drive: 'awd', paint: '#dcd8ce', accent: '#8d8a80',
        dims: { L: 5.10, W: 1.82, sill: 0.26, nose: 0.82, hood: 0.96, belt: 1.06, deck: 1.00, roof: 1.42, roofRear: -1.02, roofFront: 0.78, cabinRear: -1.58, cabinFront: 1.30, windBase: 1.15, hoodEnd: 1.80 },
        shell: [1, 1, 1], price: 0, blurb: 'Steadiest through the corners. All-wheel drive holds the line.'
    },
    hatch: {
        name: 'Cirra GT', cls: 'Hot hatch', mass: 1190, wheelbase: 2.42, track: 1.54, cg: 0.45,
        power: 252, torque: 380, redline: 7200, idle: 800, gears: [3.6, 2.3, 1.65, 1.24, 1.0, 0.84], finalDrive: 3.9,
        topSpeed: 238, brakeForce: 14600, drag: 0.38, downforce: 0.45, steerLock: 0.62, gripF: 1.36, gripR: 1.16,
        handbrakeGrip: 0.5, wheelRadius: 0.32, drive: 'fwd', paint: '#d9642a', accent: '#7a3413',
        dims: { L: 3.72, W: 1.78, sill: 0.24, nose: 0.80, hood: 0.92, belt: 1.02, deck: 1.02, roof: 1.50, roofRear: -1.02, roofFront: 0.34, cabinRear: -1.18, cabinFront: 1.06, windBase: 1.02, hoodEnd: 1.34, spoiler: true },
        shell: [1, 1, 1], price: 2400, blurb: 'Lightest of the three. Turns in hard and loves tight streets.'
    }
};

function paintTexture(hex) {
    const c = makeCanvas(64, 64), ctx = c.getContext('2d');
    ctx.fillStyle = hex; ctx.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
        ctx.fillRect(Math.random() * 64, Math.random() * 64, 1, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function tyreTexture() {
    const c = makeCanvas(128, 128), ctx = c.getContext('2d');
    ctx.fillStyle = '#131416'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#1e2024'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#0b0c0d'; ctx.lineWidth = 2;
    for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46);
        ctx.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function plateTexture(text) {
    const c = makeCanvas(256, 64), ctx = c.getContext('2d');
    ctx.fillStyle = '#e9e6d8'; ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#2b3f52'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 252, 60);
    ctx.fillStyle = '#1d2733'; ctx.font = 'bold 34px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

export function buildCarMesh(preset) {
    const g = new THREE.Group();
    const d = Object.assign({
        L: 4.42, W: 1.9, sill: 0.24, nose: 0.80, hood: 0.92, belt: 1.00, deck: 0.90,
        roof: 1.32, roofRear: -0.62, roofFront: 0.10, cabinRear: -0.78, cabinFront: 1.02,
        windBase: 1.10, hoodEnd: 1.72, wing: false, spoiler: false
    }, preset.dims || {});
    const L = d.L, W = d.W, hx = L / 2;

    const paintMap = paintTexture(preset.paint);
    const paint = new THREE.MeshPhysicalMaterial({
        map: paintMap, color: 0xffffff, metalness: 0.5, roughness: 0.3,
        clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.0
    });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x14202a, metalness: 0.35, roughness: 0.06, transparent: true, opacity: 0.62, envMapIntensity: 1.6 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.5, metalness: 0.4 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd6d9dc, roughness: 0.18, metalness: 1.0 });
    const tyreMat = new THREE.MeshStandardMaterial({ map: tyreTexture(), color: 0xffffff, roughness: 0.95, metalness: 0 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 1.0 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ea, emissive: new THREE.Color('#fff3d0'), emissiveIntensity: 1.1, roughness: 0.2, metalness: 0.1 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0d0d, emissive: new THREE.Color('#ff2a1a'), emissiveIntensity: 0.9, roughness: 0.35 });

    // side silhouette, rear bumper to nose: every car gets its own numbers here
    const P = [
        [-hx, d.sill + 0.06], [-hx + 0.02, d.deck * 0.62], [-hx + 0.10, d.deck],
        [d.cabinRear - 0.14, d.deck + 0.03], [d.cabinRear, d.belt],
        [d.roofRear, d.roof - 0.04], [d.roofFront, d.roof],
        [d.windBase, d.belt + 0.03], [d.hoodEnd, d.hood],
        [hx - 0.12, d.nose], [hx, d.nose * 0.72],
        [hx, d.sill + 0.06], [hx - 0.5, d.sill], [-hx + 0.5, d.sill]
    ];
    const shape = new THREE.Shape();
    shape.moveTo(P[0][0], P[0][1]);
    for (let i = 1; i < P.length; i++) shape.lineTo(P[i][0], P[i][1]);
    shape.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: W - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3, curveSegments: 4 });
    bodyGeo.translate(0, 0, -(W - 0.16) / 2);
    bodyGeo.rotateY(-Math.PI / 2);
    const bp = bodyGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
        const z = bp.getZ(i);
        const t = Math.min(1, Math.max(0, (z + hx + 0.06) / (2 * (hx + 0.06))));
        const taper = 0.9 + 0.1 * Math.sin(Math.PI * t);
        bp.setX(i, bp.getX(i) * taper);
    }
    bp.needsUpdate = true;
    bodyGeo.computeVertexNormals();

    const shell = new THREE.Group();
    g.add(shell);
    const body = new THREE.Mesh(bodyGeo, paint);
    body.castShadow = true; body.receiveShadow = true;
    shell.add(body);

    const C = [
        [d.cabinRear + 0.02, d.belt],
        [d.roofRear + 0.02, d.roof - 0.05],
        [d.roofFront, d.roof - 0.02],
        [d.windBase - 0.02, d.belt + 0.02]
    ];
    const cabShape = new THREE.Shape();
    cabShape.moveTo(C[0][0], C[0][1]);
    for (let i = 1; i < C.length; i++) cabShape.lineTo(C[i][0], C[i][1]);
    cabShape.closePath();
    const cabGeo = new THREE.ExtrudeGeometry(cabShape, { depth: W - 0.42, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
    cabGeo.translate(0, 0, -(W - 0.42) / 2);
    cabGeo.rotateY(-Math.PI / 2);
    const cabin = new THREE.Mesh(cabGeo, glass);
    cabin.castShadow = false;
    shell.add(cabin);

    const roofLen = Math.max(0.5, d.roofFront - d.roofRear + 0.10);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.50, 0.06, roofLen), paint);
    roof.position.set(0, d.roof, (d.roofRear + d.roofFront) / 2);
    roof.castShadow = true;
    shell.add(roof);

    // mirrors sit where the windscreen meets the front doors
    for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.05), trim);
        arm.position.set(side * (W / 2 + 0.02), d.belt + 0.10, d.cabinFront - 0.14);
        g.add(arm);
        const mir = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.20), paint);
        mir.position.set(side * (W / 2 + 0.12), d.belt + 0.12, d.cabinFront - 0.14);
        mir.castShadow = true;
        g.add(mir);
        const dh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.16), chrome);
        dh.position.set(side * (W / 2 + 0.02), d.belt - 0.06, (d.cabinRear + d.cabinFront) / 2 + 0.15);
        g.add(dh);
    }

    for (const side of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.10), headMat);
        hl.position.set(side * (W / 2 - 0.42), d.nose * 0.92, hx - 0.06);
        g.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.11, 0.08), tailMat);
        tl.position.set(side * (W / 2 - 0.40), d.deck * 0.95, -hx + 0.05);
        g.add(tl);
        const fog = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), headMat);
        fog.position.set(side * (W / 2 - 0.30), 0.46, hx - 0.02);
        g.add(fog);
        const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), chrome);
        ex.rotation.x = Math.PI / 2;
        ex.position.set(side * (W / 2 - 0.45), 0.30, -hx + 0.02);
        g.add(ex);
    }

    const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.56, 0.18, 0.08), trim);
    grille.position.set(0, d.nose * 0.70, hx - 0.03);
    g.add(grille);
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(W - 0.10, 0.06, 0.30), trim);
    splitter.position.set(0, d.sill + 0.02, hx - 0.14);
    g.add(splitter);
    const diff = new THREE.Mesh(new THREE.BoxGeometry(W - 0.20, 0.10, 0.24), trim);
    diff.position.set(0, d.sill + 0.06, -hx + 0.12);
    g.add(diff);

    if (d.wing) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(W - 0.35, 0.05, 0.34), paint);
        wing.position.set(0, d.deck + 0.22, -hx + 0.26);
        wing.castShadow = true;
        g.add(wing);
        for (const side of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.10), trim);
            post.position.set(side * 0.62, d.deck + 0.12, -hx + 0.26);
            g.add(post);
        }
    }
    if (d.spoiler) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(W - 0.40, 0.07, 0.22), trim);
        sp.position.set(0, d.roof + 0.04, d.roofRear - 0.02);
        sp.castShadow = true;
        g.add(sp);
    }

    const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture('SLM 42-19'), roughness: 0.6 });
    const plateF = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.13), plateMat);
    plateF.position.set(0, 0.42, hx - 0.02);
    g.add(plateF);
    const plateR = plateF.clone();
    plateR.position.set(0, 0.52, -hx + 0.02);
    plateR.rotation.y = Math.PI;
    g.add(plateR);

    const sh = preset.shell || [1, 1, 1];
    shell.scale.set(sh[0], sh[1], sh[2]);

    const wheels = [];
    const R = preset.wheelRadius;
    const tyreGeo = new THREE.CylinderGeometry(R, R, 0.26, 20);
    tyreGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(R * 0.66, R * 0.66, 0.27, 14);
    rimGeo.rotateZ(Math.PI / 2);
    const spokeGeo = new THREE.BoxGeometry(0.06, R * 1.2, 0.05);
    const discGeo = new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.04, 14);
    discGeo.rotateZ(Math.PI / 2);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x54585c, roughness: 0.4, metalness: 0.9 });

    const wx = (W - 0.16) / 2 - 0.02;
    const wz = preset.wheelbase / 2;
    for (const [sx, sz, steerable] of [[-1, 1, true], [1, 1, true], [-1, -1, false], [1, -1, false]]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * wx, R, sz * wz);
        const spin = new THREE.Group();
        const tyre = new THREE.Mesh(tyreGeo, tyreMat);
        tyre.castShadow = true;
        const rim = new THREE.Mesh(rimGeo, rimMat);
        const disc = new THREE.Mesh(discGeo, discMat);
        spin.add(tyre, rim, disc);
        for (let i = 0; i < 5; i++) {
            const sp = new THREE.Mesh(spokeGeo, rimMat);
            sp.rotation.x = (i / 5) * Math.PI * 2;
            sp.position.x = sx * 0.12;
            spin.add(sp);
        }
        pivot.add(spin);
        g.add(pivot);
        wheels.push({ pivot, spin, steerable, sx, sz });
    }

    const shadowTex = (() => {
        const c = makeCanvas(64, 64), ctx = c.getContext('2d');
        const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
        gr.addColorStop(0, 'rgba(0,0,0,0.55)');
        gr.addColorStop(0.6, 'rgba(0,0,0,0.25)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
    })();
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(L + 1.1, W + 1.3), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.03;
    g.add(contact);

    return { group: g, wheels, materials: { paint, glass, headMat, tailMat, trim }, contact };
}

export class Vehicle {
    constructor(preset, mesh) {
        this.preset = preset;
        this.mesh = mesh;
        this.pos = new THREE.Vector3(0, 0, 0);
        this.yaw = 0;
        this.vLong = 0;
        this.vLat = 0;
        this.yawRate = 0;
        this.gear = 1;
        this.rpm = preset.idle;
        this.throttle = 0;
        this.brake = 0;
        this.steerInput = 0;
        this.steerAngle = 0;
        this.handbrake = 0;
        this.wheelSpin = 0;
        this.slipF = 0; this.slipR = 0;
        this.longAccel = 0; this.latAccel = 0;
        this.damage = 0;
        this.y = 0;
        this.bodyRoll = 0; this.bodyPitch = 0;
        this.shiftTimer = 0;
        this.shiftFlash = 0;
        this.lastImpact = 0;
        this.odometer = 0;
        this.topSpeed = 0;
    }

    get speed() { return Math.hypot(this.vLong, this.vLat); }
    get speedKmh() { return this.speed * 3.6; }

    reset(x, z, yaw) {
        this.pos.set(x, 0, z);
        this.yaw = yaw;
        this.vLong = 0; this.vLat = 0; this.yawRate = 0;
        this.gear = 1; this.rpm = this.preset.idle;
        this.damage = 0;
    }

    gearRatio() { return this.preset.gears[this.gear - 1]; }

    rpmFromSpeed(speed) {
        const p = this.preset;
        const wheelRpm = (Math.abs(speed) / (2 * Math.PI * p.wheelRadius)) * 60;
        return clamp(wheelRpm * this.gearRatio() * p.finalDrive, p.idle, p.redline + 250);
    }

    step(dt, input, world) {
        const p = this.preset;
        this.world = world;
        this.throttle = damp(this.throttle, input.throttle, 12, dt);
        this.brake = damp(this.brake, input.brake, 16, dt);
        this.handbrake = damp(this.handbrake, input.handbrake, 18, dt);
        this.steerInput = damp(this.steerInput, input.steer, 9, dt);

        const speed = this.speed;
        const speedFactor = clamp(speed / 55, 0, 1);
        const maxSteer = p.steerLock * (1 - 0.72 * speedFactor);
        // positive steer input (right) must turn the car toward its right, which is -yaw
        this.steerAngle = -this.steerInput * maxSteer;

        const gearTopSpeed = (p.redline / (p.gears[this.gear - 1] * p.finalDrive)) * (2 * Math.PI * p.wheelRadius) / 60;
        if (this.shiftTimer > 0) {
            this.shiftTimer -= dt;
        } else {
            if (this.gear < p.gears.length && this.rpm > p.redline * 0.96 && this.throttle > 0.15 && this.vLong > 1) {
                this.gear++; this.shiftTimer = 0.16; this.shiftFlash = 1;
            } else if (this.gear > 1 && this.vLong >= 0 && this.rpm < p.redline * 0.42 && this.vLong < gearTopSpeed * 0.55) {
                this.gear--; this.shiftTimer = 0.12; this.shiftFlash = 1;
            }
        }
        const targetRpm = Math.max(p.idle, this.rpmFromSpeed(Math.abs(this.vLong)));
        this.rpm = damp(this.rpm, targetRpm + this.throttle * 400, 9, dt);

        const rn = clamp((this.rpm - p.idle) / (p.redline - p.idle), 0, 1.05);
        const torqueCurve = clamp(0.55 + 1.05 * Math.sin(Math.PI * Math.min(rn * 1.05, 1)) - 0.25 * rn, 0.2, 1.15);
        let driveForce = 0;
        if (this.shiftTimer <= 0) {
            const wheelTorque = p.torque * torqueCurve * this.throttle * this.gearRatio() * p.finalDrive;
            driveForce = wheelTorque / p.wheelRadius;
        }
        if (this.vLong < -0.4 && this.throttle > 0.1) driveForce = 0;

        if (input.reverse && this.vLong <= 0.6) driveForce = -Math.min(6500, p.torque * p.finalDrive * 2.4 / p.wheelRadius);

        const drag = 0.5 * 1.2 * p.drag * this.vLong * Math.abs(this.vLong);
        const rollRes = 12 * this.vLong;
        const brakeF = this.brake * p.brakeForce * Math.sign(this.vLong || 1);
        const hbF = this.handbrake * p.brakeForce * 0.42 * Math.sign(this.vLong || 1);

        const m = p.mass, gAcc = 9.81, L = p.wheelbase;
        const a = L * 0.47, b = L - a;
        const axPrev = this.longAccel;
        const loadF = (m * gAcc * b) / L - (m * axPrev * p.cg) / L;
        const loadR = (m * gAcc * a) / L + (m * axPrev * p.cg) / L;

        const eps = 0.9;
        const vAbs = Math.max(Math.abs(this.vLong), eps);
        const slipF = Math.atan2(this.vLat + this.yawRate * a, vAbs) - this.steerAngle;
        const slipR = Math.atan2(this.vLat - this.yawRate * b, vAbs);
        this.slipF = slipF; this.slipR = slipR;

        const muF = p.gripF, muR = p.gripR * (1 - 0.58 * this.handbrake);
        const curve = (slip, mu, load) => {
            const peak = 0.11;
            const s = clamp(slip / peak, -1.6, 1.6);
            return -mu * load * Math.sign(s) * Math.min(1, Math.abs(s) * (1.25 - 0.25 * Math.min(1, Math.abs(s))));
        };
        let fyf = curve(slipF, muF, loadF);
        let fyr = curve(slipR, muR, loadR);

        const maxF = muF * loadF * 1.05;
        const usedF = clamp(Math.abs(driveForce - brakeF) / Math.max(maxF, 1), 0, 1);
        fyf *= Math.sqrt(Math.max(0.15, 1 - usedF * usedF * 0.55));

        const cosS = Math.cos(this.steerAngle), sinS = Math.sin(this.steerAngle);
        const fx = driveForce - brakeF - hbF - drag - rollRes - fyf * sinS;
        const fy = fyf * cosS + fyr;

        this.longAccel = fx / m;
        this.latAccel = fy / m;

        this.vLong += (this.longAccel + this.yawRate * this.vLat) * dt;
        this.vLat += (this.latAccel - this.yawRate * this.vLong) * dt;
        this.vLat *= 1 - Math.min(0.9, 2.2 * dt * (1 - this.handbrake * 0.6));

        const Iz = (m * (L * L + p.track * p.track)) / 12 * 1.25;
        const yawTorque = a * fyf * cosS - b * fyr;
        this.yawRate += (yawTorque / Iz) * dt;
        this.yawRate *= 1 - Math.min(0.6, 1.4 * dt);
        if (Math.abs(this.vLong) < 2.5) this.yawRate *= 1 - Math.min(0.9, 6 * dt);

        this.yaw += this.yawRate * dt;

        const fwdX = Math.sin(this.yaw), fwdZ = Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
        this.pos.x += (fwdX * this.vLong + rightX * this.vLat) * dt;
        this.pos.z += (fwdZ * this.vLong + rightZ * this.vLat) * dt;
        this.odometer += speed * dt;
        this.topSpeed = Math.max(this.topSpeed, this.speedKmh);

        const hit = world.isBlocked(this.pos.x, this.pos.z);
        if (hit) {
            const cx = clamp(this.pos.x, hit.x0, hit.x1);
            const cz = clamp(this.pos.z, hit.z0, hit.z1);
            let nx = this.pos.x - cx, nz = this.pos.z - cz;
            const len = Math.hypot(nx, nz);
            if (len < 0.001) {
                const dl = this.pos.x - hit.x0, dr = hit.x1 - this.pos.x, dt2 = this.pos.z - hit.z0, db = hit.z1 - this.pos.z;
                const mn = Math.min(dl, dr, dt2, db);
                nx = mn === dl ? -1 : mn === dr ? 1 : 0;
                nz = mn === dt2 ? -1 : mn === db ? 1 : 0;
            } else { nx /= len; nz /= len; }
            this.pos.x += nx * 0.35; this.pos.z += nz * 0.35;
            const vn = this.vLong * (fwdX * nx + fwdZ * nz) + this.vLat * (rightX * nx + rightZ * nz);
            if (vn < 0) {
                const impact = Math.abs(vn);
                this.vLong *= 0.55; this.vLat *= 0.35; this.yawRate *= 0.5;
                this.damage = clamp(this.damage + impact * 0.004, 0, 1);
                this.lastImpact = impact;
            }
        }

        // world bounds
        const bnd = world.bounds;
        if (this.pos.x < bnd.x0) { this.pos.x = bnd.x0; this.vLong *= 0.4; }
        if (this.pos.x > bnd.x1) { this.pos.x = bnd.x1; this.vLong *= 0.4; }
        if (this.pos.z < bnd.z0) { this.pos.z = bnd.z0; this.vLong *= 0.4; }
        if (this.pos.z > bnd.z1) { this.pos.z = bnd.z1; this.vLong *= 0.4; }

        const gh = world.heightAt(this.pos.x, this.pos.z);
        this.y = damp(this.y, gh, 14, dt);

        const targetRoll = clamp(-this.latAccel * 0.012, -0.09, 0.09);
        const targetPitch = clamp(this.longAccel * 0.0075, -0.06, 0.06);
        this.bodyRoll = damp(this.bodyRoll, targetRoll, 8, dt);
        this.bodyPitch = damp(this.bodyPitch, targetPitch, 8, dt);

        this.wheelSpin += (this.vLong / p.wheelRadius) * dt;
        this.shiftFlash = Math.max(0, this.shiftFlash - dt * 4);
        this.damage = clamp(this.damage, 0, 1);
    }

    syncMesh() {
        const m = this.mesh;
        m.group.position.set(this.pos.x, this.y, this.pos.z);
        m.group.rotation.set(-this.bodyPitch, this.yaw, this.bodyRoll);
        for (const w of m.wheels) {
            // each wheel rides its own patch of ground: kerbs lift it, the verge drops it
            const lx = w.pivot.position.x, lz = w.pivot.position.z;
            const dx = lx * Math.cos(this.yaw) + lz * Math.sin(this.yaw);
            const dz = -lx * Math.sin(this.yaw) + lz * Math.cos(this.yaw);
            const gh = this.world ? this.world.heightAt(this.pos.x + dx, this.pos.z + dz) : 0;
            w.pivot.position.y = this.preset.wheelRadius + clamp(gh - this.y, -0.24, 0.24);
            w.spin.rotation.x = this.wheelSpin;
            if (w.steerable) w.pivot.rotation.y = this.steerAngle;
        }
        const brakeGlow = Math.max(this.brake, this.handbrake * 0.8);
        m.materials.tailMat.emissiveIntensity = 0.35 + brakeGlow * 2.4;
    }
}
