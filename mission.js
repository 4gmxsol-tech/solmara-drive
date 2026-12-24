// SOLMARA DRIVE - courier runs: a target beacon, a clock, a payout, and a clean fail.
import * as THREE from './three.module.js';
import { clamp, RNG } from './core.js';

export class Missions {
    constructor(scene, city) {
        this.scene = scene;
        this.city = city;
        this.rng = new RNG(4471);
        this.money = 0;
        this.streak = 0;
        this.state = 'idle';
        this.timeLeft = 0;
        this.distance = 0;
        this.reward = 0;
        this.toast = '';
        this.toastTime = 0;

        const group = new THREE.Group();
        this.group = group;
        scene.add(group);

        const ringGeo = new THREE.TorusGeometry(3.4, 0.26, 8, 28);
        const ringMat = new THREE.MeshStandardMaterial({ color: 0x0e2b2c, emissive: new THREE.Color('#5fe0cf'), emissiveIntensity: 2.2, roughness: 0.4 });
        this.ring = new THREE.Mesh(ringGeo, ringMat);
        this.ring.rotation.x = -Math.PI / 2;
        this.ring.position.y = 0.25;
        group.add(this.ring);

        const beamGeo = new THREE.CylinderGeometry(3.2, 3.2, 12, 20, 1, true);
        const beamMat = new THREE.MeshBasicMaterial({ color: 0x6fe6d4, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false });
        this.beam = new THREE.Mesh(beamGeo, beamMat);
        this.beam.position.y = 6;
        group.add(this.beam);

        const arrowGeo = new THREE.ConeGeometry(0.8, 2.2, 4);
        const arrowMat = new THREE.MeshStandardMaterial({ color: 0x123033, emissive: new THREE.Color('#7ff0dd'), emissiveIntensity: 2.6, roughness: 0.5 });
        this.pointer = new THREE.Mesh(arrowGeo, arrowMat);
        this.pointer.position.y = 9.5;
        group.add(this.pointer);

        group.visible = false;

        // places worth driving to, all on the road network
        this.spots = [];
        for (let x = -380; x <= 380; x += 70) {
            this.spots.push([x, 0]);
            this.spots.push([x, 320]);
        }
        for (const cx of [-320, -160, 0, 160, 320]) {
            this.spots.push([cx, -180]);
            this.spots.push([cx, 170]);
        }
    }

    startTutorial(carPos) {
        // first run only: a short hop straight down the avenue so the loop finishes before the player gets bored
        const tx = Math.round((carPos.x + 115) / 10) * 10;
        this.target = { x: tx, z: 0 };
        this.group.position.set(tx, 0, 0);
        this.distance = Math.hypot(tx - carPos.x, 0 - carPos.z);
        this.timeLimit = 60;
        this.timeLeft = 60;
        this.reward = 80;
        this.tutorial = { step: 0 };
        this.state = 'active';
        this.group.visible = true;
        return this.target;
    }

    coachText(car, input) {
        if (!this.tutorial || this.state !== 'active') return '';
        const t = this.tutorial;
        if (t.step === 0 && car.speedKmh > 10) t.step = 1;
        if (t.step === 1 && (Math.abs(input.steer) > 0.15 || this.distance < 85)) t.step = 2;
        if (t.step === 2 && this.distance < 34) t.step = 3;
        return ['Hold &#9650; to drive', 'Steer with &#9664; &#9654;', 'Follow the teal beacon', 'Drive into the ring'][t.step];
    }

    start(carPos) {
        this.pickTarget(carPos);
        this.state = 'active';
        this.group.visible = true;
        return this.target;
    }

    pickTarget(carPos) {
        let best = null;
        for (let tries = 0; tries < 40; tries++) {
            const spot = this.rng.pick(this.spots);
            const d = Math.hypot(spot[0] - carPos.x, spot[1] - carPos.z);
            if (d > 160 && d < 520) { best = spot; break; }
        }
        if (!best) best = this.rng.pick(this.spots);
        this.target = { x: best[0], z: best[1] };
        this.group.position.set(best[0], 0, best[1]);
        this.distance = Math.hypot(best[0] - carPos.x, best[1] - carPos.z);
        this.timeLimit = clamp(18 + this.distance / 7.5, 26, 95);
        this.timeLeft = this.timeLimit;
        this.reward = Math.round(60 + this.distance * 0.35);
    }

    update(dt, car, elapsed) {
        if (this.toastTime > 0) this.toastTime -= dt;
        if (this.state !== 'active') return;

        this.timeLeft -= dt;
        const d = Math.hypot(this.target.x - car.pos.x, this.target.z - car.pos.z);
        this.distance = d;

        const pulse = 1 + Math.sin(elapsed * 3.2) * 0.06;
        this.ring.scale.setScalar(pulse);
        this.beam.material.opacity = 0.1 + Math.sin(elapsed * 2.4) * 0.04;
        this.pointer.position.y = 9.5 + Math.sin(elapsed * 2.0) * 0.5;
        this.pointer.rotation.y = elapsed * 1.2;

        if (d < 9) {
            this.money += this.reward;
            this.streak += 1;
            if (this.tutorial) { this.tutorial = null; this.tutorialDone = true; }
            this.best = Math.max(this.best || 0, this.streak);
            this.toast = `Delivered · +${this.reward} cr`;
            this.toastTime = 2.6;
            this.pickTarget(car.pos);
            return;
        }
        if (this.timeLeft <= 0) {
            this.streak = 0;
            this.state = 'failed';
            this.group.visible = false;
        }
    }

    retry(carPos) {
        this.state = 'active';
        this.group.visible = true;
        this.pickTarget(carPos);
    }

    hudText() {
        if (this.state === 'failed') return 'Run failed';
        if (this.state !== 'active') return 'Courier run ready';
        const t = Math.max(0, this.timeLeft);
        const mm = Math.floor(t / 60);
        const ss = String(Math.floor(t % 60)).padStart(2, '0');
        return `Courier · ${mm}:${ss} · ${Math.round(this.distance)} m`;
    }
}
