"use client";

import { useEffect, useRef } from "react";

/**
 * New Year 2027 fireworks over the live home page.
 *
 * Ported from the attached "Happy New Year 2027.html" animation: the same
 * teal/orange/gold rockets, 7-second text-particle "Happy / New Year / 2027"
 * popup and tap-to-launch behaviour, drawn on a transparent, non-interactive
 * canvas so the real shelf links, header and tab bar stay usable underneath.
 */

const COLORS = ["#1b6d8a", "#14506a", "#b5501b", "#e07a2f", "#c9971c"];
const FONT = 'bricolage, "Avenir Next", "Segoe UI", system-ui, sans-serif';
const CYCLE_MS = 7000;
const VISIBLE_MS = 5000;
const WINDOW_START = "2026-12-30";
const WINDOW_END = "2027-01-07";

type WordDot = { x: number; y: number; vx: number; vy: number; c: string };
type Rocket = { x: number; y: number; ty: number; h: string };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; h: string };

function inSeason(): boolean {
  if (new URLSearchParams(window.location.search).get("newyear") === "1") return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Blantyre",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = `${part("year")}-${part("month")}-${part("day")}`;
  return day >= WINDOW_START && day <= WINDOW_END;
}

export function NewYearCelebration() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!inSeason()) return;
    const el = canvasRef.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const canvas: HTMLCanvasElement = el;
    const x: CanvasRenderingContext2D = ctx;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let calm = motion.matches;
    let active = true;
    let W = 0;
    let H = 0;
    let L = 0;
    let last = 0;
    let next = 0;
    let start: number | null = null;
    let raf = 0;
    let words: WordDot[] = [];
    let rockets: Rocket[] = [];
    let sparks: Spark[] = [];

    const onMotionChange = () => {
      calm = motion.matches;
    };
    motion.addEventListener("change", onMotionChange);

    function size() {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      L = H;
      canvas.width = W * d;
      canvas.height = H * d;
      x.setTransform(d, 0, 0, d, 0, 0);
    }

    function build() {
      const off = document.createElement("canvas");
      off.width = W;
      off.height = H;
      const g = off.getContext("2d");
      if (!g) return;
      const f = Math.min(W * 0.16, 72);
      const y = H * 0.4;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `800 ${f}px ${FONT}`;
      g.fillText("Happy", W / 2, y - f * 1.15);
      g.fillText("New Year", W / 2, y);
      g.font = `800 ${Math.min(W * 0.3, 150)}px ${FONT}`;
      g.fillText("2027", W / 2, y + f * 1.75);
      const px = g.getImageData(0, 0, W, H).data;
      words = [];
      for (let j = 0; j < H; j += 4) {
        for (let i = 0; i < W; i += 4) {
          if (px[(j * W + i) * 4 + 3] > 128) {
            const a = Math.random() * 6.28;
            const v = Math.random() * 5 + 1;
            words.push({
              x: i,
              y: j,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              c: j > y + f * 0.7 ? "#b5501b" : "#14506a",
            });
          }
        }
      }
    }

    function popup(t: number) {
      if (start === null) start = t;
      const s = ((t - start) % CYCLE_MS) / 1000;
      if (s > VISIBLE_MS / 1000) return;
      const cx = W / 2;
      const cy = H * 0.42;
      const out = Math.max(s - 3.6, 0);
      const e = calm ? 1 : 1 - Math.pow(1 - Math.min(s / 1.1, 1), 3);
      const fade = Math.max(1 - out / 1.4, 0);
      const R = Math.min(W * 0.65, 380);
      const glow = x.createRadialGradient(cx, cy, 0, cx, cy, R);
      glow.addColorStop(0, `rgba(255,255,255,${0.4 * e * fade})`);
      glow.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = glow;
      x.fillRect(cx - R, cy - R, R * 2, R * 2);
      x.globalAlpha = fade;
      const m = calm ? 0 : out * 60;
      for (const q of words) {
        x.fillStyle = q.c;
        x.fillRect(
          cx + (q.x - cx) * e + q.vx * m,
          cy + (q.y - cy) * e + q.vy * m + (calm ? 0 : out * out * 90),
          3.4,
          3.4,
        );
      }
      x.globalAlpha = 1;
    }

    function launch(tx: number, ty: number) {
      rockets.push({
        x: tx,
        y: L,
        ty: Math.min(ty, L - 40),
        h: COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    }

    function burst(r: Rocket) {
      const n = calm ? 35 : 90;
      const ring = Math.random() < 0.3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const s = ring ? 3.6 : Math.random() * 4.5 + 0.5;
        sparks.push({
          x: r.x,
          y: r.ty,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 1,
          h: r.h,
        });
      }
    }

    function dot(px: number, py: number, h: string, a: number, rad: number) {
      x.globalAlpha = Math.max(a, 0);
      x.fillStyle = h;
      x.beginPath();
      x.arc(px, py, rad, 0, 7);
      x.fill();
      x.globalAlpha = 1;
    }

    function frame(t: number) {
      const k = Math.min((t - last) / 16.7, 3) || 1;
      last = t;
      x.globalCompositeOperation = "destination-out";
      x.fillStyle = "rgba(0,0,0,.24)";
      x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = "source-over";
      if (t > next) {
        launch(W * (0.1 + Math.random() * 0.8), H * (0.08 + Math.random() * 0.4));
        next = t + (calm ? 2500 : 350 + Math.random() * 700);
      }
      rockets = rockets.filter((r) => {
        r.y -= 9 * k;
        dot(r.x, r.y, r.h, 1, 2.2);
        if (r.y > r.ty) return true;
        burst(r);
        return false;
      });
      sparks = sparks.filter((s) => {
        s.vx *= 0.975 ** k;
        s.vy = s.vy * 0.975 ** k + 0.045 * k;
        s.x += s.vx * k;
        s.y += s.vy * k;
        s.life -= 0.012 * k;
        if (s.life <= 0 || s.y > L) return false;
        dot(s.x, s.y, s.h, s.life, 1.9);
        return true;
      });
      popup(t);
      raf = requestAnimationFrame(frame);
    }

    const onResize = () => {
      size();
      build();
    };
    // The site's own Bricolage font is self-hosted, so no external font/CSP host is needed.
    void document.fonts.load(`800 60px bricolage`).finally(() => {
      if (active) build();
    });
    const onPointerDown = (e: PointerEvent) => {
      if (active) launch(e.clientX, e.clientY);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("pointerdown", onPointerDown);
    size();
    build();
    raf = requestAnimationFrame(frame);

    return () => {
      active = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointerdown", onPointerDown);
      motion.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="new-year-canvas"
      role="img"
      aria-label="Happy New Year 2027 fireworks"
    />
  );
}
