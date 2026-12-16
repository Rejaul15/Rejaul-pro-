/* ==========================================================================
   REJAUL PRO — Interactive Canvases, 3D Candle Showcase, Flags & Effects
   ========================================================================== */
(function (global) {
  'use strict';

  function fitCanvasDpr(canvas) {
    if (!canvas) return null;
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(10, Math.round(rect.width || canvas.width || 320));
    const h = Math.max(10, Math.round(rect.height || canvas.height || 200));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // --------------------------------------------------------------------------
  // 1. AnimeCyberBackground & RedGlitchOverlay
  // --------------------------------------------------------------------------
  function startAmbientCanvases() {
    const bg = document.getElementById('bgCyberCanvas');
    const gl = document.getElementById('bgGlitchCanvas');
    if (!bg || !gl) return;

    const particles = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2.2,
      vy: 0.0004 + Math.random() * 0.0009,
      cyan: Math.random() > 0.25
    }));

    let t = 0;
    function tick() {
      t += 0.016;
      const b = fitCanvasDpr(bg);
      if (b) {
        const { ctx, w, h } = b;
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.25, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
        grad.addColorStop(0, '#121933');
        grad.addColorStop(0.55, '#090D18');
        grad.addColorStop(1, '#05070D');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Faint cyber perspective grid
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.045)';
        ctx.lineWidth = 1;
        const step = 46;
        for (let gx = (t * 8) % step; gx < w; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
        }
        for (let gy = (t * 6) % step; gy < h; gy += step) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }

        for (const p of particles) {
          p.y -= p.vy;
          if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
          ctx.fillStyle = p.cyan ? 'rgba(0,229,255,0.42)' : 'rgba(255,213,79,0.38)';
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const g = fitCanvasDpr(gl);
      if (g) {
        const { ctx, w, h } = g;
        ctx.clearRect(0, 0, w, h);
        if (Math.random() < 0.08) {
          ctx.fillStyle = 'rgba(255, 23, 68, 0.09)';
          const y = Math.random() * h;
          ctx.fillRect(0, y, w, 2 + Math.random() * 4);
        }
      }
      global.requestAnimationFrame(tick);
    }
    global.requestAnimationFrame(tick);
  }

  // --------------------------------------------------------------------------
  // 2. 4-Phase Cinematic Splash Controller
  // --------------------------------------------------------------------------
  function runCinematicSplash(onComplete) {
    const overlay = document.getElementById('splashOverlay');
    const canvas = document.getElementById('splashCanvas');
    const phaseLabel = document.getElementById('splashPhaseText');
    const skipBtn = document.getElementById('splashSkipBtn');
    if (!overlay) { onComplete?.(); return; }

    const PHASES = [
      'INITIALIZING GOKU ENGINE...',
      'CHARGING KAMEHAMEHA STRIKE...',
      'GOKU MAXIMUM IMPACT!',
      'GLASS BARRIER SHATTERED'
    ];
    let done = false;
    const startMs = Date.now();
    let lastPhase = -1;

    function finish() {
      if (done) return;
      done = true;
      overlay.classList.add('fade-out');
      setTimeout(() => {
        overlay.classList.add('hidden');
        onComplete?.();
      }, 360);
    }

    skipBtn?.addEventListener('click', () => {
      global.RejaulSoundFX?.play('UI_TAP');
      finish();
    });

    function frame() {
      if (done) return;
      const elapsed = Date.now() - startMs;
      const phase = elapsed < 650 ? 0 : elapsed < 1350 ? 1 : elapsed < 2050 ? 2 : 3;
      if (phase !== lastPhase) {
        lastPhase = phase;
        if (phaseLabel) phaseLabel.textContent = PHASES[phase];
        if (phase === 0) global.RejaulSoundFX?.play('SPLASH_CHORD');
        if (phase === 2) global.RejaulSoundFX?.play('KAMEHAMEHA_BLAST');
        if (phase === 3) global.RejaulSoundFX?.play('GLASS_SHATTER');
      }

      const f = fitCanvasDpr(canvas);
      if (f) {
        const { ctx, w, h } = f;
        ctx.clearRect(0, 0, w, h);
        const cx = w / 2, cy = h * 0.45;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 0.012);
        const radius = (phase + 1) * 44 + pulse * 18;
        const rg = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius * 2.2);
        rg.addColorStop(0, phase >= 2 ? 'rgba(0, 229, 255, 0.55)' : 'rgba(41, 121, 255, 0.35)');
        rg.addColorStop(0.5, 'rgba(0, 229, 255, 0.12)');
        rg.addColorStop(1, 'rgba(5, 7, 13, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (phase === 3) {
          ctx.strokeStyle = 'rgba(128, 242, 255, 0.45)';
          ctx.lineWidth = 1.5;
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2 + 0.2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(ang) * 28, cy + Math.sin(ang) * 28);
            ctx.lineTo(cx + Math.cos(ang) * 190, cy + Math.sin(ang) * 190);
            ctx.stroke();
          }
        }
      }

      if (elapsed >= 2550) {
        finish();
        return;
      }
      global.requestAnimationFrame(frame);
    }
    global.requestAnimationFrame(frame);
  }

  // --------------------------------------------------------------------------
  // 3. CurrencyFlagCircle (G10 Currencies: EUR, USD, GBP, JPY, AUD, CAD, CHF, NZD)
  // --------------------------------------------------------------------------
  function drawSingleFlag(ctx, code, cx, cy, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    const x0 = cx - r, y0 = cy - r, d = r * 2;
    switch (code) {
      case 'EUR':
        ctx.fillStyle = '#003399';
        ctx.fillRect(x0, y0, d, d);
        ctx.fillStyle = '#FFCC00';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'USD':
        for (let s = 0; s < 6; s++) {
          ctx.fillStyle = s % 2 === 0 ? '#D32F2F' : '#FFFFFF';
          ctx.fillRect(x0, y0 + (s * d) / 6, d, d / 6 + 0.5);
        }
        ctx.fillStyle = '#1565C0';
        ctx.fillRect(x0, y0, r * 1.1, r * 1.1);
        break;
      case 'GBP':
        ctx.fillStyle = '#012169';
        ctx.fillRect(x0, y0, d, d);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = r * 0.38;
        ctx.beginPath();
        ctx.moveTo(x0, y0); ctx.lineTo(x0 + d, y0 + d);
        ctx.moveTo(x0 + d, y0); ctx.lineTo(x0, y0 + d);
        ctx.moveTo(cx, y0); ctx.lineTo(cx, y0 + d);
        ctx.moveTo(x0, cy); ctx.lineTo(x0 + d, cy);
        ctx.stroke();
        ctx.strokeStyle = '#C8102E';
        ctx.lineWidth = r * 0.22;
        ctx.beginPath();
        ctx.moveTo(cx, y0); ctx.lineTo(cx, y0 + d);
        ctx.moveTo(x0, cy); ctx.lineTo(x0 + d, cy);
        ctx.stroke();
        break;
      case 'JPY':
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x0, y0, d, d);
        ctx.fillStyle = '#BC002D';
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'AUD':
      case 'NZD':
        ctx.fillStyle = '#00008B';
        ctx.fillRect(x0, y0, d, d);
        ctx.fillStyle = code === 'AUD' ? '#FFFFFF' : '#FF5252';
        ctx.beginPath(); ctx.arc(cx + r * 0.35, cy + r * 0.2, 1.8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + r * 0.45, cy - r * 0.3, 1.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#C8102E';
        ctx.fillRect(x0, y0, r * 0.95, r * 0.95);
        break;
      case 'CAD':
        ctx.fillStyle = '#D52B1E';
        ctx.fillRect(x0, y0, d, d);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x0 + d * 0.26, y0, d * 0.48, d);
        ctx.fillStyle = '#D52B1E';
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.26, 0, Math.PI * 2); ctx.fill();
        break;
      case 'CHF':
        ctx.fillStyle = '#D52B1E';
        ctx.fillRect(x0, y0, d, d);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(cx - r * 0.16, cy - r * 0.52, r * 0.32, r * 1.04);
        ctx.fillRect(cx - r * 0.52, cy - r * 0.16, r * 1.04, r * 0.32);
        break;
      default:
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(x0, y0, d, d);
        break;
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawCurrencyFlagPair(canvas, base, quote) {
    if (!canvas) return;
    const f = fitCanvasDpr(canvas);
    if (!f) return;
    const { ctx, w, h } = f;
    ctx.clearRect(0, 0, w, h);
    const r = Math.min(h * 0.42, w * 0.26);
    drawSingleFlag(ctx, base, w * 0.34, h * 0.5, r);
    drawSingleFlag(ctx, quote, w * 0.66, h * 0.5, r);
  }

  function hydrateMiniFlags() {
    document.querySelectorAll('canvas.mini-flag').forEach(c => {
      drawCurrencyFlagPair(c, c.dataset.base, c.dataset.quote);
    });
  }

  // --------------------------------------------------------------------------
  // 4. CandlestickSignal3DShowcase (#result3dCandleCanvas)
  // --------------------------------------------------------------------------
  function draw3dCandleShowcase(canvas, direction) {
    if (!canvas) return;
    const f = fitCanvasDpr(canvas);
    if (!f) return;
    const { ctx, w, h } = f;
    ctx.clearRect(0, 0, w, h);

    const isBull = direction === 'UP';
    const isBear = direction === 'DOWN';
    const front = isBull ? '#00E676' : (isBear ? '#FF1744' : '#FFB300');
    const side = isBull ? '#007E40' : (isBear ? '#990D28' : '#B27A00');
    const topCol = isBull ? '#69F0AE' : (isBear ? '#FF6E8A' : '#FFE082');

    // Glow backdrop
    const cx = w / 2, cy = h / 2;
    const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, 110);
    rg.addColorStop(0, isBull ? 'rgba(0,230,118,0.28)' : (isBear ? 'rgba(255,23,68,0.28)' : 'rgba(255,179,0,0.25)'));
    rg.addColorStop(1, 'rgba(4,6,12,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);

    // Wicks
    ctx.strokeStyle = topCol;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, 18);
    ctx.lineTo(cx, h - 18);
    ctx.stroke();

    // 3D Extruded Candle Body
    const bw = 54, bh = isBull || isBear ? 88 : 26;
    const x = cx - bw / 2, y = cy - bh / 2;
    const dx = 16, dy = -12;

    // Front face
    ctx.fillStyle = front;
    ctx.fillRect(x, y, bw, bh);

    // Right 3D face
    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.moveTo(x + bw, y);
    ctx.lineTo(x + bw + dx, y + dy);
    ctx.lineTo(x + bw + dx, y + bh + dy);
    ctx.lineTo(x + bw, y + bh);
    ctx.closePath();
    ctx.fill();

    // Top 3D face
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.lineTo(x + bw + dx, y + dy);
    ctx.lineTo(x + bw, y);
    ctx.closePath();
    ctx.fill();
  }

  // --------------------------------------------------------------------------
  // 5. InteractiveLiveChart (Zoom, Drag Pan, Tap Candle OHLC HUD, Live Spot)
  // --------------------------------------------------------------------------
  class InteractiveLiveChart {
    constructor(canvas, hudEl) {
      this.canvas = canvas;
      this.hudEl = hudEl;
      this.candles = [];
      this.pair = null;
      this.visibleCount = 34;
      this.panOffset = 0; // 0 = pinned to live right edge
      this.selectedIdx = -1;
      this.dragging = false;
      this.dragStartX = 0;
      this.dragStartOffset = 0;
      this.gokuImg = new Image();
      this.gokuImg.src = 'data:image/jpeg;base64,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';
      this._bindEvents();
    }

    setData(candles, pair) {
      this.candles = Array.isArray(candles) ? candles : [];
      this.pair = pair;
      this.render();
    }

    zoomIn() {
      this.visibleCount = Math.max(12, this.visibleCount - 8);
      this.render();
    }

    zoomOut() {
      this.visibleCount = Math.min(90, this.visibleCount + 8);
      this.render();
    }

    snapLive() {
      this.panOffset = 0;
      this.selectedIdx = -1;
      if (this.hudEl) this.hudEl.classList.add('hidden');
      this.render();
    }

    _bindEvents() {
      if (!this.canvas) return;
      this.canvas.addEventListener('pointerdown', (e) => {
        this.dragging = true;
        this.dragStartX = e.clientX;
        this.dragStartOffset = this.panOffset;
        this._pointerMoved = false;
      });
      global.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - this.dragStartX;
        if (Math.abs(dx) > 5) this._pointerMoved = true;
        const rect = this.canvas.getBoundingClientRect();
        const candlePx = Math.max(4, (rect.width - 54) / this.visibleCount);
        const shift = Math.round(dx / candlePx);
        const maxOffset = Math.max(0, this.candles.length - this.visibleCount);
        this.panOffset = Math.max(0, Math.min(maxOffset, this.dragStartOffset + shift));
        this.render();
      });
      global.addEventListener('pointerup', (e) => {
        if (!this.dragging) return;
        const wasTap = !this._pointerMoved;
        this.dragging = false;
        if (wasTap && e.target === this.canvas) {
          this._handleTap(e);
        }
      });
    }

    _handleTap(e) {
      if (!this.candles.length) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const total = this.candles.length;
      const end = Math.max(0, total - this.panOffset);
      const start = Math.max(0, end - this.visibleCount);
      const slice = this.candles.slice(start, end);
      const chartW = rect.width - 58;
      const idx = Math.floor((x / chartW) * slice.length);
      if (idx >= 0 && idx < slice.length) {
        const c = slice[idx];
        this.selectedIdx = start + idx;
        const dec = this.pair?.displayName?.includes('JPY') ? 3 : 5;
        const timeStr = new Date(c.openTimeMs).toTimeString().slice(0, 5);
        if (this.hudEl) {
          this.hudEl.textContent = `${timeStr}  O:${c.open.toFixed(dec)}  H:${c.high.toFixed(dec)}  L:${c.low.toFixed(dec)}  C:${c.close.toFixed(dec)}`;
          this.hudEl.classList.remove('hidden');
        }
        this.render();
      }
    }

    render() {
      const f = fitCanvasDpr(this.canvas);
      if (!f) return;
      const { ctx, w, h } = f;
      ctx.clearRect(0, 0, w, h);

      // Background + Faint Goku Art
      ctx.fillStyle = '#060912';
      ctx.fillRect(0, 0, w, h);
      if (this.gokuImg.complete && this.gokuImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.drawImage(this.gokuImg, 0, 0, w, h);
        ctx.restore();
      }

      if (!this.candles.length) {
        ctx.fillStyle = '#7B8599';
        ctx.font = '12px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('AWAITING REAL MARKET M1 FEED...', w / 2, h / 2);
        return;
      }

      const rightPad = 58, topPad = 14, botPad = 20;
      const plotW = w - rightPad;
      const plotH = h - topPad - botPad;

      const total = this.candles.length;
      const end = Math.max(1, total - this.panOffset);
      const start = Math.max(0, end - this.visibleCount);
      const slice = this.candles.slice(start, end);

      let hi = -Infinity, lo = Infinity;
      for (const c of slice) {
        if (c.high > hi) hi = c.high;
        if (c.low < lo) lo = c.low;
      }
      const span = Math.max(1e-6, hi - lo);
      hi += span * 0.12;
      lo -= span * 0.12;
      const yFor = (p) => topPad + ((hi - p) / (hi - lo)) * plotH;

      // Grid lines & price axis
      const dec = this.pair?.displayName?.includes('JPY') ? 3 : 5;
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#7B8599';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      for (let g = 0; g <= 4; g++) {
        const py = topPad + (g / 4) * plotH;
        const priceVal = hi - (g / 4) * (hi - lo);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(plotW, py);
        ctx.stroke();
        ctx.fillText(priceVal.toFixed(dec), plotW + 5, py + 3);
      }

      // Draw candles
      const slotW = plotW / Math.max(1, slice.length);
      const bodyW = Math.max(3, slotW * 0.64);
      slice.forEach((c, idx) => {
        const cx = idx * slotW + slotW / 2;
        const isBull = c.close >= c.open;
        const col = isBull ? '#00E676' : '#FF1744';
        const yo = yFor(c.open), yc = yFor(c.close), yh = yFor(c.high), yl = yFor(c.low);

        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, yh);
        ctx.lineTo(cx, yl);
        ctx.stroke();

        const topY = Math.min(yo, yc);
        const bh = Math.max(2, Math.abs(yc - yo));
        ctx.fillStyle = col;
        ctx.fillRect(cx - bodyW / 2, topY, bodyW, bh);

        if (start + idx === this.selectedIdx) {
          ctx.strokeStyle = '#00E5FF';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(cx - bodyW / 2 - 2, topY - 2, bodyW + 4, bh + 4);
        }
      });

      // Current spot price horizontal dashed line
      const last = this.candles[this.candles.length - 1];
      const ly = yFor(last.close);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#00E5FF';
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.lineTo(plotW, ly);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#00E5FF';
      ctx.fillRect(plotW + 2, ly - 8, rightPad - 4, 16);
      ctx.fillStyle = '#04101B';
      ctx.font = 'bold 9.5px JetBrains Mono, monospace';
      ctx.fillText(last.close.toFixed(dec), plotW + 5, ly + 3);
    }
  }

  // --------------------------------------------------------------------------
  // 6. MarkedSignalChartCard (#000000 Pitch Black + 14 Candles + Next Slot + 1280x720 PNG)
  // --------------------------------------------------------------------------
  function drawMarkedScene(ctx, w, h, signal, pair) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const candles = (signal?.snapshotCandles || []).slice(-14);
    if (!candles.length) return;

    const padL = w * 0.04, padR = w * 0.14, padT = h * 0.14, padB = h * 0.18;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    let hi = -Infinity, lo = Infinity;
    for (const c of candles) {
      if (c.high > hi) hi = c.high;
      if (c.low < lo) lo = c.low;
    }
    const span = Math.max(1e-6, hi - lo);
    hi += span * 0.16;
    lo -= span * 0.16;
    const yFor = (p) => padT + ((hi - p) / (hi - lo)) * plotH;

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const py = padT + (g / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();
    }

    // Top Header Banner inside Image
    ctx.fillStyle = '#00E5FF';
    ctx.font = `bold ${Math.max(11, Math.round(h * 0.045))}px Orbitron, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`REJAUL PRO • ${pair.displayName} • M1 NEXT CANDLE`, padL, padT * 0.58);

    const totalSlots = 15; // 14 past + 1 next-candle slot
    const slotW = plotW / totalSlots;
    const bodyW = Math.max(6, slotW * 0.58);

    candles.forEach((c, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const isBull = c.close >= c.open;
      const col = isBull ? '#00E676' : '#FF1744';
      const yo = yFor(c.open), yc = yFor(c.close), yh = yFor(c.high), yl = yFor(c.low);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.5, w * 0.0022);
      ctx.beginPath();
      ctx.moveTo(cx, yh);
      ctx.lineTo(cx, yl);
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.fillRect(cx - bodyW / 2, Math.min(yo, yc), bodyW, Math.max(2, Math.abs(yc - yo)));
    });

    // Outlined Next-Candle Slot (#15)
    const nextCx = padL + 14 * slotW + slotW / 2;
    const last = candles[candles.length - 1];
    const entryY = yFor(last.close);
    const isBuy = signal.direction === 'UP';
    const isSell = signal.direction === 'DOWN';
    const targetCol = isBuy ? '#00E676' : (isSell ? '#FF1744' : '#FFB300');
    const slotH = Math.max(26, plotH * 0.22);
    const slotTop = isBuy ? entryY - slotH : (isSell ? entryY : entryY - slotH / 2);

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = targetCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(nextCx - bodyW / 2, slotTop, bodyW, slotH);
    ctx.restore();

    // Under-Last-Candle Pill: ▲ BUY (#063B22) or ▼ SELL (#420A13)
    const lastCx = padL + (candles.length - 1) * slotW + slotW / 2;
    const pillText = isBuy ? '▲ BUY' : (isSell ? '▼ SELL' : '◆ WAIT');
    const pillBg = isBuy ? '#063B22' : (isSell ? '#420A13' : '#3A2800');
    const pillW = Math.max(66, w * 0.11);
    const pillH = Math.max(24, h * 0.095);
    const pillX = Math.min(w - padR - pillW, Math.max(padL, lastCx - pillW / 2));
    const pillY = h - padB + 8;

    ctx.fillStyle = pillBg;
    ctx.strokeStyle = targetCol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = targetCol;
    ctx.font = `bold ${Math.max(11, Math.round(h * 0.044))}px JetBrains Mono, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2);

    // Price label on right
    const dec = pair.displayName.includes('JPY') ? 3 : 5;
    ctx.fillStyle = '#00E5FF';
    ctx.textAlign = 'left';
    ctx.font = `bold ${Math.max(10, Math.round(h * 0.036))}px JetBrains Mono, monospace`;
    ctx.fillText(last.close.toFixed(dec), w - padR + 6, entryY);
  }

  function renderMarkedSignalChart(canvas, signal, pair) {
    const f = fitCanvasDpr(canvas);
    if (!f) return;
    drawMarkedScene(f.ctx, f.w, f.h, signal, pair);
  }

  async function exportMarkedSignalPng1280x720(signal, pair) {
    const off = document.createElement('canvas');
    off.width = 1280;
    off.height = 720;
    const ctx = off.getContext('2d');
    drawMarkedScene(ctx, 1280, 720, signal, pair);

    return new Promise((resolve) => {
      off.toBlob(async (blob) => {
        if (!blob) { resolve(false); return; }
        const fileName = `REJAUL_PRO_${pair.id.replace('/', '')}_${signal.direction}_${signal.targetMinuteLabel.replace(':', '')}.png`;
        try {
          if (navigator.share && navigator.canShare && navigator.canShare({ files: [new File([blob], fileName, { type: 'image/png' })] })) {
            const file = new File([blob], fileName, { type: 'image/png' });
            await navigator.share({ files: [file], title: 'REJAUL PRO Signal Snapshot' });
            resolve(true);
            return;
          }
        } catch (_) {}

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2500);
        resolve(true);
      }, 'image/png');
    });
  }

  // --------------------------------------------------------------------------
  // 7. Image Telemetry Inspector (Client-side Canvas Pixel Stats)
  // --------------------------------------------------------------------------
  function inspectImageCanvasStats(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = 160, h = 120;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let greenPx = 0, redPx = 0;
        // Focus especially on right half (recent candles)
        for (let y = 10; y < h - 10; y++) {
          for (let x = Math.floor(w * 0.45); x < w - 5; x++) {
            const i = (y * w + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            if (g > 110 && g > r * 1.25 && g > b * 1.15) greenPx++;
            else if (r > 120 && r > g * 1.3 && r > b * 1.2) redPx++;
          }
        }
        const total = Math.max(1, greenPx + redPx);
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
          greenRatio: greenPx / total,
          redRatio: redPx / total
        });
      };
      img.onerror = () => resolve({ width: 0, height: 0, greenRatio: 0.5, redRatio: 0.5 });
      img.src = dataUrl;
    });
  }

  // --------------------------------------------------------------------------
  // 8. Trade Outcome Fullscreen FX (Fireworks / Rain)
  // --------------------------------------------------------------------------
  let outcomeAnimId = null;
  function playOutcomeCanvasFx(isProfit) {
    const canvas = document.getElementById('outcomeFxCanvas');
    if (!canvas) return;
    if (outcomeAnimId) global.cancelAnimationFrame(outcomeAnimId);

    const sparks = Array.from({ length: 55 }, () => ({
      x: Math.random(),
      y: isProfit ? 0.5 : Math.random(),
      vx: (Math.random() - 0.5) * 0.015,
      vy: isProfit ? (Math.random() - 0.7) * 0.02 : (0.008 + Math.random() * 0.014),
      col: isProfit ? (Math.random() > 0.4 ? '#00E676' : '#FFD54F') : '#FF1744'
    }));

    const start = Date.now();
    function step() {
      if (Date.now() - start > 5200) return;
      const f = fitCanvasDpr(canvas);
      if (f) {
        const { ctx, w, h } = f;
        ctx.clearRect(0, 0, w, h);
        for (const s of sparks) {
          s.x += s.vx;
          s.y += s.vy;
          if (isProfit) s.vy += 0.0003;
          if (s.y > 1.05) { s.y = isProfit ? 0.5 : -0.05; s.x = Math.random(); }
          ctx.fillStyle = s.col;
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, isProfit ? 3 : 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      outcomeAnimId = global.requestAnimationFrame(step);
    }
    outcomeAnimId = global.requestAnimationFrame(step);
  }

  global.RejaulChartsFX = {
    startAmbientCanvases,
    runCinematicSplash,
    drawCurrencyFlagPair,
    hydrateMiniFlags,
    draw3dCandleShowcase,
    InteractiveLiveChart,
    renderMarkedSignalChart,
    exportMarkedSignalPng1280x720,
    inspectImageCanvasStats,
    playOutcomeCanvasFx
  };
})(window);
