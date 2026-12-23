// SOLMARA DRIVE - procedural WebAudio: engine, tyres, wind, horn, city air.
import { clamp, damp } from './core.js';

export class AudioEngine {
    constructor() {
        this.ctx = null;
        this.ready = false;
        this.muted = false;
        this.volumes = { master: 0.8, engine: 0.9, tyres: 0.7, ambience: 0.5 };
        this.engineFreq = 0;
    }

    init() {
        if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
            const ctx = new AC();
            this.ctx = ctx;
            const master = ctx.createGain();
            master.gain.value = this.muted ? 0 : this.volumes.master;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 5;
            master.connect(comp).connect(ctx.destination);
            this.master = master;

            // ---- noise source shared by tyres, wind, air
            const len = 2 * ctx.sampleRate;
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = buf.getChannelData(0);
            let last = 0;
            for (let i = 0; i < len; i++) {
                const white = Math.random() * 2 - 1;
                last = 0.96 * last + 0.04 * white;
                d[i] = last * 3.2 + white * 0.35;
            }
            this.noiseBuffer = buf;

            // ---- engine: two detuned saws + sub sine through a lowpass
            const engineGain = ctx.createGain(); engineGain.gain.value = 0;
            const engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 900; engineFilter.Q.value = 1.4;
            engineGain.connect(engineFilter).connect(master);
            this.engineGain = engineGain; this.engineFilter = engineFilter;
            this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
            this.oscB = ctx.createOscillator(); this.oscB.type = 'sawtooth';
            this.oscSub = ctx.createOscillator(); this.oscSub.type = 'sine';
            const gA = ctx.createGain(); gA.gain.value = 0.42;
            const gB = ctx.createGain(); gB.gain.value = 0.3;
            const gS = ctx.createGain(); gS.gain.value = 0.55;
            this.oscA.connect(gA).connect(engineGain);
            this.oscB.connect(gB).connect(engineGain);
            this.oscSub.connect(gS).connect(engineGain);
            this.oscA.frequency.value = 40; this.oscB.frequency.value = 40.6; this.oscSub.frequency.value = 20;
            this.oscA.start(); this.oscB.start(); this.oscSub.start();

            // intake hiss
            const intake = ctx.createBufferSource(); intake.buffer = buf; intake.loop = true;
            const intakeFilter = ctx.createBiquadFilter(); intakeFilter.type = 'bandpass'; intakeFilter.frequency.value = 1100; intakeFilter.Q.value = 0.9;
            const intakeGain = ctx.createGain(); intakeGain.gain.value = 0;
            intake.connect(intakeFilter).connect(intakeGain).connect(master);
            intake.start();
            this.intakeGain = intakeGain; this.intakeFilter = intakeFilter;

            // ---- tyres
            const tyre = ctx.createBufferSource(); tyre.buffer = buf; tyre.loop = true;
            const tyreFilter = ctx.createBiquadFilter(); tyreFilter.type = 'bandpass'; tyreFilter.frequency.value = 1400; tyreFilter.Q.value = 5;
            const tyreGain = ctx.createGain(); tyreGain.gain.value = 0;
            tyre.connect(tyreFilter).connect(tyreGain).connect(master);
            tyre.start();
            this.tyreGain = tyreGain; this.tyreFilter = tyreFilter;

            // ---- wind
            const wind = ctx.createBufferSource(); wind.buffer = buf; wind.loop = true;
            const windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 700;
            const windGain = ctx.createGain(); windGain.gain.value = 0;
            wind.connect(windFilter).connect(windGain).connect(master);
            wind.start();
            this.windGain = windGain; this.windFilter = windFilter;

            // ---- rain bed: filtered noise that fades in with the weather
            const rain = ctx.createBufferSource(); rain.buffer = buf; rain.loop = true;
            const rainFilter = ctx.createBiquadFilter(); rainFilter.type = 'bandpass'; rainFilter.frequency.value = 2400; rainFilter.Q.value = 0.4;
            const rainGain = ctx.createGain(); rainGain.gain.value = 0;
            rain.connect(rainFilter).connect(rainGain).connect(master);
            rain.start();
            this.rainGain = rainGain;

            this.ready = true;
        } catch (e) {
            this.ready = false;
        }
    }

    setRain(amount) {
        if (!this.ready || !this.rainGain) return;
        this.rainGain.gain.setTargetAtTime(clamp(amount, 0, 1) * 0.15, this.ctx.currentTime, 0.5);
    }

    thunder() {
        if (!this.ready) return;
        const ctx = this.ctx;
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
        src.playbackRate.value = 0.5;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + 0.09);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.8);
        src.connect(f).connect(g).connect(this.master);
        src.start(); src.stop(ctx.currentTime + 1.9);
    }

    setMuted(m) {
        this.muted = m;
        if (this.master) this.master.gain.value = m ? 0 : this.volumes.master;
    }

    horn(on) {
        if (!this.ready) return;
        const ctx = this.ctx;
        if (on) {
            if (this.hornNodes) return;
            const g = ctx.createGain(); g.gain.value = 0.0001;
            g.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.02);
            const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
            const o1 = ctx.createOscillator(); o1.type = 'square'; o1.frequency.value = 392;
            const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 494;
            o1.connect(f); o2.connect(f); f.connect(g).connect(this.master);
            o1.start(); o2.start();
            this.hornNodes = { g, o1, o2 };
        } else if (this.hornNodes) {
            const { g, o1, o2 } = this.hornNodes;
            g.gain.cancelScheduledValues(ctx.currentTime);
            g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
            g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
            o1.stop(ctx.currentTime + 0.1); o2.stop(ctx.currentTime + 0.1);
            this.hornNodes = null;
        }
    }

    shiftBlip() {
        if (!this.ready) return;
        const ctx = this.ctx;
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
        src.playbackRate.value = 1.6;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
        src.connect(f).connect(g).connect(this.master);
        src.start(); src.stop(ctx.currentTime + 0.14);
    }

    impact(strength) {
        if (!this.ready) return;
        const ctx = this.ctx;
        const s = clamp(strength / 18, 0.05, 1);
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420 + 900 * s;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.5 * s, ctx.currentTime + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
        src.connect(f).connect(g).connect(this.master);
        src.start(); src.stop(ctx.currentTime + 0.3);
    }

    update(dt, s) {
        if (!this.ready) return;
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const rpm = s.rpm || 800;
        const load = s.throttle || 0;
        const speed = s.speed || 0;
        const targetFreq = (rpm / 60) * 2.1;
        this.engineFreq = damp(this.engineFreq || targetFreq, targetFreq, 14, dt);
        const f = clamp(this.engineFreq, 22, 320);
        this.oscA.frequency.setTargetAtTime(f, t, 0.02);
        this.oscB.frequency.setTargetAtTime(f * 1.005 + 0.7, t, 0.02);
        this.oscSub.frequency.setTargetAtTime(f * 0.5, t, 0.02);
        this.engineFilter.frequency.setTargetAtTime(420 + load * 2400 + rpm * 0.16, t, 0.05);
        const gearPull = s.gear >= 4 ? 0.85 : 1.0;
        this.engineGain.gain.setTargetAtTime(clamp((0.05 + load * 0.16 + speed * 0.0009) * gearPull, 0, 0.3), t, 0.06);
        this.intakeGain.gain.setTargetAtTime(clamp(load * 0.035 + speed * 0.0004, 0, 0.09), t, 0.08);
        this.intakeFilter.frequency.setTargetAtTime(900 + rpm * 0.35, t, 0.08);

        const slip = clamp(Math.abs(s.slip || 0), 0, 1.4);
        const squeal = clamp((slip - 0.12) * 2.4, 0, 1) * clamp(speed / 8, 0, 1);
        this.tyreGain.gain.setTargetAtTime(clamp(squeal * 0.16 + speed * 0.00025, 0, 0.2), t, 0.05);
        this.tyreFilter.frequency.setTargetAtTime(900 + squeal * 1800, t, 0.05);

        const windAmt = clamp(speed / 70, 0, 1);
        this.windGain.gain.setTargetAtTime(windAmt * windAmt * 0.13, t, 0.1);
        this.windFilter.frequency.setTargetAtTime(400 + windAmt * 1400, t, 0.1);
    }

    dispose() {
        try {
            if (this.ctx) this.ctx.close();
        } catch (e) { /* ignore */ }
        this.ctx = null; this.ready = false;
    }
}
