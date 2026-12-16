/* ==========================================================================
   REJAUL PRO — Procedural Web Audio Sound Synthesizer
   Ports all 17 SoundCue cues at 44100 Hz with cooldowns & iOS Safari unlock
   ========================================================================== */
(function (global) {
  'use strict';

  const SAMPLE_RATE = 44100;
  const STORAGE_KEY = 'rejaul_sound_enabled';

  const CUES = {
    UI_TAP:           { gap: 55,  dur: 0.055 },
    HOLO_SELECT:      { gap: 80,  dur: 0.11  },
    SCREEN_WHOOSH:    { gap: 160, dur: 0.22  },
    SPLASH_CHORD:     { gap: 600, dur: 0.72  },
    KAMEHAMEHA_BLAST: { gap: 450, dur: 0.52  },
    GLASS_SHATTER:    { gap: 450, dur: 0.44  },
    UPLOAD_LAUNCH:    { gap: 250, dur: 0.26  },
    SCAN_NODE_PING:   { gap: 180, dur: 0.14  },
    SCAN_NODE_COMPLETE:{ gap: 200, dur: 0.20 },
    LIVE_HEARTBEAT:   { gap: 700, dur: 0.09  },
    SIGNAL_LOCK_BUY:  { gap: 350, dur: 0.48  },
    SIGNAL_LOCK_SELL: { gap: 350, dur: 0.48  },
    SIGNAL_LOCK_WAIT: { gap: 350, dur: 0.36  },
    PROFIT_CHIME:     { gap: 600, dur: 0.78  },
    LOSS_THUD:        { gap: 600, dur: 0.46  },
    ERROR_BUZZ:       { gap: 300, dur: 0.30  },
    PAYMENT_SUCCESS:  { gap: 500, dur: 0.65  }
  };

  class CyberSoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = this._loadEnabled();
      this.lastPlayed = {};
      this.cache = new Map();
      this._bindUnlock();
    }

    _loadEnabled() {
      try {
        const val = global.localStorage.getItem(STORAGE_KEY);
        return val === null ? true : val === 'true';
      } catch (_) {
        return true;
      }
    }

    setEnabled(next) {
      this.enabled = Boolean(next);
      try {
        global.localStorage.setItem(STORAGE_KEY, String(this.enabled));
      } catch (_) {}
    }

    isEnabled() {
      return this.enabled;
    }

    _ensureContext() {
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _bindUnlock() {
      const unlock = () => {
        const ctx = this._ensureContext();
        if (ctx && ctx.state === 'running') {
          global.removeEventListener('pointerdown', unlock);
          global.removeEventListener('touchstart', unlock);
          global.removeEventListener('keydown', unlock);
        }
      };
      global.addEventListener('pointerdown', unlock, { passive: true });
      global.addEventListener('touchstart', unlock, { passive: true });
      global.addEventListener('keydown', unlock, { passive: true });
    }

    _synthesize(cueName) {
      const spec = CUES[cueName] || CUES.UI_TAP;
      const len = Math.max(256, Math.floor(SAMPLE_RATE * spec.dur));
      const ctx = this._ensureContext();
      if (!ctx) return null;
      const buf = ctx.createBuffer(1, len, SAMPLE_RATE);
      const data = buf.getChannelData(0);

      for (let i = 0; i < len; i++) {
        const t = i / SAMPLE_RATE;
        const p = i / len;
        let sample = 0;

        switch (cueName) {
          case 'UI_TAP': {
            const env = Math.exp(-t * 68);
            sample = Math.sin(2 * Math.PI * (920 - 380 * p) * t) * env * 0.24;
            break;
          }
          case 'HOLO_SELECT': {
            const env = Math.sin(Math.PI * p) * Math.exp(-t * 14);
            sample = (Math.sin(2 * Math.PI * (640 + 480 * p) * t) + 0.35 * Math.sin(2 * Math.PI * 1440 * t)) * env * 0.22;
            break;
          }
          case 'SCREEN_WHOOSH': {
            const env = Math.sin(Math.PI * p);
            const noise = (Math.random() * 2 - 1) * 0.35;
            const sweep = Math.sin(2 * Math.PI * (180 + 720 * p) * t) * 0.55;
            sample = (noise + sweep) * env * 0.22;
            break;
          }
          case 'SPLASH_CHORD': {
            const env = Math.min(1, p * 6) * Math.exp(-t * 2.8);
            sample = (
              Math.sin(2 * Math.PI * 220 * t) * 0.4 +
              Math.sin(2 * Math.PI * 329.63 * t) * 0.35 +
              Math.sin(2 * Math.PI * 440 * t) * 0.3 +
              Math.sin(2 * Math.PI * 659.25 * t) * 0.25
            ) * env * 0.26;
            break;
          }
          case 'KAMEHAMEHA_BLAST': {
            const env = Math.min(1, p * 8) * Math.exp(-t * 4.2);
            const sub = Math.sin(2 * Math.PI * (110 + 420 * (1 - p)) * t);
            const crackle = (Math.random() * 2 - 1) * 0.45 * (1 - p);
            sample = (sub * 0.75 + crackle) * env * 0.34;
            break;
          }
          case 'GLASS_SHATTER': {
            const env = Math.exp(-t * 7.5);
            const hi = Math.sin(2 * Math.PI * 2680 * t) * 0.4 + Math.sin(2 * Math.PI * 3920 * t) * 0.35;
            const noise = (Math.random() * 2 - 1) * 0.75;
            sample = (hi + noise) * env * 0.28;
            break;
          }
          case 'UPLOAD_LAUNCH': {
            const env = Math.exp(-t * 9);
            sample = (Math.sin(2 * Math.PI * (420 + 680 * p) * t) + 0.3 * Math.sin(2 * Math.PI * 1120 * t)) * env * 0.26;
            break;
          }
          case 'SCAN_NODE_PING': {
            const env = Math.exp(-t * 22);
            sample = Math.sin(2 * Math.PI * 1180 * t) * env * 0.22;
            break;
          }
          case 'SCAN_NODE_COMPLETE': {
            const env = Math.exp(-t * 14);
            const freq = p < 0.45 ? 880 : 1320;
            sample = Math.sin(2 * Math.PI * freq * t) * env * 0.24;
            break;
          }
          case 'LIVE_HEARTBEAT': {
            const env = Math.exp(-t * 32);
            sample = Math.sin(2 * Math.PI * 165 * t) * env * 0.18;
            break;
          }
          case 'SIGNAL_LOCK_BUY': {
            const env = Math.exp(-t * 4.2);
            const f = p < 0.33 ? 523.25 : (p < 0.66 ? 659.25 : 1046.5);
            sample = (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t)) * env * 0.28;
            break;
          }
          case 'SIGNAL_LOCK_SELL': {
            const env = Math.exp(-t * 4.2);
            const f = p < 0.33 ? 659.25 : (p < 0.66 ? 493.88 : 329.63);
            sample = (Math.sin(2 * Math.PI * f * t) + 0.28 * Math.sin(2 * Math.PI * (f * 0.5) * t)) * env * 0.28;
            break;
          }
          case 'SIGNAL_LOCK_WAIT': {
            const env = Math.exp(-t * 6.5);
            sample = Math.sin(2 * Math.PI * 440 * t) * env * 0.22;
            break;
          }
          case 'PROFIT_CHIME': {
            const env = Math.exp(-t * 2.9);
            const notes = [523.25, 659.25, 783.99, 1046.5];
            const idx = Math.min(3, Math.floor(p * 4));
            sample = (Math.sin(2 * Math.PI * notes[idx] * t) + 0.3 * Math.sin(2 * Math.PI * notes[idx] * 2 * t)) * env * 0.30;
            break;
          }
          case 'LOSS_THUD': {
            const env = Math.exp(-t * 6.8);
            const f = 190 - 110 * p;
            sample = (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 0.5 * t)) * env * 0.34;
            break;
          }
          case 'ERROR_BUZZ': {
            const env = Math.exp(-t * 9);
            const sq = Math.sin(2 * Math.PI * 160 * t) >= 0 ? 1 : -1;
            sample = sq * 0.24 * env;
            break;
          }
          case 'PAYMENT_SUCCESS': {
            const env = Math.exp(-t * 3.4);
            const f = p < 0.5 ? 587.33 : 880;
            sample = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 1.5 * t)) * env * 0.28;
            break;
          }
          default:
            sample = 0;
        }
        data[i] = Math.max(-0.9, Math.min(0.9, sample));
      }

      this.cache.set(cueName, buf);
      return buf;
    }

    play(cueName, gainMul = 1) {
      if (!this.enabled) return;
      const spec = CUES[cueName] || CUES.UI_TAP;
      const now = Date.now();
      if (this.lastPlayed[cueName] && now - this.lastPlayed[cueName] < spec.gap) {
        return;
      }
      this.lastPlayed[cueName] = now;

      const ctx = this._ensureContext();
      if (!ctx || ctx.state !== 'running') return;

      const buffer = this.cache.get(cueName) || this._synthesize(cueName);
      if (!buffer) return;

      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0.05, Math.min(1.0, gainMul));
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start();
      } catch (_) {}
    }
  }

  global.RejaulSoundFX = new CyberSoundEngine();
})(window);
