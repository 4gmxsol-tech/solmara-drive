// SOLMARA DRIVE - traffic and pedestrians: lane following, signals, and people on the sidewalks.
import * as THREE from './three.module.js';
import { clamp, RNG } from './core.js';
import { ROADS } from './city.js';

const COASTAL = { z: 320 };
const NORTH = { z: -320 };

function buildLanes() {
    const lanes = [];
    const x0 = ROADS.avenueX0, x1 = ROADS.avenueX1;
    for (const z of [-1.9, -5.6]) lanes.push({ axis: 'x', fixed: z, from: x0, to: x1, dir: 1, yaw: Math.PI / 2, limit: 16.5, group: 'main', stops: ROADS.crossX });
    for (const z of [1.9, 5.6]) lanes.push({ axis: 'x', fixed: z, from: x1, to: x0, dir: -1, yaw: -Math.PI / 2, limit: 16.5, group: 'main', stops: ROADS.crossX });
    for (const z of [COASTAL.z - 2.4, COASTAL.z - 6.0]) lanes.push({ axis: 'x', fixed: z, from: x0, to: x1, dir: 1, yaw: Math.PI / 2, limit: 18, group: 'main', stops: ROADS.crossX });
    for (const z of [COASTAL.z + 2.4, COASTAL.z + 6.0]) lanes.push({ axis: 'x', fixed: z, from: x1, to: x0, dir: -1, yaw: -Math.PI / 2, limit: 18, group: 'main', stops: ROADS.crossX });
    lanes.push({ axis: 'x', fixed: NORTH.z - 2.4, from: x0, to: x1, dir: 1, yaw: Math.PI / 2, limit: 16, group: 'main', stops: ROADS.crossX });
    lanes.push({ axis: 'x', fixed: NORTH.z + 2.4, from: x1, to: x0, dir: -1, yaw: -Math.PI / 2, limit: 16, group: 'main', stops: ROADS.crossX });
    for (const cx of ROADS.crossX) {
        lanes.push({ axis: 'z', fixed: cx + 2.4, from: -300, to: 300, dir: 1, yaw: 0, limit: 11, group: 'cross', stops: [0] });
        lanes.push({ axis: 'z', fixed: cx - 2.4, from: 300, to: -300, dir: -1, yaw: Math.PI, limit: 11, group: 'cross', stops: [0] });
    }
    for (const l of lanes) { l.length = Math.abs(l.to - l.from); l.cars = []; }
    return lanes;
}

function buildCarGeometry() {
    const body = new THREE.BoxGeometry(1.82, 0.62, 4.3);
    const cabin = new THREE.BoxGeometry(1.6, 0.56, 2.2);
    const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8);
    wheel.rotateZ(Math.PI / 2);
    return { body, cabin, wheel };
}

export class TrafficSystem {
    constructor(scene, city, qualityName) {
        this.scene = scene;
        this.city = city;
        this.rng = new RNG(9182);
        this.qualityName = qualityName;
        this.lanes = buildLanes();
        this.group = new THREE.Group();
        this.group.name = 'traffic';
        scene.add(this.group);

        const { body, cabin, wheel } = buildCarGeometry();
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b262d, roughness: 0.18, metalness: 0.6 });
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
        const maxCars = qualityName === 'battery' ? 16 : qualityName === 'balanced' ? 26 : 34;
        this.maxCars = maxCars;
        this.bodyInst = new THREE.InstancedMesh(body, bodyMat, maxCars);
        this.cabinInst = new THREE.InstancedMesh(cabin, glassMat, maxCars);
        this.wheelInst = new THREE.InstancedMesh(wheel, wheelMat, maxCars * 4);
        this.bodyInst.castShadow = true;
        this.cabinInst.castShadow = true;
        this.bodyInst.frustumCulled = false;
        this.cabinInst.frustumCulled = false;
        this.wheelInst.frustumCulled = false;
        this.group.add(this.bodyInst, this.cabinInst, this.wheelInst);

        const tailGeo = new THREE.BoxGeometry(1.5, 0.1, 0.06);
        const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0b0b, emissive: new THREE.Color('#ff3322'), emissiveIntensity: 1.2 });
        this.tailInst = new THREE.InstancedMesh(tailGeo, tailMat, maxCars);
        this.tailInst.frustumCulled = false;
        this.group.add(this.tailInst);

        this.cars = [];
        const colours = ['#d9dde0', '#2f3d4d', '#8c3b32', '#2d5c4a', '#cfc6b0', '#3a3a3d', '#6f8fa8', '#a35b2a', '#e0d8c6', '#4b4f57'];
        for (let i = 0; i < maxCars; i++) {
            const lane = this.lanes[i % this.lanes.length];
            const car = { lane, s: this.rng.range(0, lane.length), speed: lane.limit * 0.7, pos: new THREE.Vector2() };
            lane.cars.push(car);
            this.cars.push(car);
        }
        const c = new THREE.Color();
        this.cars.forEach((car, i) => { c.set(this.rng.pick(colours)); this.bodyInst.setColorAt(i, c); });
        if (this.bodyInst.instanceColor) this.bodyInst.instanceColor.needsUpdate = true;

        this.buildPedestrians();
        this.signalTimer = 0;
        this.mainGreen = true;
        this.amber = false;
    }

    buildPedestrians() {
        const rng = this.rng;
        const bodyGeo = new THREE.CapsuleGeometry(0.19, 0.6, 3, 6);
        const headGeo = new THREE.SphereGeometry(0.14, 8, 6);
        const legGeo = new THREE.BoxGeometry(0.14, 0.62, 0.16);
        const armGeo = new THREE.BoxGeometry(0.1, 0.5, 0.12);
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xc99b74, roughness: 0.85 });
        const clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
        const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.9 });

        // weight the blocks that line the avenue, so the street the player starts on is the busiest
        const weighted = [];
        this.city.blocks.forEach((b, idx) => {
            const onAvenue = b.z1 > -40 && b.z0 < 40;
            const reps = onAvenue ? 6 : 1;
            for (let k = 0; k < reps; k++) weighted.push(idx);
        });
        this.weightedBlocks = weighted;
        const count = this.pedCount();
        const crossCount = 12;
        const total = count + crossCount;
        this.peds = [];
        this.pedBody = new THREE.InstancedMesh(bodyGeo, clothMat, total);
        this.pedHead = new THREE.InstancedMesh(headGeo, skinMat, total);
        this.pedLegs = new THREE.InstancedMesh(legGeo, legMat, total * 2);
        this.pedArms = new THREE.InstancedMesh(armGeo, clothMat, total * 2);
        [this.pedBody, this.pedHead, this.pedLegs, this.pedArms].forEach(m => { m.frustumCulled = false; m.castShadow = true; this.group.add(m); });

        const colours = ['#2f4f6f', '#7a3b3b', '#3b6b4f', '#8a7a55', '#4a3f5c', '#2b2b2f', '#b8694a', '#5d7f8c', '#d8d2c4', '#6d4b3a'];
        const c = new THREE.Color();
        for (let i = 0; i < count; i++) {
            const block = this.city.blocks[this.rng.pick(this.weightedBlocks)];
            const walk = ROADS.walk;
            const x0 = block.x0 + walk / 2 + 0.4, x1 = block.x1 - walk / 2 - 0.4;
            const z0 = block.z0 + walk / 2 + 0.4, z1 = block.z1 - walk / 2 - 0.4;
            const perimeter = 2 * ((x1 - x0) + (z1 - z0));
            const onAvenue = block.z1 > -40 && block.z0 < 40;
            const edgeZ = Math.abs(block.z1) < Math.abs(block.z0) ? z1 : z0;
            const ped = {
                block: { x0, x1, z0, z1, perimeter },
                edge: onAvenue && rng.chance(0.72) ? { x0, x1, z: edgeZ, len: x1 - x0 } : null,
                t: rng.range(0, perimeter), dir: rng.chance(0.5) ? 1 : -1,
                speed: rng.range(1.05, 1.6), phase: rng.range(0, Math.PI * 2),
                scale: rng.range(0.9, 1.08), offset: rng.range(-0.45, 0.45),
                panic: 0, pos: new THREE.Vector2(), yaw: 0
            };
            c.set(rng.pick(colours));
            this.pedBody.setColorAt(i, c);
            this.pedArms.setColorAt(i * 2, c);
            this.pedArms.setColorAt(i * 2 + 1, c);
            this.peds.push(ped);
        }
        // people waiting at the kerb to cross the avenue
        const crossings = [-160, 0, 160];
        for (let i = 0; i < crossCount; i++) {
            const cx = crossings[i % crossings.length] + (i % 2 === 0 ? 10.6 : -10.6);
            const side = i < crossCount / 2 ? 1 : -1;
            const ped = {
                crossing: { x: cx, side, state: 'wait', t: 0 },
                speed: rng.range(1.25, 1.7), phase: rng.range(0, Math.PI * 2),
                scale: rng.range(0.9, 1.08), offset: rng.range(-0.5, 0.5), panic: 0,
                pos: new THREE.Vector2(cx, side * 12.4), yaw: side > 0 ? Math.PI : 0
            };
            c.set(rng.pick(colours));
            const idx = count + i;
            this.pedBody.setColorAt(idx, c);
            this.pedArms.setColorAt(idx * 2, c);
            this.pedArms.setColorAt(idx * 2 + 1, c);
            this.peds.push(ped);
        }
        if (this.pedBody.instanceColor) this.pedBody.instanceColor.needsUpdate = true;
        if (this.pedArms.instanceColor) this.pedArms.instanceColor.needsUpdate = true;
    }

    pedCount() {
        const q = this.qualityName || 'high';
        return q === 'battery' ? 60 : q === 'balanced' ? 100 : 150;
    }

    pointOnBlock(b, t) {
        const w = b.x1 - b.x0, d = b.z1 - b.z0;
        let s = ((t % b.perimeter) + b.perimeter) % b.perimeter;
        if (s < w) return [b.x0 + s, b.z0, Math.PI / 2];
        s -= w;
        if (s < d) return [b.x1, b.z0 + s, 0];
        s -= d;
        if (s < w) return [b.x1 - s, b.z1, -Math.PI / 2];
        s -= w;
        return [b.x0, b.z1 - s, Math.PI];
    }

    updateSignals(dt) {
        this.signalTimer += dt;
        if (this.mainGreen && !this.amber && this.signalTimer > 15) { this.amber = true; this.signalTimer = 0; }
        else if (this.mainGreen && this.amber && this.signalTimer > 2.2) { this.mainGreen = false; this.amber = false; this.signalTimer = 0; }
        else if (!this.mainGreen && !this.amber && this.signalTimer > 11) { this.amber = true; this.signalTimer = 0; }
        else if (!this.mainGreen && this.amber && this.signalTimer > 2.2) { this.mainGreen = true; this.amber = false; this.signalTimer = 0; }
    }

    distanceToStop(car) {
        const lane = car.lane;
        if (!lane.stops || !lane.stops.length) return Infinity;
        const pos = lane.from + lane.dir * car.s;
        let best = Infinity;
        for (const stop of lane.stops) {
            const d = (stop - pos) * lane.dir;
            if (d > -1.2 && d < best) best = d;
        }
        return best;
    }

    update(dt, player, playerSpeed) {
        this.updateSignals(dt);
        const mainStops = !this.mainGreen;
        const crossStops = this.mainGreen;

        for (const car of this.cars) {
            const lane = car.lane;
            const blocked = lane.group === 'main' ? mainStops : crossStops;
            let target = lane.limit;

            if (blocked) {
                const d = this.distanceToStop(car);
                if (d < 32 && d > -1) target = Math.min(target, Math.max(0, (d - 2.6) * 0.6));
            }
            let aheadGap = Infinity;
            for (const other of lane.cars) {
                if (other === car) continue;
                const gap = other.s - car.s;
                if (gap > 0 && gap < aheadGap) aheadGap = gap;
            }
            if (aheadGap < 18) target = Math.min(target, Math.max(0, (aheadGap - 5.4) * 1.1));

            const cx = lane.axis === 'x' ? lane.from + lane.dir * car.s : lane.fixed;
            const cz = lane.axis === 'x' ? lane.fixed : lane.from + lane.dir * car.s;
            car.pos.set(cx, cz);
            const tx = player.x - cx, tz = player.z - cz;
            const along = tx * Math.sin(lane.yaw) + tz * Math.cos(lane.yaw);
            const across = Math.abs(tx * Math.cos(lane.yaw) - tz * Math.sin(lane.yaw));
            if (along > 0 && along < 13 && across < 2.8) target = Math.min(target, Math.max(0, (along - 4.5) * 1.5));

            const accel = target > car.speed ? 4.2 : -9.0;
            car.speed = clamp(car.speed + accel * dt, 0, lane.limit);
            car.s += car.speed * dt;
            if (car.s > lane.length) car.s -= lane.length;
        }

        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
        const up = new THREE.Vector3(0, 1, 0);
        let wi = 0;
        this.cars.forEach((car, i) => {
            const lane = car.lane;
            const x = lane.axis === 'x' ? lane.from + lane.dir * car.s : lane.fixed;
            const z = lane.axis === 'x' ? lane.fixed : lane.from + lane.dir * car.s;
            car.pos.set(x, z);
            q.setFromAxisAngle(up, lane.yaw);
            p.set(x, 0.62, z); m.compose(p, q, sc); this.bodyInst.setMatrixAt(i, m);
            p.set(x - Math.sin(lane.yaw) * 0.2, 1.18, z - Math.cos(lane.yaw) * 0.2); m.compose(p, q, sc); this.cabinInst.setMatrixAt(i, m);
            p.set(x - Math.sin(lane.yaw) * 2.16, 0.8, z - Math.cos(lane.yaw) * 2.16); m.compose(p, q, sc); this.tailInst.setMatrixAt(i, m);
            for (const [dx, dz] of [[-0.86, 1.4], [0.86, 1.4], [-0.86, -1.4], [0.86, -1.4]]) {
                const rx = dx * Math.cos(lane.yaw) + dz * Math.sin(lane.yaw);
                const rz = -dx * Math.sin(lane.yaw) + dz * Math.cos(lane.yaw);
                p.set(x + rx, 0.32, z + rz); m.compose(p, q, sc); this.wheelInst.setMatrixAt(wi++, m);
            }
        });
        this.bodyInst.instanceMatrix.needsUpdate = true;
        this.cabinInst.instanceMatrix.needsUpdate = true;
        this.wheelInst.instanceMatrix.needsUpdate = true;
        this.tailInst.instanceMatrix.needsUpdate = true;

        this.peds.forEach((ped, i) => {
            const near = Math.hypot(ped.pos.x - player.x, ped.pos.y - player.z);
            if (near < 10 && playerSpeed > 2.5) ped.panic = 1.2;
            else if (ped.panic > 0) ped.panic -= dt;

            let speed = ped.panic > 0 ? ped.speed * 1.9 : ped.speed;
            let bx, bz, yaw;
            if (ped.crossing) {
                const cr = ped.crossing;
                if (cr.state === 'wait' && !this.mainGreen) cr.state = 'walk';
                if (cr.state === 'walk') {
                    cr.t += speed * dt;
                    const z = cr.side * 12.4 - cr.side * cr.t;
                    ped.pos.set(cr.x + ped.offset, z);
                    yaw = cr.side > 0 ? Math.PI : 0;
                    ped.yaw = yaw;
                    if (cr.t >= 24.8) { cr.t = 0; cr.side = -cr.side; cr.state = 'wait'; }
                } else {
                    ped.pos.set(cr.x + ped.offset, cr.side * 12.4);
                    yaw = cr.side > 0 ? Math.PI : 0;
                    ped.yaw = yaw;
                }
                ped.phase += speed * dt * 3.4;
                bx = ped.pos.x; bz = ped.pos.y;
            } else {
            ped.t += ped.dir * speed * dt;
            ped.phase += speed * dt * 3.4;
            if (ped.edge) {
                if (ped.t > ped.edge.len) { ped.t = ped.edge.len; ped.dir = -1; }
                if (ped.t < 0) { ped.t = 0; ped.dir = 1; }
                bx = ped.edge.x0 + ped.t;
                bz = ped.edge.z;
                yaw = ped.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
            } else {
                [bx, bz, yaw] = this.pointOnBlock(ped.block, ped.t);
            }
            }
            if (!ped.crossing) {
                const away = ped.panic > 0 ? 0.9 : 0;
                const nx = Math.cos(yaw), nz = -Math.sin(yaw);
                ped.pos.set(bx + nx * (ped.offset + away * 0.6), bz + nz * (ped.offset + away * 0.6));
                ped.yaw = yaw;
            }

            const s = ped.scale;
            const swing = Math.sin(ped.phase) * 0.42;
            q.setFromAxisAngle(up, yaw);
            p.set(ped.pos.x, 1.02 * s, ped.pos.y); m.compose(p, q, new THREE.Vector3(s, s, s)); this.pedBody.setMatrixAt(i, m);
            p.set(ped.pos.x, 1.5 * s, ped.pos.y); m.compose(p, q, new THREE.Vector3(s, s, s)); this.pedHead.setMatrixAt(i, m);
            for (const side of [0, 1]) {
                const dirS = side === 0 ? 1 : -1;
                const lq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), swing * dirS).premultiply(q);
                const lx = ped.pos.x + Math.cos(yaw) * 0.1 * dirS;
                const lz = ped.pos.y - Math.sin(yaw) * 0.1 * dirS;
                p.set(lx, 0.42 * s, lz); m.compose(p, lq, new THREE.Vector3(s, s, s)); this.pedLegs.setMatrixAt(i * 2 + side, m);
                const aq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -swing * dirS).premultiply(q);
                p.set(lx, 1.1 * s, lz); m.compose(p, aq, new THREE.Vector3(s, s, s)); this.pedArms.setMatrixAt(i * 2 + side, m);
            }
        });
        this.pedBody.instanceMatrix.needsUpdate = true;
        this.pedHead.instanceMatrix.needsUpdate = true;
        this.pedLegs.instanceMatrix.needsUpdate = true;
        this.pedArms.instanceMatrix.needsUpdate = true;
    }

    resolvePlayer(player) {
        for (const car of this.cars) {
            const dx = player.pos.x - car.pos.x;
            const dz = player.pos.z - car.pos.y;
            const d = Math.hypot(dx, dz);
            if (d < 2.9) {
                const nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0;
                player.pos.x += nx * 0.5;
                player.pos.z += nz * 0.5;
                const impact = Math.abs(player.vLong);
                player.vLong *= 0.45;
                player.vLat *= 0.4;
                player.damage = clamp(player.damage + impact * 0.006, 0, 1);
                return impact;
            }
        }
        return 0;
    }

    signalState() { return { main: this.mainGreen, amber: this.amber }; }
}
