// SOLMARA DRIVE - game shell: renderer, camera, input, HUD, quality, main loop.
import * as THREE from './three.module.js';
import { clamp, damp, lerp, RNG, makeSky, shortestAngle } from './core.js';
import { buildCity, ROADS } from './city.js';
import { buildCarMesh, Vehicle, CAR_PRESETS } from './vehicle.js';
import { AudioEngine } from './audio.js';
import { TrafficSystem } from './traffic.js';
import { SkidMarks, Dust, Rain } from './fx.js';
import { Missions } from './mission.js';

const TIME_PRESETS = [
    {
        name: 'Morning', elev: 42, azim: 140, sun: '#fff0d6', sunI: 2.8, top: '#2f6fa4', mid: '#a3cade', horizon: '#eae2cd',
        fog: '#dde2dc', fogNear: 300, fogFar: 1800, hemi: 1.5, exposure: 1.0, lamp: 0.0, emissive: 0.0, ambient: 0.4, cloud: 0.5, haze: '#dfe4dd', night: 0
    },
    {
        name: 'Noon', elev: 62, azim: 150, sun: '#fff6e2', sunI: 2.9, top: '#1f5e96', mid: '#7fb4d4', horizon: '#dbe7ea',
        fog: '#dbe5e6', fogNear: 320, fogFar: 2000, hemi: 1.4, exposure: 0.95, lamp: 0.0, emissive: 0.0, ambient: 0.4, cloud: 0.35, haze: '#e6eef0', night: 0
    },
    {
        name: 'Golden hour', elev: 33, azim: 214, sun: '#ffdcb0', sunI: 3.6, top: '#245f92', mid: '#9dc4da', horizon: '#f7d3ac',
        fog: '#e8cfb0', fogNear: 260, fogFar: 1750, hemi: 1.7, exposure: 1.1, lamp: 0.1, emissive: 0.1, ambient: 0.42, cloud: 0.6, haze: '#f2d6b0', night: 0
    },
    {
        name: 'Dusk', elev: 5, azim: 285, sun: '#ff9d63', sunI: 1.8, top: '#122a4d', mid: '#6a7ea6', horizon: '#e89a74',
        fog: '#b3948e', fogNear: 180, fogFar: 1100, hemi: 0.5, exposure: 1.1, lamp: 0.75, emissive: 0.55, ambient: 0.26, cloud: 0.5, haze: '#c09088', night: 0.2
    },
    {
        name: 'Night', elev: -9, azim: 300, sun: '#9fb6d8', sunI: 0.28, top: '#050b18', mid: '#0d1a2e', horizon: '#26364d',
        fog: '#141f2e', fogNear: 110, fogFar: 760, hemi: 0.2, exposure: 1.2, lamp: 1.0, emissive: 1.0, ambient: 0.14, cloud: 0.22, haze: '#0e1826', night: 1
    }
];

const QUALITY = {
    ultra: { dpr: 2, shadow: 2048, shadowRange: 95, fogScale: 1.0, name: 'Ultra' },
    high: { dpr: 1.6, shadow: 1536, shadowRange: 80, fogScale: 0.9, name: 'High' },
    balanced: { dpr: 1.25, shadow: 1024, shadowRange: 65, fogScale: 0.8, name: 'Balanced' },
    battery: { dpr: 1.0, shadow: 512, shadowRange: 48, fogScale: 0.62, name: 'Battery saver' }
};

function store(key, value) {
    try {
        if (value === undefined) { const v = localStorage.getItem(key); return v === null ? null : JSON.parse(v); }
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (e) { return value === undefined ? null : false; }
}

const CSS = `
.sd-root { position: relative; width: 100%; height: 100%; overflow: hidden; background: #0a0f14; color: #f2f4f5;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-user-select: none; user-select: none;
  touch-action: none; border-radius: 14px; }
.sd-canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
.sd-hud { position: absolute; inset: 0; pointer-events: none; }
.sd-chip-btn { pointer-events: auto; cursor: pointer; }
.sd-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border-radius: 999px;
  background: rgba(9,17,22,0.55); border: 1px solid rgba(255,255,255,0.14); font-size: 11px; letter-spacing: 0.04em;
  backdrop-filter: blur(6px); color: #eaf1f2; }
.sd-top { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.sd-top-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.sd-chips { display: flex; gap: 6px; }
.sd-minimap { width: 96px; height: 96px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.18);
  background: rgba(9,17,22,0.55); backdrop-filter: blur(6px); }
.sd-bottom { position: absolute; left: 10px; right: 10px; bottom: 10px; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; }
.sd-speedo { display: flex; align-items: flex-end; gap: 8px; flex: 0 0 auto; padding: 8px 12px 8px 12px; border-radius: 14px;
  background: rgba(9,17,22,0.5); border: 1px solid rgba(255,255,255,0.12); backdrop-filter: blur(6px); }
.sd-speed { font-size: 34px; font-weight: 650; line-height: 0.95; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.sd-unit { font-size: 10px; letter-spacing: 0.12em; color: #9fb3b8; margin-bottom: 4px; }
.sd-gear { font-size: 15px; font-weight: 600; color: #6fd7c9; padding: 2px 7px; border-radius: 7px;
  border: 1px solid rgba(111,215,201,0.4); background: rgba(111,215,201,0.1); margin-bottom: 3px; }
.sd-tach { position: relative; height: 4px; width: 108px; border-radius: 2px; background: rgba(255,255,255,0.16); overflow: hidden; margin-bottom: 6px; }
.sd-tach-fill { position: absolute; inset: 0 auto 0 0; width: 0%; background: linear-gradient(90deg, #6fd7c9, #f3b45c 78%, #ff5d4d); }
.sd-pads { display: flex; gap: 8px; pointer-events: auto; }
.sd-pad { width: 62px; height: 62px; border-radius: 18px; display: grid; place-items: center; font-size: 20px; font-weight: 700;
  color: #f2f7f7; background: rgba(10,20,26,0.55); border: 1px solid rgba(255,255,255,0.2); backdrop-filter: blur(6px);
  transition: background 90ms ease, transform 90ms ease; }
.sd-pad.is-down { background: rgba(111,215,201,0.32); transform: scale(0.96); }
.sd-pad.sd-small { width: 48px; height: 48px; font-size: 12px; letter-spacing: 0.04em; border-radius: 14px; }
.sd-buttons { display: flex; gap: 5px; pointer-events: auto; flex-wrap: wrap; justify-content: flex-end; }
.sd-btn { min-width: 38px; height: 30px; padding: 0 7px; border-radius: 9px; display: grid; place-items: center; font-size: 10px;
  letter-spacing: 0.03em; color: #e9f2f3; background: rgba(10,20,26,0.55); border: 1px solid rgba(255,255,255,0.16);
  backdrop-filter: blur(6px); }
.sd-btn.is-on { background: rgba(111,215,201,0.28); border-color: rgba(111,215,201,0.55); color: #eafffb; }
.sd-mission { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 7px;
  padding: 5px 11px; border-radius: 999px; background: rgba(9,17,22,0.6); border: 1px solid rgba(111,215,201,0.35);
  font-size: 11px; letter-spacing: 0.03em; color: #eaf7f4; backdrop-filter: blur(6px); white-space: nowrap; }
.sd-compass { color: #6fe6d4; font-size: 12px; transition: transform 120ms linear; display: inline-block; }
.sd-mission.is-failed { border-color: rgba(255,120,110,0.5); color: #ffd9d4; }
.sd-coach { position: absolute; top: 46px; left: 50%; transform: translateX(-50%); padding: 7px 14px; border-radius: 999px;
  background: rgba(9,24,26,0.78); border: 1px solid rgba(111,215,201,0.55); color: #dffff8; font-size: 13px; letter-spacing: 0.02em;
  white-space: nowrap; box-shadow: 0 6px 20px rgba(0,0,0,0.35); animation: sdCoach 1.6s ease-in-out infinite; }
.sd-coach b { color: #7ff0dd; }
@keyframes sdCoach { 0%,100% { transform: translateX(-50%) translateY(0); } 50% { transform: translateX(-50%) translateY(-3px); } }
.sd-hint { position: absolute; left: 50%; transform: translateX(-50%); bottom: 88px; font-size: 11px; color: #cfe0e3;
  background: rgba(9,17,22,0.5); padding: 6px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.1);
  transition: opacity 600ms ease; white-space: nowrap; }
.sd-overlay { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(6,12,17,0.82);
  backdrop-filter: blur(3px); z-index: 5; }
.sd-overlay-card { text-align: center; padding: 18px 20px; max-width: 300px; }
.sd-overlay h2 { margin: 0 0 6px; font-size: 19px; letter-spacing: 0.02em; font-weight: 620; }
.sd-overlay p { margin: 0 0 14px; font-size: 12px; color: #b9ccd1; line-height: 1.5; }
.sd-overlay-actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.sd-overlay-actions.is-stack { flex-direction: column; align-items: stretch; gap: 6px; width: 100%; max-width: 330px; margin: 0 auto; }
.sd-cta.is-stack { display: block; text-align: left; padding: 9px 13px; line-height: 1.25; }
.sd-cta-sub { display: block; font-size: 10.5px; font-weight: 400; opacity: 0.78; margin-top: 2px; letter-spacing: 0; }
.sd-cta { pointer-events: auto; min-height: 44px; padding: 0 16px; border-radius: 12px; border: 1px solid rgba(111,215,201,0.5);
  background: rgba(111,215,201,0.16); color: #eafffb; font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
.sd-cta.sd-ghost { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.2); color: #dfeaec; }
.sd-loading { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; justify-content: flex-end;
  background: linear-gradient(#0b1c2b, #22415a 42%, #e2a878 78%, #f6d6b0); }
.sd-loading-art { position: absolute; inset: 0; overflow: hidden; }
.sd-loading-art::before { content: ''; position: absolute; left: -5%; right: -5%; bottom: 26%; height: 46%;
  background:
    linear-gradient(to top, rgba(10,22,32,0.95) 0%, rgba(10,22,32,0.75) 60%, rgba(10,22,32,0) 100%);
  clip-path: polygon(0% 100%, 0% 62%, 6% 62%, 6% 34%, 11% 34%, 11% 55%, 16% 55%, 16% 18%, 21% 18%, 21% 50%, 27% 50%, 27% 40%, 33% 40%, 33% 8%, 38% 8%, 38% 48%, 45% 48%, 45% 30%, 52% 30%, 52% 58%, 58% 58%, 58% 22%, 64% 22%, 64% 46%, 70% 46%, 70% 36%, 76% 36%, 76% 56%, 82% 56%, 82% 26%, 88% 26%, 88% 50%, 94% 50%, 94% 38%, 100% 38%, 100% 100%); }
.sd-loading-art::after { content: ''; position: absolute; left: 50%; bottom: 27%; width: 42%; height: 2px; transform: translateX(-50%);
  background: linear-gradient(90deg, transparent, rgba(255,222,180,0.85), transparent); filter: blur(1px); }
.sd-loading-body { position: relative; padding: 0 22px 26px; }
.sd-loading-title { font-size: 25px; font-weight: 700; letter-spacing: 0.16em; margin: 0 0 4px; color: #fdf6ea; }
.sd-loading-sub { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: rgba(253,246,234,0.72); margin: 0 0 16px; }
.sd-bar { height: 3px; border-radius: 2px; background: rgba(255,255,255,0.2); overflow: hidden; }
.sd-bar-fill { height: 100%; width: 4%; background: #f7e2c2; transition: width 220ms ease; }
.sd-loading-status { margin-top: 8px; font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: rgba(253,246,234,0.66); }
.sd-fallback { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; text-align: center; background: #0d1a24; }
.sd-fallback p { font-size: 13px; line-height: 1.6; color: #cfe0e3; max-width: 320px; }
.sd-debug { position: absolute; left: 10px; top: 112px; font: 10px/1.4 ui-monospace, monospace; color: #b8f0e6;
  background: rgba(0,0,0,0.45); padding: 5px 7px; border-radius: 6px; white-space: pre; }
.sd-map { position: absolute; inset: 0; z-index: 4; background: rgba(6,12,17,0.86); display: grid; place-items: center; padding: 12px; }
.sd-map canvas { width: 100%; max-width: 340px; aspect-ratio: 1; border-radius: 14px; border: 1px solid rgba(255,255,255,0.16); }
@media (max-width: 460px) {
  .sd-speed { font-size: 26px; }
  .sd-pad { width: 46px; height: 46px; border-radius: 13px; font-size: 15px; }
  .sd-minimap { width: 68px; height: 68px; }
  .sd-hint { display: none; }
  .sd-mission { top: 84px; font-size: 10px; padding: 4px 9px; }
  .sd-coach { top: 112px; font-size: 12px; padding: 6px 11px; }
  .sd-chip[data-car] { display: none; }
  .sd-chips { flex-wrap: nowrap; }
  .sd-btn { height: 26px; font-size: 9px; min-width: 34px; padding: 0 6px; letter-spacing: 0; }
  .sd-speed { font-size: 23px; }
  .sd-speedo { padding: 5px 8px; gap: 5px; }
  .sd-tach { width: 50px; }
  .sd-gear { font-size: 12px; padding: 1px 5px; }
  .sd-chip { font-size: 9px; padding: 3px 6px; }
  .sd-debug { top: 84px; font-size: 9px; }
}
`;

export function createGame(root, options = {}) {
    const debug = !!options.debug;
    root.innerHTML = '';
    root.classList.add('sd-root');
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    const canvas = document.createElement('canvas');
    canvas.className = 'sd-canvas';
    root.appendChild(canvas);

    const hud = document.createElement('div');
    hud.className = 'sd-hud';
    hud.innerHTML = `
      <div class="sd-top">
        <canvas class="sd-minimap" width="192" height="192"></canvas>
        <div class="sd-top-right">
          <div class="sd-buttons">
            <button class="sd-btn" data-action="camera" type="button">CAM</button>
            <button class="sd-btn" data-action="lights" type="button">LIGHTS</button>
            <button class="sd-btn" data-action="reset" type="button">RESET</button>
            <button class="sd-btn" data-action="handbrake" type="button">HAND</button>
            <button class="sd-btn" data-action="sound" type="button">SOUND</button>
          </div>
          <div class="sd-chips">
            <button class="sd-chip sd-chip-btn" data-weather type="button">Clear</button>
            <button class="sd-chip sd-chip-btn" data-timebtn type="button">Golden hour</button>
            <span class="sd-chip" data-money>0 cr</span>
            <button class="sd-chip sd-chip-btn" data-garage type="button">GARAGE</button>
            <span class="sd-chip" data-car>Vantis RS</span>
            <span class="sd-chip" data-camera>Chase</span>
          </div>
        </div>
      </div>
      <div class="sd-bottom">
        <div class="sd-pads">
          <div class="sd-pad" data-hold="left" type="button">&#9664;</div>
          <div class="sd-pad" data-hold="right" type="button">&#9654;</div>
        </div>
        <div class="sd-speedo">
          <div>
            <div class="sd-speed" data-speed>0</div>
            <div class="sd-unit">KM/H</div>
          </div>
          <div class="sd-gear" data-gear>N</div>
          <div class="sd-tach"><div class="sd-tach-fill" data-tach></div></div>
        </div>
        <div class="sd-pads">
          <div class="sd-pad" data-hold="brake" type="button">&#9660;</div>
          <div class="sd-pad" data-hold="throttle" type="button">&#9650;</div>
        </div>
      </div>
      <div class="sd-mission" data-mission>
        <div class="sd-compass" data-compass>&#9650;</div>
        <span data-missiontext>Courier run ready</span>
      </div>
      <div class="sd-coach" data-coach hidden></div>
      <div class="sd-hint" data-hint>Hold &#9664; &#9654; to steer, &#9650; &#9660; to drive. Keyboard: W A S D, space to drift.</div>
    `;
    root.appendChild(hud);

    const loading = document.createElement('div');
    loading.className = 'sd-loading';
    loading.innerHTML = `
      <div class="sd-loading-art"></div>
      <div class="sd-loading-body">
        <h1 class="sd-loading-title">SOLMARA DRIVE</h1>
        <p class="sd-loading-sub">Coastal city &middot; free roam</p>
        <div class="sd-bar"><div class="sd-bar-fill" data-bar></div></div>
        <div class="sd-loading-status" data-status>Starting</div>
      </div>`;
    root.appendChild(loading);
    const barFill = loading.querySelector('[data-bar]');
    const statusEl = loading.querySelector('[data-status]');

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    } catch (err) {
        loading.remove();
        const fb = document.createElement('div');
        fb.className = 'sd-fallback';
        fb.innerHTML = `<p>This device could not start WebGL, which the city needs to draw. Try another browser, or turn off any power-saving mode that blocks hardware graphics.</p>`;
        root.appendChild(fb);
        return { dispose() { root.innerHTML = ''; } };
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.35, 4200);

    let qualityKey = store('solmara.quality') || 'high';
    if (!QUALITY[qualityKey]) qualityKey = 'high';
    let quality = QUALITY[qualityKey];
    let renderScale = 1;

    const SAVE_KEY = 'solmara.save';
    const canSave = store('solmara.probe', 1) === true;
    const savedGame = canSave ? (store(SAVE_KEY) || {}) : {};

    const sunDir = new THREE.Vector3(0.2, 0.4, 0.9).normalize();
    const sky = makeSky(sunDir, {});
    scene.add(sky.mesh);

    const hemi = new THREE.HemisphereLight(0xbcd3e0, 0x6b6355, 0.6);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffd9a8, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadow, quality.shadow);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 520;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    scene.add(sun.target);
    const fill = new THREE.DirectionalLight(0x9fc4d8, 0.25);
    scene.add(fill);
    scene.fog = new THREE.Fog(0xe3c9ad, 170, 1050);

    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT = null;

    const city = buildCity(scene, quality);
    const traffic = new TrafficSystem(scene, city, qualityKey);
    const missions = new Missions(scene, city);
    missions.money = Math.max(0, savedGame.money | 0);
    missions.streak = Math.max(0, savedGame.streak | 0);
    missions.best = Math.max(0, savedGame.best | 0);

    let carKey = (savedGame.car && CAR_PRESETS[savedGame.car]) ? savedGame.car : 'coupe';
    let owned = Array.isArray(savedGame.owned) ? savedGame.owned.filter((k) => CAR_PRESETS[k]) : [];
    // anyone who was already driving a paid car keeps it: they picked it before it had a price
    if (CAR_PRESETS[carKey] && CAR_PRESETS[carKey].price > 0 && owned.indexOf(carKey) < 0) owned.push(carKey);
    let preset = CAR_PRESETS[carKey];
    let carMesh = buildCarMesh(preset);
    scene.add(carMesh.group);
    let car = new Vehicle(preset, carMesh);
    car.reset(-46, -3.4, Math.PI / 2);

    function spawnCar(key, x, z, yaw) {
        if (!CAR_PRESETS[key]) key = 'coupe';
        scene.remove(carMesh.group);
        carKey = key;
        preset = CAR_PRESETS[key];
        carMesh = buildCarMesh(preset);
        scene.add(carMesh.group);
        car = new Vehicle(preset, carMesh);
        car.reset(x, z, yaw);
        car.syncMesh();
        updateCamera(0.016);
        updateHud();
    }

    const skids = new SkidMarks(scene, 900);
    const dust = new Dust(scene, 220);
    const rain = new Rain(scene, qualityKey === 'battery' ? 800 : qualityKey === 'balanced' ? 1200 : 1600);
    let rainAmount = 0;
    let rainTarget = savedGame.rain ? 1 : 0;
    let flash = 0;
    let strikeTimer = 6 + Math.random() * 10;
    const STORM = {
        top: new THREE.Color('#2b3842'), mid: new THREE.Color('#4e5d66'),
        horizon: new THREE.Color('#77868a'), haze: new THREE.Color('#6b7a7d')
    };
    let baseColors = null;

    // ---- reflection probe: a cheap city proxy rendered into a cube map, so the paint
    // and glass show the buildings around the car instead of only the sky.
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(400, 20, 12), sky.mesh.material));
    const envGround = new THREE.Mesh(new THREE.CircleGeometry(500, 20), new THREE.MeshBasicMaterial({ color: 0x33383c }));
    envGround.rotation.x = -Math.PI / 2;
    envGround.position.y = -0.3;
    envScene.add(envGround);
    const proxyBoxes = [];
    for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x6d6a63 }));
        envScene.add(m);
        proxyBoxes.push(m);
    }
    const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    const cubeCam = new THREE.CubeCamera(1, 900, cubeRT);
    let envTimer = 0;
    const envInterval = (qualityKey === 'ultra' || qualityKey === 'high') ? 0.45 : qualityKey === 'balanced' ? 1.2 : 1e9;
    function refreshEnvProbe() {
        const near = [];
        for (const c of city.colliders) {
            const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
            const d = Math.hypot(cx - car.pos.x, cz - car.pos.z);
            if (d < 300) near.push({ c, d });
        }
        near.sort((a, b) => a.d - b.d);
        proxyBoxes.forEach((box, i) => {
            if (i < near.length) {
                const c = near[i].c;
                box.visible = true;
                box.position.set((c.x0 + c.x1) / 2, (c.h || 20) / 2, (c.z0 + c.z1) / 2);
                box.scale.set(Math.max(4, c.x1 - c.x0), Math.max(6, c.h || 20), Math.max(4, c.z1 - c.z0));
                const tone = 0.34 + ((i * 37) % 10) / 24;
                box.material.color.setRGB(tone, tone * 0.97, tone * 0.92);
            } else box.visible = false;
        });
        cubeCam.position.set(car.pos.x, 1.3, car.pos.z);
        cubeCam.update(renderer, envScene);
        carMesh.materials.paint.envMap = cubeRT.texture;
        carMesh.materials.paint.envMapIntensity = 0.95;
        carMesh.materials.glass.envMap = cubeRT.texture;
        carMesh.materials.glass.envMapIntensity = 1.4;
        carMesh.materials.paint.needsUpdate = true;
        carMesh.materials.glass.needsUpdate = true;
    }

    const headlights = [];
    for (const side of [-1, 1]) {
        const sl = new THREE.SpotLight(0xfff2d0, 0, 62, 0.42, 0.45, 1.2);
        sl.position.set(side * 0.6, 0.8, 2.1);
        sl.target.position.set(side * 0.9, 0.1, 22);
        carMesh.group.add(sl, sl.target);
        headlights.push(sl);
    }

    const audio = new AudioEngine();
    let lightsOn = false;
    let timeIndex = (Number.isInteger(savedGame.time) && savedGame.time >= 0 && savedGame.time < TIME_PRESETS.length) ? savedGame.time : 2;
    let cameraMode = 0;
    const CAMERA_NAMES = ['Chase', 'Close', 'Hood'];
    let paused = false;
    let mapOpen = false;
    let started = false;

    function applyTime(index) {
        timeIndex = (index + TIME_PRESETS.length) % TIME_PRESETS.length;
        const p = TIME_PRESETS[timeIndex];
        const el = THREE.MathUtils.degToRad(p.elev);
        const az = THREE.MathUtils.degToRad(p.azim);
        sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
        sky.uniforms.uSunDir.value.copy(sunDir);
        sky.uniforms.uTop.value.set(p.top);
        sky.uniforms.uMid.value.set(p.mid);
        sky.uniforms.uHorizon.value.set(p.horizon);
        sky.uniforms.uSunColor.value.set(p.sun);
        sky.uniforms.uCloud.value = p.cloud ?? 0.4;
        sky.uniforms.uHaze.value.set(p.haze ?? p.fog);
        sky.uniforms.uNight.value = p.night ?? 0;
        sun.color.set(p.sun);
        sun.intensity = p.sunI;
        fill.intensity = p.ambient;
        hemi.intensity = p.hemi;
        scene.fog.color.set(p.fog);
        scene.fog.near = p.fogNear * quality.fogScale;
        scene.fog.far = p.fogFar * quality.fogScale;
        renderer.toneMappingExposure = p.exposure;
        for (const m of city.materials.facades) m.emissiveIntensity = p.emissive * 1.5;
        for (const m of city.materials.lamps) {
            if (m.isSpriteMaterial) m.opacity = p.lamp * 0.85;
            else m.emissiveIntensity = p.lamp * 1.9;
        }
        lightsOn = p.lamp > 0.5;
        for (const sl of headlights) sl.intensity = lightsOn ? 95 : 0;
        carMesh.materials.headMat.emissiveIntensity = lightsOn ? 2.4 : 0.7;
        baseColors = { top: new THREE.Color(p.top), mid: new THREE.Color(p.mid), horizon: new THREE.Color(p.horizon), haze: new THREE.Color(p.haze ?? p.fog) };
        const timeChip = hud.querySelector('[data-time]') || hud.querySelector('[data-timebtn]');
        if (timeChip) timeChip.textContent = p.name;
        rebuildEnv();
    }

    function rebuildEnv() {
        if (envRT) envRT.dispose();
        const skyScene = new THREE.Scene();
        skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), sky.mesh.material));
        skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(498, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(TIME_PRESETS[timeIndex].fog), side: THREE.BackSide })));
        envRT = pmrem.fromScene(skyScene, 0.04);
        scene.environment = envRT.texture;
    }

    const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, reverse: false };
    const keys = new Set();
    const touch = { throttle: false, brake: false, left: false, right: false, hand: false };

    function keyDown(e) {
        const k = e.key.toLowerCase();
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
        if (keys.has(k)) return;
        keys.add(k);
        audio.init();
        if (k === 'c') cycleCamera();
        else if (k === 'l') toggleLights();
        else if (k === 'r') resetCar();
        else if (k === 'm') toggleMap();
        else if (k === 'p' || k === 'escape') togglePause();
        else if (k === 'h') audio.horn(true);
        else if (k === 't') applyTime(timeIndex + 1);
        else if (k === 'k') toggleRain();
        else if (k === 'g') { openGarage(); }
        else if (k === 'f') { if (missions.state === 'active') { missions.money += 0; } else { missions.retry(car.pos); } }
    }
    function keyUp(e) {
        const k = e.key.toLowerCase();
        keys.delete(k);
        if (k === 'h') audio.horn(false);
    }
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    function pointerHold(el, name) {
        const on = (e) => { e.preventDefault(); touch[name] = true; el.classList.add('is-down'); audio.init(); try { el.setPointerCapture(e.pointerId); } catch (err) { } };
        const off = () => { touch[name] = false; el.classList.remove('is-down'); };
        el.addEventListener('pointerdown', on);
        el.addEventListener('pointerup', off);
        el.addEventListener('pointercancel', off);
        el.addEventListener('pointerleave', off);
    }

    hud.querySelectorAll('[data-hold]').forEach(el => pointerHold(el, el.dataset.hold));

    let garageNote = '';
    function ownsCar(key) { const p = CAR_PRESETS[key]; return !!p && (!p.price || owned.indexOf(key) >= 0); }

    function openGarage() {
        audio.init();
        const rows = Object.entries(CAR_PRESETS).map(([key, p]) => {
            const line = `${p.cls} · ${p.power} hp · ${p.drive.toUpperCase()}${key === carKey ? ' · driving now' : ''}`;
            const blurb = p.blurb ? `${line} — ${p.blurb}` : line;
            if (!ownsCar(key)) {
                const short = Math.max(0, p.price - missions.money);
                const tag = short > 0 ? `Locked · ${p.price} cr · ${short} cr to go` : `Buy for ${p.price} cr`;
                return [`${p.name} · ${p.price} cr`, () => {
                    if (missions.money < p.price) {
                        garageNote = `You need ${short} more credits for the ${p.name}. Another ${Math.ceil(short / 150)} deliveries should do it.`;
                        openGarage();
                        return;
                    }
                    missions.money -= p.price;
                    owned.push(key);
                    garageNote = `Bought the ${p.name} for ${p.price} cr.`;
                    spawnCar(key, car.pos.x, car.pos.z, car.yaw);
                    persist();
                    openGarage();
                }, `${blurb} ${tag}.`];
            }
            return [`${p.name}`, () => {
                if (key !== carKey) { spawnCar(key, car.pos.x, car.pos.z, car.yaw); persist(); }
                hideOverlay();
            }, blurb];
        });
        rows.push(['Close', hideOverlay]);
        const body = garageNote || 'Three cars in the garage. Two are yours from the start; the Cirra GT is earned with credits from deliveries.';
        showOverlay('Garage', body, rows);
    }
    hud.querySelector('[data-garage]').addEventListener('click', (e) => { e.preventDefault(); openGarage(); });

    hud.querySelector('[data-weather]').addEventListener('click', (e) => { e.preventDefault(); toggleRain(); });
    hud.querySelector('[data-timebtn]').addEventListener('click', (e) => { e.preventDefault(); audio.init(); applyTime(timeIndex + 1); });
    hud.querySelectorAll('[data-action]').forEach(el => {
        el.addEventListener('click', (e) => {
            e.preventDefault();
            audio.init();
            const a = el.dataset.action;
            if (a === 'camera') cycleCamera();
            else if (a === 'lights') toggleLights();
            else if (a === 'reset') resetCar();
            else if (a === 'sound') toggleSound();
            else if (a === 'handbrake') { touch.hand = !touch.hand; el.classList.toggle('is-on', touch.hand); }
        });
    });

    function setRain(on) {
        rainTarget = on ? 1 : 0;
        const chip = hud.querySelector('[data-weather]');
        chip.textContent = on ? 'Rain' : 'Clear';
        chip.classList.toggle('is-on', on);
        audio.init();
    }
    function toggleRain() { setRain(rainTarget < 0.5); }

    function cycleCamera() {
        cameraMode = (cameraMode + 1) % CAMERA_NAMES.length;
        hud.querySelector('[data-camera]').textContent = CAMERA_NAMES[cameraMode];
    }
    function toggleLights() {
        lightsOn = !lightsOn;
        for (const sl of headlights) sl.intensity = lightsOn ? 95 : 0;
        carMesh.materials.headMat.emissiveIntensity = lightsOn ? 2.4 : 0.6;
    }
    function toggleSound() {
        audio.init();
        audio.setMuted(!audio.muted);
        hud.querySelector('[data-action="sound"]').classList.toggle('is-on', !audio.muted);
    }
    function resetCar() {
        car.reset(-46, -3.4, Math.PI / 2);
        camPos.set(car.pos.x - Math.sin(car.yaw) * 8, 4, car.pos.z - Math.cos(car.yaw) * 8);
    }
    function togglePause() {
        paused = !paused;
        if (paused) showOverlay('Paused', 'The city waits. Your car stays exactly where it is.', [['Resume', () => { paused = false; hideOverlay(); }], ['Reset car', () => { resetCar(); paused = false; hideOverlay(); }]]);
        else hideOverlay();
    }
    function toggleMap() {
        mapOpen = !mapOpen;
        if (mapOpen) {
            const el = document.createElement('div');
            el.className = 'sd-map';
            const c = document.createElement('canvas');
            c.width = 680; c.height = 680;
            el.appendChild(c);
            el.addEventListener('click', () => { mapOpen = false; el.remove(); });
            root.appendChild(el);
            drawMap(c.getContext('2d'), true);
        } else {
            const el = root.querySelector('.sd-map');
            if (el) el.remove();
        }
    }

    let overlayEl = null;
    function showOverlay(title, body, actions) {
        hideOverlay();
        const el = document.createElement('div');
        el.className = 'sd-overlay';
        el.innerHTML = `<div class="sd-overlay-card"><h2></h2><p></p><div class="sd-overlay-actions"></div></div>`;
        el.querySelector('h2').textContent = title;
        el.querySelector('p').textContent = body;
        const row = el.querySelector('.sd-overlay-actions');
        const stacked = actions.some((a) => a[2]);
        if (stacked) row.classList.add('is-stack');
        for (const [label, fn, sub] of actions) {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'sd-cta' + (stacked ? ' is-stack' : '');
            const strong = document.createElement('span');
            strong.textContent = label;
            b.appendChild(strong);
            if (sub) {
                const small = document.createElement('span');
                small.className = 'sd-cta-sub';
                small.textContent = sub;
                b.appendChild(small);
            }
            b.addEventListener('click', fn);
            row.appendChild(b);
        }
        root.appendChild(el);
        overlayEl = el;
    }
    function hideOverlay() { if (overlayEl) { overlayEl.remove(); overlayEl = null; } }

    const speedEl = hud.querySelector('[data-speed]');
    const gearEl = hud.querySelector('[data-gear]');
    const tachEl = hud.querySelector('[data-tach]');
    const hintEl = hud.querySelector('[data-hint]');
    const minimap = hud.querySelector('.sd-minimap');
    const mmCtx = minimap.getContext('2d');

    function drawMap(ctx, full) {
        const W = ctx.canvas.width, H = ctx.canvas.height;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#0d1b22';
        ctx.fillRect(0, 0, W, H);
        const span = full ? 920 : 200;
        const scale = W / span;
        const cx = full ? 0 : car.pos.x;
        const cz = full ? 20 : car.pos.z;
        const toX = (x) => W / 2 + (x - cx) * scale;
        const toY = (z) => H / 2 + (z - cz) * scale;
        ctx.fillStyle = '#123742';
        ctx.fillRect(0, toY(400), W, H);
        ctx.fillStyle = '#6d6042';
        ctx.fillRect(0, toY(340), W, Math.max(0, toY(400) - toY(340)));
        ctx.fillStyle = '#25332e';
        for (const b of city.blocks) {
            ctx.fillRect(toX(b.x0), toY(b.z0), (b.x1 - b.x0) * scale, (b.z1 - b.z0) * scale);
        }
        ctx.strokeStyle = '#9fb3b8';
        ctx.lineWidth = Math.max(1.5, 14 * scale);
        for (const r of city.mapRoads) {
            ctx.beginPath();
            ctx.moveTo(toX(r.x - r.w / 2), toY(r.z));
            ctx.lineTo(toX(r.x + r.w / 2), toY(r.z));
            ctx.moveTo(toX(r.x), toY(r.z - r.l / 2));
            ctx.lineTo(toX(r.x), toY(r.z + r.l / 2));
            ctx.stroke();
        }
        const px = toX(car.pos.x), py = toY(car.pos.z);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-car.yaw + Math.PI);
        ctx.fillStyle = '#6fd7c9';
        ctx.beginPath();
        ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        if (full) {
            ctx.fillStyle = 'rgba(233,242,243,0.92)';
            ctx.font = '600 24px ui-sans-serif, system-ui, sans-serif';
            ctx.fillText('Solmara', 18, 36);
            ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
            ctx.fillStyle = 'rgba(233,242,243,0.6)';
            ctx.fillText('Tap anywhere to close', 18, 60);
        }
    }

    const camPos = new THREE.Vector3(car.pos.x - 8, 4.2, car.pos.z);
    const camLook = new THREE.Vector3(car.pos.x, 1, car.pos.z);
    let shake = 0;

    let frozenCam = false;
    function updateCamera(dt) {
        if (frozenCam) return;
        const speed = car.speed;
        const fwdX = Math.sin(car.yaw), fwdZ = Math.cos(car.yaw);
        let dist = 7.2 + speed * 0.045;
        let height = 2.9 + speed * 0.008;
        let lookAhead = 4 + speed * 0.07;
        if (cameraMode === 1) { dist = 4.6 + speed * 0.02; height = 1.9; lookAhead = 3.2; }
        if (cameraMode === 2) { dist = 0.2; height = 1.32; lookAhead = 12; }

        let shrink = 1;
        let blocked = city.isBlocked(car.pos.x - fwdX * dist, car.pos.z - fwdZ * dist);
        while (blocked && shrink > 0.2) {
            shrink -= 0.15;
            blocked = city.isBlocked(car.pos.x - fwdX * dist * shrink, car.pos.z - fwdZ * dist * shrink);
        }
        const tx = car.pos.x - fwdX * dist * shrink;
        const tz = car.pos.z - fwdZ * dist * shrink;
        const targetY = car.y + height;

        const lag = cameraMode === 2 ? 22 : 9;
        camPos.x = damp(camPos.x, tx, lag, dt);
        camPos.y = damp(camPos.y, targetY, lag * 0.8, dt);
        camPos.z = damp(camPos.z, tz, lag, dt);

        camLook.x = damp(camLook.x, car.pos.x + fwdX * lookAhead, 11, dt);
        camLook.y = damp(camLook.y, car.y + 0.95, 8, dt);
        camLook.z = damp(camLook.z, car.pos.z + fwdZ * lookAhead, 11, dt);

        shake = Math.max(0, shake - dt * 2.4);
        const sh = shake * 0.12;
        camera.position.set(
            camPos.x + (Math.random() - 0.5) * sh,
            camPos.y + (Math.random() - 0.5) * sh,
            camPos.z + (Math.random() - 0.5) * sh
        );
        const roll = clamp(-car.bodyRoll * 1.15, -0.06, 0.06);
        camera.up.set(Math.sin(roll), Math.cos(roll), 0);
        camera.lookAt(camLook);
        const fov = cameraMode === 2 ? 70 : 56 + clamp(speed * 0.34, 0, 22);
        camera.fov = damp(camera.fov, fov, 4, dt);
        camera.updateProjectionMatrix();
    }

    function resize() {
        const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, quality.dpr);
        renderer.setPixelRatio(dpr * renderScale);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(() => resize());
    ro.observe(root);

    let frameTimes = [];
    function trackPerf(dtMs) {
        frameTimes.push(dtMs);
        if (frameTimes.length < 45) return;
        const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
        frameTimes = [];
        if (avg > 23 && renderScale > 0.62) { renderScale = Math.max(0.62, renderScale - 0.08); resize(); }
        else if (avg < 13.5 && renderScale < 1) { renderScale = Math.min(1, renderScale + 0.04); resize(); }
    }

    const clock = new THREE.Clock();
    let acc = 0;
    const FIXED = 1 / 120;
    let running = true;
    let elapsed = 0;
    let fps = 60;

    function readInput() {
        const left = keys.has('a') || keys.has('arrowleft') || touch.left;
        const right = keys.has('d') || keys.has('arrowright') || touch.right;
        const up = keys.has('w') || keys.has('arrowup') || touch.throttle;
        const down = keys.has('s') || keys.has('arrowdown') || touch.brake;
        input.steer = (left ? -1 : 0) + (right ? 1 : 0);
        input.throttle = up ? 1 : 0;
        input.brake = down ? 1 : 0;
        input.reverse = down && car.vLong < 0.7;
        input.handbrake = (keys.has(' ') || touch.hand) ? 1 : 0;
    }

    function stepWorld(dt) {
        readInput();
        car.step(dt, input, city);
        if (car.lastImpact > 2) {
            shake = Math.min(1.2, shake + car.lastImpact * 0.05);
            audio.impact(car.lastImpact);
            car.lastImpact = 0;
        }
        elapsed += dt;
    }

    const lastSkid = { l: null, r: null };
    function updateFx(dt) {
        const speed = car.speed;
        const slip = Math.max(Math.abs(car.slipR), Math.abs(car.slipF) * 0.55);
        const sliding = speed > 3.5 && (slip > 0.16 || car.handbrake > 0.35 || (car.brake > 0.65 && speed > 7));
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
        for (const side of [-1, 1]) {
            const wx = car.pos.x + rx * side * 0.78 - fx * 1.32;
            const wz = car.pos.z + rz * side * 0.78 - fz * 1.32;
            const key = side < 0 ? 'l' : 'r';
            if (sliding) {
                const prev = lastSkid[key];
                const alpha = clamp(0.18 + slip * 0.5 + car.brake * 0.25, 0.16, 0.6);
                if (prev) skids.add(prev[0], prev[1], wx, wz, 0.14, alpha);
                lastSkid[key] = [wx, wz];
                if (Math.random() < 0.55) {
                    dust.spawn(wx, 0.25, wz, -fx * 1.4 + (Math.random() - 0.5) * 0.8, 0.7 + Math.random() * 0.7, -fz * 1.4 + (Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 0.5, 1.6);
                }
            } else {
                lastSkid[key] = null;
                if (rainAmount > 0.25 && speed > 7 && Math.random() < 0.5) {
                    dust.spawn(wx, 0.22, wz, -fx * 2.2 + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.6, -fz * 2.2 + (Math.random() - 0.5) * 1.2, 0.55 + Math.random() * 0.35, 1.1);
                }
            }
        }
    }

    function applyWeather(dt) {
        const w = rainAmount;
        const p = TIME_PRESETS[timeIndex];
        rain.setIntensity(w);
        rain.update(dt, camera.position);
        city.setWet(w * 0.92);
        if (baseColors) {
            sky.uniforms.uTop.value.copy(baseColors.top).lerp(STORM.top, w * 0.85);
            sky.uniforms.uMid.value.copy(baseColors.mid).lerp(STORM.mid, w * 0.85);
            sky.uniforms.uHorizon.value.copy(baseColors.horizon).lerp(STORM.horizon, w * 0.8);
            sky.uniforms.uHaze.value.copy(baseColors.haze).lerp(STORM.haze, w * 0.85);
            sky.uniforms.uCloud.value = lerp(p.cloud ?? 0.4, 1.0, w);
            scene.fog.color.copy(baseColors.haze).lerp(STORM.haze, w * 0.8);
        }
        sun.intensity = p.sunI * (1 - 0.72 * w);
        hemi.intensity = p.hemi * (1 - 0.25 * w) + w * 0.2;
        scene.fog.near = p.fogNear * quality.fogScale * (1 - 0.45 * w);
        scene.fog.far = p.fogFar * quality.fogScale * (1 - 0.55 * w);
        renderer.toneMappingExposure = p.exposure * (1 - 0.12 * w);
        audio.setRain(w);
        if (w > 0.6) {
            strikeTimer -= dt;
            if (strikeTimer <= 0) { strikeTimer = 7 + Math.random() * 12; flash = 1; audio.thunder(); }
        }
        if (flash > 0) {
            flash = Math.max(0, flash - dt * 6);
            hemi.intensity += flash * 2.4;
            renderer.toneMappingExposure += flash * 0.35;
        }
    }

    function renderFrame(dt) {
        car.syncMesh();
        city.update(dt, elapsed);
        updateCamera(dt);
        const sx = Math.round(car.pos.x / 4) * 4, sz = Math.round(car.pos.z / 4) * 4;
        sun.target.position.set(sx, 0, sz);
        sun.position.set(sx + sunDir.x * 150, sunDir.y * 150 + 6, sz + sunDir.z * 150);
        const r = Math.round(quality.shadowRange * 1.6);
        sun.shadow.camera.left = -r; sun.shadow.camera.right = r;
        sun.shadow.camera.top = r; sun.shadow.camera.bottom = -r;
        sun.shadow.camera.updateProjectionMatrix();
        renderer.render(scene, camera);
    }

    let missionOverlayShown = false;
    let savedMoney = missions.money, savedStreak = missions.streak, savedTime = timeIndex, savedRain = rainTarget > 0.5;
    let savedTut = !!savedGame.tutorial;
    let savedCar = carKey;
    let savedOwned = owned.slice().sort().join(',');
    function persist() {
        const rainOn = rainTarget > 0.5;
        const tutDone = !!(missions.tutorialDone || savedGame.tutorial);
        const ownedKey = owned.slice().sort().join(',');
        if (missions.money === savedMoney && missions.streak === savedStreak && timeIndex === savedTime && rainOn === savedRain && tutDone === savedTut && carKey === savedCar && ownedKey === savedOwned) return;
        savedTut = tutDone; savedCar = carKey; savedOwned = ownedKey;
        savedMoney = missions.money; savedStreak = missions.streak; savedTime = timeIndex; savedRain = rainOn;
        store(SAVE_KEY, {
            v: 1, money: missions.money, streak: missions.streak,
            best: Math.max(missions.best || 0, missions.streak), time: timeIndex, rain: rainOn,
            tutorial: !!(missions.tutorialDone || savedGame.tutorial), car: carKey, owned: owned.slice()
        });
    }

    function updateHud() {
        const kmh = Math.round(car.speedKmh);
        speedEl.textContent = String(kmh);
        gearEl.textContent = car.vLong < -0.5 ? 'R' : String(car.gear);
        tachEl.style.width = `${clamp((car.rpm / car.preset.redline) * 100, 0, 100)}%`;
        const missionText = hud.querySelector('[data-missiontext]');
        const compass = hud.querySelector('[data-compass]');
        if (missionText) missionText.textContent = missions.hudText() + (missions.toastTime > 0 ? ` · ${missions.toast}` : '') + (canSave ? '' : ' · not saved here');
        hud.querySelector('[data-mission]').classList.toggle('is-failed', missions.state === 'failed');
        if (missions.target) {
            const bearing = Math.atan2(missions.target.x - car.pos.x, missions.target.z - car.pos.z);
            const rel = bearing - car.yaw;
            compass.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
        }
        hud.querySelector('[data-money]').textContent = `${missions.money} cr`;
        const carChip = hud.querySelector('[data-car]');
        if (carChip) carChip.textContent = preset.name;
        const coachEl = hud.querySelector('[data-coach]');
        const coach = missions.coachText(car, input);
        if (coach) { coachEl.innerHTML = coach; coachEl.hidden = false; } else if (!coachEl.hidden) { coachEl.hidden = true; }
        if (missions.state === 'failed' && !missionOverlayShown) {
            missionOverlayShown = true;
            showOverlay('Run failed', 'The clock ran out before the drop. The car is fine; the cargo is late.', [
                ['Try again', () => { missions.retry(car.pos); missionOverlayShown = false; hideOverlay(); }],
                ['Keep driving', () => { missions.state = 'idle'; missions.group.visible = false; missionOverlayShown = false; hideOverlay(); }]
            ]);
        }
        if (missions.state !== 'failed') missionOverlayShown = false;
        persist();
        drawMap(mmCtx, false);
        if (mapOpen) {
            const c = root.querySelector('.sd-map canvas');
            if (c) drawMap(c.getContext('2d'), true);
        }
    }

    function frame() {
        if (!running) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        if (!paused) {
            acc += dt;
            let guard = 0;
            while (acc >= FIXED && guard < 8) { stepWorld(FIXED); acc -= FIXED; guard++; }
            traffic.update(dt, car.pos, car.speed);
        missions.update(dt, car, elapsed);
            const sig = traffic.signalState();
            city.setSignals(sig.main, sig.amber);
            const impact = traffic.resolvePlayer(car);
            if (impact > 2) {
                shake = Math.min(1.2, shake + impact * 0.06);
                audio.impact(impact);
            }
        }
        const prevRain = rainAmount;
        rainAmount = damp(rainAmount, rainTarget, 0.55, dt);
        if (Math.abs(rainAmount - prevRain) > 0.0005 || rainAmount > 0.001) applyWeather(dt);
        envTimer += dt;
        if (envTimer > envInterval) { envTimer = 0; refreshEnvProbe(); }
        sky.uniforms.uTime.value = elapsed;
        updateFx(dt);
        dust.update(dt);
        renderFrame(dt);
        updateHud();
        audio.update(dt, { rpm: car.rpm, throttle: car.throttle, speed: car.speed, gear: car.gear, slip: car.slipR + car.slipF * 0.5 });
        trackPerf(dt * 1000);
        fps = fps * 0.92 + (1 / Math.max(dt, 0.0001)) * 0.08;
        if (debug) {
            let d = root.querySelector('.sd-debug');
            if (!d) { d = document.createElement('div'); d.className = 'sd-debug'; hud.appendChild(d); }
            d.textContent = `${fps.toFixed(0)} fps  ${renderer.info.render.calls} calls  ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris\n` +
                `x ${car.pos.x.toFixed(1)} z ${car.pos.z.toFixed(1)}  scale ${renderScale.toFixed(2)}  ${quality.name}`;
        }
        requestAnimationFrame(frame);
    }

    const steps = [
        ['Laying the coast road', 22],
        ['Raising downtown', 55],
        ['Planting the boulevard', 72],
        ['Warming the engine', 90],
        ['Ready', 100]
    ];
    let stepIndex = 0;
    function nextStep() {
        if (stepIndex >= steps.length) {
            loading.style.transition = 'opacity 420ms ease';
            loading.style.opacity = '0';
            setTimeout(() => { if (loading.parentNode) loading.remove(); }, 460);
            setTimeout(() => { hintEl.style.opacity = '0'; }, 9000);
            started = true;
            const returning = savedGame.tutorial || (savedGame.money | 0) > 0 || (savedGame.best | 0) > 0;
            if (returning) missions.start(car.pos);
            else missions.startTutorial(car.pos);
            if (!canSave) { missions.toast = 'This preview cannot save progress'; missions.toastTime = 9; }
            else if (missions.money > 0) { missions.toast = `Welcome back · ${missions.money} cr`; missions.toastTime = 5; }
            return;
        }
        const [label, pct] = steps[stepIndex++];
        statusEl.textContent = label;
        barFill.style.width = `${pct}%`;
        requestAnimationFrame(() => requestAnimationFrame(nextStep));
    }

    applyTime(timeIndex);
    resize();
    car.syncMesh();
    updateCamera(0.016);
    renderFrame(0.016);
    nextStep();
    requestAnimationFrame(frame);

    const wake = () => { audio.init(); window.removeEventListener('pointerdown', wake); };
    window.addEventListener('pointerdown', wake, { once: true });

    const api = {
        get ready() { return started; },
        get car() { return car; }, city, renderer, scene, camera, input, audio, traffic, missions, skids, dust, rain, refreshEnvProbe, setRain, applyTime,
        previewCar(key, angleDeg = 0, dist = 7.5, height = 2.1) {
            spawnCar(key, car.pos.x, car.pos.z, car.yaw);
            const a = car.yaw + Math.PI + (angleDeg * Math.PI) / 180;
            camera.position.set(car.pos.x + Math.sin(a) * dist, height, car.pos.z + Math.cos(a) * dist);
            camera.lookAt(car.pos.x, 0.85, car.pos.z);
            frozenCam = true;
            renderFrame(0.016);
        },
        releaseCamera() { frozenCam = false; },
        get carKey() { return carKey; }, get owned() { return owned.slice(); }, ownsCar, openGarage, spawnCar,
        setRainInstant(v) { rainAmount = v; rainTarget = v; const chip = hud.querySelector('[data-weather]'); chip.textContent = v > 0.5 ? 'Rain' : 'Clear'; chip.classList.toggle('is-on', v > 0.5); applyWeather(1 / 60); },
        setTimeOfDay(i) { applyTime(i); },
        save: { canSave, key: SAVE_KEY, read: () => store(SAVE_KEY), write: (o) => store(SAVE_KEY, o), clear: () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} } },
        setQuality(k) { if (QUALITY[k]) { qualityKey = k; quality = QUALITY[k]; store('solmara.quality', k); resize(); } },
        cycleCamera,
        simulate(seconds, hold = {}) {
            const dt = 1 / 120;
            const n = Math.round(seconds / dt);
            for (let i = 0; i < n; i++) {
                Object.assign(input, hold);
                car.step(dt, input, city);
                traffic.update(dt, car.pos, car.speed);
        missions.update(dt, car, elapsed);
                const impact = traffic.resolvePlayer(car);
                if (impact > 2) { shake = Math.min(1.2, shake + impact * 0.06); }
                elapsed += dt;
            }
            const sig = traffic.signalState();
            city.setSignals(sig.main, sig.amber);
            car.syncMesh();
            for (let i = 0; i < 90; i++) updateCamera(1 / 60);
            renderFrame(0.016);
            updateHud();
        },
        state() {
            return {
                speedKmh: car.speedKmh, gear: car.gear, rpm: car.rpm, x: car.pos.x, z: car.pos.z, yaw: car.yaw,
                damage: car.damage, fps, scale: renderScale, quality: quality.name,
                calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
                traffic: traffic.cars.length, peds: traffic.peds.length, mainGreen: traffic.mainGreen,
                car: carKey, carName: preset.name,
                time: TIME_PRESETS[timeIndex].name, weather: rainTarget > 0.5 ? 'Rain' : 'Clear', rainAmount, mission: missions.hudText(), money: missions.money, missionState: missions.state
            };
        },
        dispose() {
            running = false;
            ro.disconnect();
            window.removeEventListener('keydown', keyDown);
            window.removeEventListener('keyup', keyUp);
            audio.dispose();
            renderer.dispose();
            root.innerHTML = '';
        }
    };
    if (typeof window !== 'undefined') window.__SOLMARA = api;
    return { api, dispose: api.dispose };
}
