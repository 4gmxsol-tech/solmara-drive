// SOLMARA DRIVE - procedural city slice: road network, blocks, buildings, street furniture.
import * as THREE from './three.module.js';
import { RNG, clamp, CELL_W, CELL_H, asphaltTextures, concreteTextures, facadeTexture, roofTexture, shopfrontTexture, glowSprite, makeCanvas } from './core.js';

export const ROADS = {
    avenueZ: 0, avenueHalf: 10, avenueX0: -420, avenueX1: 420,
    coastalZ: 320, coastalHalf: 9,
    northZ: -320, northHalf: 8,
    crossX: [-320, -160, 0, 160, 320], crossHalf: 8,
    crossZ0: -320, crossZ1: 320,
    walk: 4.5, curb: 0.15
};

function planeWithUV(w, l, uvW, uvL) {
    const g = new THREE.PlaneGeometry(w, l, 1, 1);
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvW, uv.getY(i) * uvL);
    uv.needsUpdate = true;
    return g;
}

export function buildCity(scene, quality) {
    const rng = new RNG(20260413);
    const group = new THREE.Group();
    group.name = 'city';
    scene.add(group);

    const colliders = [];
    const mapRoads = [];
    const blocks = [];
    const materials = { facades: [], lamps: [] };

    // ---------------------------------------------------------------- textures & materials
    const asphalt = asphaltTextures();
    const roadMat = new THREE.MeshStandardMaterial({
        map: asphalt.map, roughnessMap: asphalt.roughnessMap,
        color: 0xffffff, roughness: 0.62, metalness: 0.1, envMapIntensity: 1.0
    });
    const walkTex = concreteTextures();
    const walkMat = new THREE.MeshStandardMaterial({ map: walkTex.map, roughness: 0.92, metalness: 0.0, color: 0xf2efe8, envMapIntensity: 0.2 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.9 });

    const sandTex = (() => {
        const S = 256, r2 = new RNG(31);
        const c = makeCanvas(S, S), ctx = c.getContext('2d');
        ctx.fillStyle = '#d9c39a'; ctx.fillRect(0, 0, S, S);
        for (let i = 0; i < 7000; i++) {
            const v = r2.range(0.85, 1.15);
            ctx.fillStyle = `rgba(${Math.floor(216 * v)},${Math.floor(196 * v)},${Math.floor(156 * v)},0.6)`;
            ctx.beginPath(); ctx.arc(r2.range(0, S), r2.range(0, S), r2.range(0.5, 1.8), 0, Math.PI * 2); ctx.fill();
        }
        const t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.colorSpace = THREE.SRGBColorSpace;
        return t;
    })();
    const sandMat = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1.0, metalness: 0 });

    const groundTex = (() => {
        const S = 256, r2 = new RNG(77);
        const c = makeCanvas(S, S), ctx = c.getContext('2d');
        ctx.fillStyle = '#5d6350'; ctx.fillRect(0, 0, S, S);
        for (let i = 0; i < 6000; i++) {
            const v = r2.range(0.75, 1.2);
            ctx.fillStyle = `rgba(${Math.floor(96 * v)},${Math.floor(104 * v)},${Math.floor(80 * v)},0.55)`;
            ctx.beginPath(); ctx.arc(r2.range(0, S), r2.range(0, S), r2.range(1, 4), 0, Math.PI * 2); ctx.fill();
        }
        const t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); t.colorSpace = THREE.SRGBColorSpace;
        return t;
    })();
    const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0 });

    // ---------------------------------------------------------------- ground, beach, water
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    group.add(ground);

    const beach = new THREE.Mesh(planeWithUV(1400, 70, 60, 3), sandMat);
    beach.position.set(0, 0.0, 365);
    beach.receiveShadow = true;
    group.add(beach);

    // water
    const waterUniforms = {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color('#0b3a4a') },
        uShallow: { value: new THREE.Color('#1d6b7a') },
        uSky: { value: new THREE.Color('#bcd3e0') },
        uSun: { value: new THREE.Color('#ffd9a8') },
        uSunDir: { value: new THREE.Vector3(-0.4, 0.28, 0.85).normalize() }
    };
    const waterMat = new THREE.ShaderMaterial({
        uniforms: waterUniforms,
        vertexShader: /* glsl */`
            varying vec3 vWorld; varying vec2 vUv;
            void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz;
                gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: /* glsl */`
            varying vec3 vWorld; varying vec2 vUv;
            uniform float uTime; uniform vec3 uDeep, uShallow, uSky, uSun, uSunDir;
            float wave(vec2 p, float t){
                return sin(p.x*0.35 + t*0.9)*0.5 + sin(p.y*0.51 - t*0.7)*0.5 + sin((p.x+p.y)*0.17 + t*0.4)*0.5;
            }
            void main(){
                vec3 V = normalize(cameraPosition - vWorld);
                vec2 p = vWorld.xz;
                float w = wave(p*0.6, uTime);
                vec3 n = normalize(vec3(-0.06*w, 1.0, -0.06*w));
                float fres = pow(1.0 - max(dot(V, n), 0.0), 3.0);
                vec3 col = mix(uDeep, uShallow, clamp(w*0.25 + 0.5, 0.0, 1.0));
                col = mix(col, uSky, clamp(fres*0.85, 0.0, 1.0));
                float spec = pow(max(dot(reflect(-normalize(uSunDir), n), V), 0.0), 120.0);
                col += uSun * spec * 1.6;
                gl_FragColor = vec4(col, 1.0);
                #include <colorspace_fragment>
            }`
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 2400, 1, 1), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.35, 1520);
    group.add(water);

    // wet patches: dark mirrors laid just above the asphalt
    const puddleTex = (() => {
        const S = 512, r2 = new RNG(404);
        const c = makeCanvas(S, S), ctx = c.getContext('2d');
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
        for (let i = 0; i < 14; i++) {
            const x = r2.range(0, S), y = r2.range(0, S), rad = r2.range(10, 46);
            const g = ctx.createRadialGradient(x, y, rad * 0.2, x, y, rad);
            g.addColorStop(0, 'rgba(255,255,255,0.95)');
            g.addColorStop(0.65, 'rgba(255,255,255,0.55)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(x, y, rad, rad * r2.range(0.45, 0.9), r2.range(0, Math.PI), 0, Math.PI * 2);
            ctx.fill();
        }
        const t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(11, 11);
        return t;
    })();
    const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x1b2429, roughness: 0.03, metalness: 1.0, envMapIntensity: 2.4,
        transparent: true, opacity: 0.22, alphaMap: puddleTex, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
    });
    const puddles = new THREE.Mesh(planeWithUV(1500, 1500, 1, 1), puddleMat);
    puddles.position.set(0, 0.045, 20);
    group.add(puddles);

    // ---------------------------------------------------------------- roads
    const roadY = 0.02;
    function addRoad(x, z, w, l, y) {
        const m = new THREE.Mesh(planeWithUV(w, l, w / 9, l / 9), roadMat);
        m.position.set(x, y, z);
        m.receiveShadow = true;
        group.add(m);
        mapRoads.push({ x, z, w, l });
        return m;
    }
    const avW = ROADS.avenueX1 - ROADS.avenueX0;
    addRoad((ROADS.avenueX0 + ROADS.avenueX1) / 2, ROADS.avenueZ, avW, ROADS.avenueHalf * 2, roadY);
    addRoad(0, ROADS.coastalZ, avW, ROADS.coastalHalf * 2, roadY + 0.004);
    addRoad(0, ROADS.northZ, avW, ROADS.northHalf * 2, roadY + 0.008);
    for (const cx of ROADS.crossX) {
        addRoad(cx, 0, ROADS.crossHalf * 2, ROADS.crossZ1 - ROADS.crossZ0, roadY + 0.012);
    }

    // the avenue keeps going past the last intersection, out to the haze
    for (const dirSign of [-1, 1]) {
        const far = new THREE.Mesh(planeWithUV(1000, ROADS.avenueHalf * 2, 110, 2.2), roadMat);
        far.position.set(dirSign * 920, roadY - 0.002, 0);
        group.add(far);
        const farCoast = new THREE.Mesh(planeWithUV(1000, ROADS.coastalHalf * 2, 110, 2), roadMat);
        farCoast.position.set(dirSign * 920, roadY - 0.002, ROADS.coastalZ);
        group.add(farCoast);
    }

    // ---------------------------------------------------------------- lane markings
    const markMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd9b64a, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

    function solidLine(x0, z0, x1, z1, width, mat, y) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const g = new THREE.PlaneGeometry(width, len);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, mat);
        m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
        m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
        group.add(m);
        return m;
    }

    // avenue: centre double yellow, dashed lane lines, edge lines
    const avY = roadY + 0.006;
    solidLine(ROADS.avenueX0, -0.22, ROADS.avenueX1, -0.22, 0.14, yellowMat, avY);
    solidLine(ROADS.avenueX0, 0.22, ROADS.avenueX1, 0.22, 0.14, yellowMat, avY);
    solidLine(ROADS.avenueX0, -7.4, ROADS.avenueX1, -7.4, 0.12, markMat, avY);
    solidLine(ROADS.avenueX0, 7.4, ROADS.avenueX1, 7.4, 0.12, markMat, avY);

    const dashGeo = new THREE.PlaneGeometry(0.14, 3.0); dashGeo.rotateX(-Math.PI / 2);
    const dashes = [];
    for (let x = ROADS.avenueX0 + 4; x < ROADS.avenueX1; x += 9) {
        const nearCross = ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 6);
        if (nearCross) continue;
        dashes.push([x, -3.7, 0], [x, 3.7, 0]);
    }
    for (let x = ROADS.avenueX0 + 4; x < ROADS.avenueX1; x += 9) {
        const nearCross = ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 6);
        if (nearCross) continue;
        dashes.push([x, ROADS.coastalZ - 4.5, Math.PI / 2], [x, ROADS.coastalZ + 4.5, Math.PI / 2]);
    }
    const dashMesh = new THREE.InstancedMesh(dashGeo, markMat, dashes.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), p1 = new THREE.Vector3();
    dashes.forEach(([x, z, rot], i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        p1.set(x, avY + 0.001, z);
        m4.compose(p1, q, s1);
        dashMesh.setMatrixAt(i, m4);
    });
    dashMesh.instanceMatrix.needsUpdate = true;
    group.add(dashMesh);

    // crosswalks at every intersection on the avenue
    const barGeo = new THREE.PlaneGeometry(0.55, 4.4); barGeo.rotateX(-Math.PI / 2);
    const bars = [];
    for (const cx of ROADS.crossX) {
        for (const side of [-1, 1]) {
            for (let i = 0; i < 7; i++) {
                bars.push([cx + side * (ROADS.crossHalf + 2.6), -6 + i * 2.0, 0]);
                bars.push([cx + side * (ROADS.crossHalf + 2.6), 6 - i * 2.0, 0]);
            }
        }
    }
    const barMesh = new THREE.InstancedMesh(barGeo, markMat, bars.length);
    bars.forEach(([x, z, rot], i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        p1.set(x, avY + 0.001, z);
        m4.compose(p1, q, s1);
        barMesh.setMatrixAt(i, m4);
    });
    barMesh.instanceMatrix.needsUpdate = true;
    group.add(barMesh);

    // ---------------------------------------------------------------- blocks: sidewalks + buildings
    const xEdges = [ROADS.avenueX0, ...ROADS.crossX, ROADS.avenueX1];
    const zEdges = [ROADS.northZ, ROADS.avenueZ, ROADS.coastalZ];

    const facadeFamilies = [
        { style: 'glass', wall: '#7f8f99', frame: '#43515a', glass: '#3f5a68', seed: 21, cols: 2, rows: 2, metal: 0.55, rough: 0.28 },
        { style: 'stone', wall: '#b9a98f', frame: '#7d7060', glass: '#3c4a52', seed: 22, cols: 2, rows: 2, metal: 0.05, rough: 0.85 },
        { style: 'plaster', wall: '#d8bda2', frame: '#8d6f57', glass: '#42525a', seed: 23, cols: 2, rows: 2, metal: 0.02, rough: 0.9 },
        { style: 'modern', wall: '#8e8f8c', frame: '#4d4f4d', glass: '#33424c', seed: 24, cols: 3, rows: 2, metal: 0.25, rough: 0.55 },
        { style: 'brick', wall: '#9a5f4a', frame: '#6d4436', glass: '#3a464d', seed: 25, cols: 2, rows: 2, metal: 0.03, rough: 0.92 }
    ];
    const roofT = roofTexture();
    const roofMat = new THREE.MeshStandardMaterial({ map: roofT.map, roughness: 0.95, metalness: 0.05 });
    const shopT = shopfrontTexture();
    const shopMat = new THREE.MeshStandardMaterial({ map: shopT.map, roughness: 0.55, metalness: 0.2 });

    for (const fam of facadeFamilies) {
        const ft = facadeTexture({ seed: fam.seed, wall: fam.wall, frame: fam.frame, glass: fam.glass, litChance: 0.22, cols: fam.cols, rows: fam.rows, style: fam.style });
        const mat = new THREE.MeshStandardMaterial({
            map: ft.map, emissiveMap: ft.emissiveMap, emissive: new THREE.Color('#ffcf8f'),
            emissiveIntensity: 0.0, roughness: fam.rough, metalness: fam.metal, envMapIntensity: 1.15, vertexColors: false
        });
        fam.material = mat;
        materials.facades.push(mat);
    }

    function boxWithFacade(w, h, d, mat) {
        const g = new THREE.BoxGeometry(w, h, d);
        // scale UVs so one texture cell is CELL_W x CELL_H metres on every face
        const uv = g.attributes.uv;
        const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let f = 0; f < 6; f++) {
            const [fw, fh] = faces[f];
            for (let i = 0; i < 4; i++) {
                const idx = f * 4 + i;
                uv.setXY(idx, uv.getX(idx) * (fw / (CELL_W * 2)), uv.getY(idx) * (fh / (CELL_H * 2)));
            }
        }
        uv.needsUpdate = true;
        return new THREE.Mesh(g, mat);
    }

    function addBuilding(x, z, w, d, h, fam) {
        const mesh = boxWithFacade(w, h, d, fam.material);
        mesh.position.set(x, h / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);

        // roof slab + parapet
        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), roofMat);
        roof.position.set(x, h + 0.15, z);
        roof.castShadow = true;
        group.add(roof);
        // roof clutter
        const clutter = rng.int(0, 3);
        for (let i = 0; i < clutter; i++) {
            const cw = rng.range(1.4, 3.6), cd = rng.range(1.4, 3.6), chh = rng.range(0.7, 2.0);
            const box = new THREE.Mesh(new THREE.BoxGeometry(cw, chh, cd), roofMat);
            box.position.set(x + rng.range(-w / 2 + 2, w / 2 - 2), h + 0.4 + chh / 2, z + rng.range(-d / 2 + 2, d / 2 - 2));
            box.castShadow = true;
            group.add(box);
        }
        // ground-floor shopfront band on the street-facing side
        const shop = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, 3.6), shopMat);
        const facing = rng.int(0, 3);
        if (facing === 0) { shop.position.set(x, 1.85, z + d / 2 + 0.02); }
        else if (facing === 1) { shop.position.set(x, 1.85, z - d / 2 - 0.02); shop.rotation.y = Math.PI; }
        else if (facing === 2) { shop.position.set(x + w / 2 + 0.02, 1.85, z); shop.rotation.y = Math.PI / 2; }
        else { shop.position.set(x - w / 2 - 0.02, 1.85, z); shop.rotation.y = -Math.PI / 2; }
        group.add(shop);

        colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });
    }

    for (let xi = 0; xi < xEdges.length - 1; xi++) {
        for (let zi = 0; zi < zEdges.length - 1; zi++) {
            const bx0 = xEdges[xi] + (xi === 0 ? 0 : ROADS.crossHalf);
            const bx1 = xEdges[xi + 1] - (xi + 1 === xEdges.length - 1 ? 0 : ROADS.crossHalf);
            const bz0 = zEdges[zi] + (zi === 0 ? ROADS.northHalf : ROADS.avenueHalf);
            const bz1 = zEdges[zi + 1] - (zi + 1 === zEdges.length - 1 ? 0 : (zi + 1 === 1 ? ROADS.avenueHalf : ROADS.coastalHalf));
            if (bx1 - bx0 < 20 || bz1 - bz0 < 20) continue;
            blocks.push({ x0: bx0, x1: bx1, z0: bz0, z1: bz1 });

            // sidewalk ring
            const W = ROADS.walk;
            const ringY = ROADS.curb;
            const addWalk = (x, z, w, d) => {
                const m = new THREE.Mesh(new THREE.BoxGeometry(w, ringY, d), walkMat);
                m.position.set(x, ringY / 2, z);
                m.receiveShadow = true;
                group.add(m);
            };
            addWalk((bx0 + bx1) / 2, bz0 + W / 2, bx1 - bx0, W);
            addWalk((bx0 + bx1) / 2, bz1 - W / 2, bx1 - bx0, W);
            addWalk(bx0 + W / 2, (bz0 + bz1) / 2, W, bz1 - bz0 - W * 2);
            addWalk(bx1 - W / 2, (bz0 + bz1) / 2, W, bz1 - bz0 - W * 2);

            // the block floor: paved lots, not bare ground
            const lotW = (bx1 - bx0) - W * 2, lotD = (bz1 - bz0) - W * 2;
            if (lotW > 4 && lotD > 4) {
                const lot = new THREE.Mesh(planeWithUV(lotW, lotD, lotW / 12, lotD / 12), walkMat);
                lot.position.set((bx0 + bx1) / 2, 0.012, (bz0 + bz1) / 2);
                lot.receiveShadow = true;
                group.add(lot);
            }

            // building parcels
            const ix0 = bx0 + W + 1.5, ix1 = bx1 - W - 1.5;
            const iz0 = bz0 + W + 1.5, iz1 = bz1 - W - 1.5;
            const iw = ix1 - ix0, id = iz1 - iz0;
            if (iw < 12 || id < 12) continue;
            const nx = iw > 95 ? 3 : iw > 55 ? 2 : 1;
            const nz = id > 95 ? 3 : id > 55 ? 2 : 1;
            const central = Math.abs((bx0 + bx1) / 2) < 220 && Math.abs((bz0 + bz1) / 2) < 200;
            for (let a = 0; a < nx; a++) {
                for (let b = 0; b < nz; b++) {
                    const px0 = ix0 + (a * iw) / nx, px1 = ix0 + ((a + 1) * iw) / nx;
                    const pz0 = iz0 + (b * id) / nz, pz1 = iz0 + ((b + 1) * id) / nz;
                    const margin = rng.range(1.2, 3.4);
                    const w = Math.max(8, (px1 - px0) - margin * 2);
                    const d = Math.max(8, (pz1 - pz0) - margin * 2);
                    const cx = (px0 + px1) / 2, cz = (pz0 + pz1) / 2;
                    let h;
                    if (central) h = rng.range(34, 108);
                    else if (bz1 <= ROADS.coastalZ - 20) h = rng.range(10, 26);
                    else h = rng.range(18, 58);
                    const fam = central ? rng.pick([facadeFamilies[0], facadeFamilies[3], facadeFamilies[1]])
                        : rng.pick(facadeFamilies);
                    addBuilding(cx, cz, w, d, h, fam);
                }
            }
        }
    }

    // ---------------------------------------------------------------- street trees
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 2.6, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6a4c33, roughness: 0.95 });
    const leafGeo = new THREE.IcosahedronGeometry(1.9, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, roughness: 0.85, flatShading: true });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x5f8f45, roughness: 0.85, flatShading: true });

    const treeSpots = [];
    for (let x = ROADS.avenueX0 + 10; x < ROADS.avenueX1 - 6; x += 15) {
        if (ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 7)) continue;
        treeSpots.push([x, -(ROADS.avenueHalf + 2.2)]);
        treeSpots.push([x, ROADS.avenueHalf + 2.2]);
    }
    for (let x = ROADS.avenueX0 + 14; x < ROADS.avenueX1 - 6; x += 18) {
        if (ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 7)) continue;
        treeSpots.push([x, ROADS.coastalZ - ROADS.coastalHalf - 2.4]);
    }
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
    const leafMeshA = new THREE.InstancedMesh(leafGeo, leafMat, treeSpots.length);
    const leafMeshB = new THREE.InstancedMesh(leafGeo, leafMat2, treeSpots.length);
    trunkMesh.castShadow = leafMeshA.castShadow = leafMeshB.castShadow = true;
    treeSpots.forEach(([x, z], i) => {
        const sc = rng.range(0.85, 1.25);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, Math.PI * 2));
        p1.set(x, 1.3 * sc, z);
        m4.compose(p1, q, new THREE.Vector3(sc, sc, sc));
        trunkMesh.setMatrixAt(i, m4);
        p1.set(x, (2.6 + 1.4) * sc, z);
        m4.compose(p1, q, new THREE.Vector3(sc * 1.05, sc * 0.95, sc * 1.05));
        leafMeshA.setMatrixAt(i, m4);
        p1.set(x + rng.range(-0.6, 0.6), (2.6 + 2.1) * sc, z + rng.range(-0.6, 0.6));
        m4.compose(p1, q, new THREE.Vector3(sc * 0.75, sc * 0.7, sc * 0.75));
        leafMeshB.setMatrixAt(i, m4);
    });
    [trunkMesh, leafMeshA, leafMeshB].forEach(m => { m.instanceMatrix.needsUpdate = true; group.add(m); });
    for (const [x, z] of treeSpots) colliders.push({ x0: x - 0.42, x1: x + 0.42, z0: z - 0.42, z1: z + 0.42, h: 3 });

    // ---------------------------------------------------------------- street lamps
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 7.2, 6);
    const armGeo = new THREE.BoxGeometry(1.7, 0.12, 0.12);
    const headGeo = new THREE.BoxGeometry(0.7, 0.16, 0.34);
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.55, metalness: 0.75 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0cf, emissive: new THREE.Color('#ffd08a'), emissiveIntensity: 0.0, roughness: 0.4 });

    const lampSpots = [];
    for (let x = ROADS.avenueX0 + 16; x < ROADS.avenueX1 - 8; x += 26) {
        if (ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 5)) continue;
        lampSpots.push([x, -(ROADS.avenueHalf + 1.0), 1]);
        lampSpots.push([x + 13, ROADS.avenueHalf + 1.0, -1]);
    }
    for (let x = ROADS.avenueX0 + 20; x < ROADS.avenueX1 - 8; x += 24) {
        if (ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 5)) continue;
        lampSpots.push([x, ROADS.coastalZ - ROADS.coastalHalf - 1.0, 1]);
    }
    const poleMesh = new THREE.InstancedMesh(poleGeo, metalMat, lampSpots.length);
    const armMesh = new THREE.InstancedMesh(armGeo, metalMat, lampSpots.length);
    const headMesh = new THREE.InstancedMesh(headGeo, lampMat, lampSpots.length);
    poleMesh.castShadow = true;
    const glowTex = glowSprite();
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    lampSpots.forEach(([x, z, dir], i) => {
        q.identity();
        p1.set(x, 3.6, z); m4.compose(p1, q, s1); poleMesh.setMatrixAt(i, m4);
        p1.set(x, 7.1, z + dir * 0.8); m4.compose(p1, q, s1); armMesh.setMatrixAt(i, m4);
        p1.set(x, 7.02, z + dir * 1.6); m4.compose(p1, q, s1); headMesh.setMatrixAt(i, m4);
        const spr = new THREE.Sprite(glowMat);
        spr.position.set(x, 6.9, z + dir * 1.6);
        spr.scale.setScalar(7);
        group.add(spr);
    });
    [poleMesh, armMesh, headMesh].forEach(m => { m.instanceMatrix.needsUpdate = true; group.add(m); });
    for (const [x, z] of lampSpots) colliders.push({ x0: x - 0.28, x1: x + 0.28, z0: z - 0.28, z1: z + 0.28, h: 7 });
    materials.lamps.push(lampMat, glowMat);

    // ---------------------------------------------------------------- traffic lights (static, avenue green)
    const tlGroup = new THREE.Group();
    const tlPole = new THREE.CylinderGeometry(0.1, 0.12, 5.4, 6);
    const tlHead = new THREE.BoxGeometry(0.34, 1.0, 0.34);
    const bulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const redMat = new THREE.MeshStandardMaterial({ color: 0x3a0f10, emissive: new THREE.Color('#ff2a1c'), emissiveIntensity: 0.0 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0x3a2a0c, emissive: new THREE.Color('#ffb020'), emissiveIntensity: 0.0 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x0d2a16, emissive: new THREE.Color('#35ff7a'), emissiveIntensity: 1.4 });
    for (const cx of ROADS.crossX) {
        for (const sx of [-1, 1]) {
            const px = cx + sx * (ROADS.crossHalf + 1.6);
            const pz = ROADS.avenueHalf + 1.6;
            const pole = new THREE.Mesh(tlPole, metalMat);
            pole.position.set(px, 2.7, pz); pole.castShadow = true; tlGroup.add(pole);
            const head = new THREE.Mesh(tlHead, metalMat);
            head.position.set(px, 5.1, pz); tlGroup.add(head);
            [[redMat, 0.32], [amberMat, 0.0], [greenMat, -0.32]].forEach(([mat, dy]) => {
                const b = new THREE.Mesh(bulbGeo, mat);
                b.position.set(px, 5.1 + dy, pz + 0.19);
                tlGroup.add(b);
            });
        }
    }
    group.add(tlGroup);

    // ---------------------------------------------------------------- parked cars (simple, instanced by colour)
    const carBodyGeo = new THREE.BoxGeometry(1.85, 0.72, 4.35);
    const carCabinGeo = new THREE.BoxGeometry(1.62, 0.6, 2.1);
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.9 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x223037, roughness: 0.15, metalness: 0.6 });
    const paintColours = ['#c8ccd0', '#2b3b52', '#8c2f2a', '#25503f', '#d8cfb8', '#3a3a3d', '#6f8fa8'];
    const parkedSpots = [];
    for (let x = ROADS.avenueX0 + 24; x < ROADS.avenueX1 - 20; x += 33) {
        if (ROADS.crossX.some(cx => Math.abs(x - cx) < ROADS.crossHalf + 10)) continue;
        if (rng.chance(0.55)) parkedSpots.push([x, -(ROADS.avenueHalf - 1.9), 0]);
        if (rng.chance(0.55)) parkedSpots.push([x + 8, ROADS.avenueHalf - 1.9, Math.PI]);
    }
    // parked cars: three instanced meshes (body, cabin, wheels) instead of one mesh per part
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.35 });
    const bodyInst = new THREE.InstancedMesh(carBodyGeo, bodyMat, parkedSpots.length);
    const cabinInst = new THREE.InstancedMesh(carCabinGeo, glassMat, parkedSpots.length);
    const wheelInst = new THREE.InstancedMesh(wheelGeo, wheelMat, parkedSpots.length * 4);
    bodyInst.castShadow = cabinInst.castShadow = wheelInst.castShadow = true;
    const tmpCol = new THREE.Color();
    let wi = 0;
    parkedSpots.forEach(([px, pz, rot], idx) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        p1.set(px, 0.62, pz); m4.compose(p1, q, s1); bodyInst.setMatrixAt(idx, m4);
        tmpCol.set(rng.pick(paintColours)); bodyInst.setColorAt(idx, tmpCol);
        p1.set(px - Math.sin(rot) * 0.15, 1.2, pz - Math.cos(rot) * 0.15); m4.compose(p1, q, s1); cabinInst.setMatrixAt(idx, m4);
        for (const [dx, dz] of [[-0.92, 1.42], [0.92, 1.42], [-0.92, -1.42], [0.92, -1.42]]) {
            const rx = dx * Math.cos(rot) + dz * Math.sin(rot);
            const rz = -dx * Math.sin(rot) + dz * Math.cos(rot);
            p1.set(px + rx, 0.34, pz + rz); m4.compose(p1, q, s1); wheelInst.setMatrixAt(wi++, m4);
        }
        colliders.push({ x0: px - 1.2, x1: px + 1.2, z0: pz - 2.4, z1: pz + 2.4, h: 1.4 });
    });
    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    cabinInst.instanceMatrix.needsUpdate = true;
    wheelInst.instanceMatrix.needsUpdate = true;
    group.add(bodyInst, cabinInst, wheelInst);

    // ---------------------------------------------------------------- bollards + planters near spawn
    const bollGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.85, 8);
    const bollMat = new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 0.6, metalness: 0.5 });
    const bollards = [];
    for (let x = -30; x <= 30; x += 6) { bollards.push([x, ROADS.avenueHalf + 3.2]); }
    const bollMesh = new THREE.InstancedMesh(bollGeo, bollMat, bollards.length);
    bollards.forEach(([x, z], i) => { p1.set(x, 0.58, z); q.identity(); m4.compose(p1, q, s1); bollMesh.setMatrixAt(i, m4); });
    bollMesh.instanceMatrix.needsUpdate = true;
    bollMesh.castShadow = true;
    group.add(bollMesh);

    // ---------------------------------------------------------------- distant skyline
    const farMat = new THREE.MeshStandardMaterial({ color: 0x8b9aa3, roughness: 0.95, metalness: 0.05 });
    const farGeo = new THREE.BoxGeometry(1, 1, 1);
    const farCount = 140;
    const farMesh = new THREE.InstancedMesh(farGeo, farMat, farCount);
    for (let i = 0; i < farCount; i++) {
        const ang = rng.range(0, Math.PI * 2);
        const dist = rng.range(520, 1500);
        const x = Math.cos(ang) * dist;
        const z = Math.sin(ang) * dist * 0.8 - 200;
        const h = rng.range(30, 210);
        p1.set(x, h / 2, z);
        q.identity();
        m4.compose(p1, q, new THREE.Vector3(rng.range(20, 60), h, rng.range(20, 60)));
        farMesh.setMatrixAt(i, m4);
    }
    farMesh.instanceMatrix.needsUpdate = true;
    group.add(farMesh);

    // ---------------------------------------------------------------- helpers exposed to the game
    function heightAt(x, z) {
        // beach ramp toward water, sidewalks raised
        if (z > 336) return -0.05;
        for (const b of blocks) {
            if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) {
                const W = ROADS.walk;
                const inner = x > b.x0 + W && x < b.x1 - W && z > b.z0 + W && z < b.z1 - W;
                return inner ? ROADS.curb : ROADS.curb;
            }
        }
        return 0;
    }

    function isBlocked(x, z) {
        for (const c of colliders) {
            if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return c;
        }
        return null;
    }

    const bounds = { x0: -440, x1: 440, z0: -345, z1: 396 };

    function setWet(amount) {
        const w = clamp(amount, 0, 1);
        roadMat.roughness = 0.7 - w * 0.42;
        roadMat.envMapIntensity = 0.85 + w * 1.9;
        roadMat.metalness = 0.06 + w * 0.5;
        puddleMat.opacity = 0.22 + w * 0.55;
        puddleMat.envMapIntensity = 2.4 + w * 2.2;
        walkMat.roughness = 0.92 - w * 0.5;
        walkMat.envMapIntensity = 0.2 + w * 0.9;
    }

    function setSignals(mainGreen, amber) {
        redMat.emissiveIntensity = (mainGreen || amber) ? 0.0 : 2.0;
        amberMat.emissiveIntensity = amber ? 2.0 : 0.0;
        greenMat.emissiveIntensity = (mainGreen && !amber) ? 1.8 : 0.0;
    }
    setSignals(true, false);

    return {
        group, colliders, mapRoads, blocks, materials, heightAt, isBlocked, bounds, setSignals, setWet,
        update(dt, t) { waterUniforms.uTime.value = t; }
    };
}
