import React, { useEffect, useRef } from 'react';
import { createSnowEngine } from './snowEngine';
import SnowYard from './SnowYard';
import './snow.css';

/*
  Winter scene for the hero section only.
  Purely visual: no network, storage, auth or routing code in here.
*/

const PIXEL_BUDGET = 1100000; // keeps the canvas light on big screens
const FRAME_MS = 28; // ~30 fps cap: smooth enough, half the GPU/CPU work

/* phone composition: the house is a small sticker beside the heading */
const CLIP_U0 = 292; // visible part of the yard svg on phones (svg units)
const CLIP_U1 = 590;
const SPARKLES = [
  { l: '94%', t: '40%', s: 12, d: 1.4 },
  { l: '2.5%', t: '46%', s: 9, d: 0.4 },
  { l: '62%', t: '72%', s: 10, d: 1.0 },
];
const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export default function SnowScene() {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const yardRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const engine = createSnowEngine();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    let raf = 0;
    let last = 0;
    let scale = 1;
    let visible = true;
    let pointerEvent = null;
    let fitRaf = 0;

    const render = () => {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, engine.width, engine.height);
      engine.draw(ctx);
    };

    const readPointer = () => {
      if (!pointerEvent) return;
      const r = root.getBoundingClientRect();
      const x = pointerEvent.clientX - r.left;
      const y = pointerEvent.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) engine.pointer(null);
      else engine.pointer(x, y);
    };

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? (now - last) / 1000 : 0.033;
      if (last && dt * 1000 < FRAME_MS) return;
      last = now;
      readPointer();
      engine.update(Math.min(dt, 0.05));
      render();
    };

    const start = () => {
      if (raf || reduce.matches || !visible) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const fit = () => {
      const rect = root.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));

      // The ground line is the bottom of what the visitor can see on load,
      // so the tractor and snowman are never cut off by the fold.
      const docTop = rect.top + window.scrollY;
      const visibleH = Math.round(window.innerHeight - docTop - 24);
      const b = w >= 900 ? Math.min(h, Math.max(visibleH, Math.min(h, 420))) : h;
      root.style.setProperty('--gap', `${h - b}px`);
      root.style.setProperty('--eh', `${b}px`);

      const phone = w < 900;
      const hero = root.parentElement;
      if (phone && hero) {
        // size + place the house sticker in the free pocket right of the heading
        const eb = hero.querySelector('.hero-eyebrow');
        const h1 = hero.querySelector('h1');
        if (eb && h1) {
          const e = eb.getBoundingClientRect();
          const t = h1.getBoundingClientRect();
          const top = Math.max(0, e.top - rect.top - 4);
          const base = t.top - rect.top + t.height * 0.5;
          const k = clampNum(Math.min((base - top) / 205, (w * 0.26) / 284), 0.28, 0.75);
          root.style.setProperty('--yard-w', `${(620 * k).toFixed(1)}px`);
          root.style.setProperty('--yard-right', `${(8 - 38 * k).toFixed(1)}px`);
          root.style.setProperty('--yard-top', `${(base - 222 * k).toFixed(1)}px`);
        }
      } else {
        root.style.removeProperty('--yard-w');
        root.style.removeProperty('--yard-right');
        root.style.removeProperty('--yard-top');
      }

      scale = Math.min(1, Math.sqrt(PIXEL_BUDGET / (w * h)));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      engine.resize(w, h, b);

      const yardEl = yardRef.current;
      const yr = yardEl ? yardEl.getBoundingClientRect() : null;
      if (yr && yr.width > 0) {
        engine.setYard({
          x: yr.left - rect.left,
          y: yr.top - rect.top,
          k: yr.width / 620,
          u0: phone ? CLIP_U0 : 8,
          u1: phone ? CLIP_U1 : 612,
        });
      } else {
        engine.setYard(null);
      }

      // phone: little snow caps on the search bar + buttons
      const caps = [];
      if (phone && hero) {
        hero
          .querySelectorAll('.hero-search, .hero-primary-button, .hero-secondary-button')
          .forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width > 0) {
              caps.push({ x: r.left - rect.left, y: r.top - rect.top, w: r.width, h: r.height });
            }
          });
      }
      engine.setCaps(caps);
      if (reduce.matches) engine.warm();
      render();
    };

    const scheduleFit = () => {
      cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(fit);
    };

    const onMotionChange = () => {
      if (reduce.matches) {
        stop();
        engine.warm();
        render();
      } else {
        start();
      }
    };

    fit();
    start();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit);

    const resizeObserver = new ResizeObserver(scheduleFit);
    resizeObserver.observe(root);
    window.addEventListener('resize', scheduleFit);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(root);

    reduce.addEventListener('change', onMotionChange);

    // Mouse is only read (passive, window-level): it never blocks clicks.
    const onPointerMove = (e) => {
      pointerEvent = e;
    };
    const onPointerLeave = () => {
      pointerEvent = null;
      engine.pointer(null);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);

    return () => {
      stop();
      cancelAnimationFrame(fitRaf);
      resizeObserver.disconnect();
      window.removeEventListener('resize', scheduleFit);
      io.disconnect();
      reduce.removeEventListener('change', onMotionChange);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <div className="snow-scene" ref={rootRef} aria-hidden="true">
      <div className="snow-tint" />
      <div className="snow-hill" />
      <div className="snow-sparkles">
        {SPARKLES.map((sp) => (
          <i
            key={sp.l + sp.t}
            className="snow-sparkle"
            style={{ left: sp.l, top: sp.t, width: sp.s, height: sp.s, animationDelay: `${sp.d}s` }}
          />
        ))}
      </div>
      <SnowYard svgRef={yardRef} />
      <canvas className="snow-canvas" ref={canvasRef} />
    </div>
  );
}
