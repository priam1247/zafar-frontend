"use client";

import { useEffect, useRef } from "react";

/**
 * New Year 2027 fireworks over the live home page.
 *
 * Ported from the attached "Happy New Year 2027 (1).html" animation: a small
 * "Happy New Year / 2027" badge pops into the free space of the real top bar,
 * with a small burst there once per cycle and automatic rockets whose burst
 * style rotates through five shapes. Everything is drawn on a transparent,
 * non-interactive canvas — no tap-to-launch and no click interception, so the
 * shelf links, header, tab bar and toasts keep working underneath.
 */

const COLORS = ["#1b6d8a", "#14506a", "#b5501b", "#e07a2f", "#c9971c"];
const STYLES = ["peony", "ring", "double", "willow", "star"] as const;
type BurstStyle = (typeof STYLES)[number];
const FONT = 'bricolage, "Avenir Next", "Segoe UI", system-ui, sans-serif';
const CYCLE_MS = 5000;
const POP_IN_MS = 700;
const HOLD_MS = 3600;
const FADE_MS = 800;
const WINDOW_START = "2026-12-30";
const WINDOW_END = "2027-01-07";

type Rocket = { x: number; y: number; ty: number; h: string; style: number };
type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  h: string;
  g: number;
  decay: number;
};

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
    let nextMeasure = 0;
    let start: number | null = null;
    let popped = -1;
    let launches = 0;
    let raf = 0;
    let rockets: Rocket[] = [];
    let sparks: Spark[] = [];
    // Badge centre/scale, measured from the real sticky header rather than a screenshot.
    let bx = 0;
    let by = 0;
    let bs = 0.6;

    const onMotionChange = () => {
      calm = motion.matches;
    };
    motion.addEventListener("change", onMotionChange);

    function measure() {
      const rect = document.querySelector<HTMLElement>(".dash-top")?.getBoundingClientRect();
      const height = rect?.height || 56;
      const left = rect?.left ?? 0;
      const width = rect?.width ?? W;
      bs = Math.max(0.5, Math.min(W / 720, 0.8)) * Math.min(Math.max(height / 56, 0.85), 1.15);
      const half = 112 * bs;
      bx = Math.max(left + half + 16, Math.min(left + width * 0.683, left + width - half - 52));
      by = (rect?.top ?? 0) + height / 2;
    }

    function size() {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      L = H;
      canvas.width = W * d;
      canvas.height = H * d;
      x.setTransform(d, 0, 0, d, 0, 0);
      measure();
    }

    function popup(t: number) {
      if (start === null) start = t;
      const elapsed = t - start;
      const cycle = Math.floor(elapsed / CYCLE_MS);
      const q = elapsed % CYCLE_MS;
      if (cycle !== popped) {
        popped = cycle;
        burst(
          {
            x: bx,
            ty: by,
            h: COLORS[cycle % COLORS.length],
            style: cycle % STYLES.length,
          },
          0.45,
        );
      }
      if (q > HOLD_MS + FADE_MS) return;
      const u = Math.min(q / POP_IN_MS, 1) - 1;
      const pop = calm ? 1 : 1 + 2.7 * u * u * u + 1.7 * u * u;
      const out = Math.max(q - HOLD_MS, 0) / 1000;
      const z = pop * (calm ? 1 : 1 + out);
      const fade = calm ? 1 : Math.max(1 - out / (FADE_MS / 1000), 0);
      x.save();
      x.translate(bx, by);
      x.scale(z * bs * 2, z * bs * 2);
      x.globalAlpha = fade;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = "#14506a";
      x.font = `800 15px ${FONT}`;
      x.fillText("Happy New Year", 0, -11, 112);
      x.fillStyle = "#b5501b";
      x.font = `800 25px ${FONT}`;
      x.fillText("2027", 0, 11, 112);
      x.restore();
    }

    function launch(tx: number, ty: number) {
      const i = launches++;
      rockets.push({
        x: tx,
        y: L,
        ty: Math.min(ty, L - 40),
        h: COLORS[i % COLORS.length],
        style: i % STYLES.length,
      });
    }

    function burst(r: Pick<Rocket, "x" | "ty" | "h" | "style">, p = 1) {
      const n = calm ? 35 : 90;
      const style: BurstStyle = STYLES[r.style % STYLES.length];
      const add = (a: number, speed: number, h: string, g: number, decay: number) => {
        sparks.push({
          x: r.x,
          y: r.ty,
          vx: Math.cos(a) * speed * p,
          vy: Math.sin(a) * speed * p,
          life: 1,
          h,
          g,
          decay,
        });
      };
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        switch (style) {
          case "ring":
            add(a, 3.6, r.h, 0.045, 0.012);
            break;
          case "double":
            add(a, 4.2, r.h, 0.045, 0.012);
            if (!calm) {
              add(a + Math.PI / n, 2.2, COLORS[(r.style + 2) % COLORS.length], 0.04, 0.014);
            }
            break;
          case "willow":
            add(a, 2.4 + Math.random() * 1.6, r.h, 0.11, 0.007);
            break;
          case "star": {
            const arm = 0.6 + 0.4 * Math.pow(Math.abs(Math.cos(2.5 * a)), 6);
            add(a, 4.1 * arm, r.h, 0.05, 0.012);
            break;
          }
          default: // peony
            add(a, Math.random() * 4.5 + 0.5, r.h, 0.045, 0.012);
        }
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
      if (t > nextMeasure) {
        measure();
        nextMeasure = t + 1000;
      }
      x.globalCompositeOperation = "destination-out";
      x.fillStyle = "rgba(0,0,0,.24)";
      x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = "source-over";
      // Automatic launches only: no pointer listener can affect a user's tap.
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
        s.vy = s.vy * 0.975 ** k + s.g * k;
        s.x += s.vx * k;
        s.y += s.vy * k;
        s.life -= s.decay * k;
        if (s.life <= 0 || s.y > L) return false;
        dot(s.x, s.y, s.h, s.life, 1.9);
        return true;
      });
      popup(t);
      raf = requestAnimationFrame(frame);
    }

    const onResize = () => size();
    // The site's own Bricolage font is self-hosted, so no external font/CSP host is needed.
    void document.fonts.load("800 25px bricolage").finally(() => {
      if (active) measure();
    });
    window.addEventListener("resize", onResize);
    size();
    raf = requestAnimationFrame(frame);

    return () => {
      active = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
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
