import { useEffect, useMemo, useRef, useState } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  LineElement,
  CategoryScale,
  LinearScale,
  Title,
  Tooltip,
  Legend,
  TimeScale,
  PointElement,
} from 'chart.js';
import 'chartjs-adapter-date-fns';
import { format } from 'date-fns';
import { TICK_MS } from '../lib/crash';

// --- Animated plane riding the head of the multiplier line -----------------
// A Chart.js plugin draws a top-view jet at the latest data point, rotated
// along the line's slope. It scales in over the first few ticks (take-off),
// and on crash it nose-dives with a starburst behind it (crashProgress 0->1
// is animated by the component below, unless reduced-motion is preferred).
const PLANE_W = 40;
const PLANE_H = 20;

// Drawn with canvas paths (not an <img>) so the plane is available on the
// very first frame of a round — no image-load delay at take-off.
const PLANE_FILL_PATH = new Path2D(
  'M30 12 L15 2 L23 14 Z M30 20 L15 30 L23 18 Z M6 16 L38 10 L62 16 L38 22 Z M11 14 L4 7 L13 12.5 Z M11 18 L4 25 L13 19.5 Z',
);
const PLANE_STROKE_PATH = new Path2D(
  'M6 16 L38 10 L62 16 L38 22 Z M30 12 L15 2 L23 14 Z M30 20 L15 30 L23 18 Z',
);

// Keep a value inside [margin, size - margin] so the plane/burst are never
// clipped by the canvas edge (the newest point sits on the chart border).
function clampInside(value, margin, size) {
  if (!size || size <= margin * 2) return size / 2;
  return Math.min(size - margin, Math.max(margin, value));
}

function drawBurst(ctx, x, y, progress) {
  const easeOut = 1 - Math.pow(1 - progress, 3);
  const outer = 34 * easeOut + 8;
  const inner = outer * 0.45;
  const spikes = 10;

  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / spikes - Math.PI / 2;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = `rgba(244, 63, 94, ${0.9 - progress * 0.35})`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, outer * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(249, 115, 22, ${0.95 - progress * 0.3})`;
  ctx.fill();
  ctx.restore();
}

const planePlugin = {
  id: 'plane',
  afterDatasetsDraw(chart) {
    const plane = chart.options.plugins?.plane;
    const meta = chart.getDatasetMeta(0);
    const points = meta.data;
    if (!points || points.length === 0) return;

    const last = points[points.length - 1];
    const prev = points.length > 1 ? points[points.length - 2] : last;
    // Canvas y grows downward, so a rising multiplier gives a negative angle.
    const slopeAngle = Math.atan2(last.y - prev.y, Math.max(1, last.x - prev.x));
    // While flying the plane must never point downward: pixel slope can go
    // positive for a frame when the axes rescale, which reads as "moving
    // down" even though the multiplier is rising. Clamp to [-77deg, 0deg].
    const flyingAngle = Math.max(-1.35, Math.min(0, slopeAngle));

    const crashed = Boolean(plane?.crashed);
    const progress = crashed ? plane.crashProgress ?? 0 : 0;

    // Glide the plane from the previous point to the newest one over the
    // tick interval (Chart.js animation moves existing points, but a newly
    // added point has no previous position to animate from, so without this
    // the plane would jump every tick). tickStartedAt is stamped by the
    // component on each data update; this runs on every animation frame.
    let headProgress = 1;
    if (!crashed && plane?.tickStartedAt) {
      headProgress = Math.min(
        1,
        Math.max(0, (performance.now() - plane.tickStartedAt) / Math.max(1, plane.tickDuration ?? TICK_MS)),
      );
    }
    const planeX = prev.x + (last.x - prev.x) * headProgress;
    const planeY = prev.y + (last.y - prev.y) * headProgress;

    const ctx = chart.ctx;
    // clientWidth/Height are CSS pixels, matching chart coordinates
    // (chart.width can be device pixels on retina displays).
    const canvasW = chart.canvas.clientWidth || chart.width;
    const canvasH = chart.canvas.clientHeight || chart.height;

    // Take-off: scale in over the first few points of a round.
    const takeoff = Math.min(1, 0.35 + points.length / 8);
    // Crash: rotate clockwise into a nose-dive and drop as it falls.
    const diveAngle = crashed ? progress * 1.15 : 0;
    const dropY = crashed ? progress * 18 : 0;

    ctx.save();

    if (crashed && progress > 0) {
      // Burst radius tops out at ~42px; keep its centre that far inside.
      drawBurst(
        ctx,
        clampInside(last.x, 44, canvasW),
        clampInside(last.y, 44, canvasH),
        progress,
      );
    }

    // Centre the plane on its (interpolated) point, then pull it back
    // inside the canvas by its rotated half-diagonal so no part of it is
    // clipped at the chart border — at take-off (bottom-left corner),
    // mid-flight (right edge) and on crash (top-right corner).
    const planeRadius = (Math.hypot(PLANE_W, PLANE_H) / 2) * takeoff + 4;
    const drawX = clampInside(planeX, planeRadius, canvasW);
    const drawY = clampInside(planeY + dropY, planeRadius, canvasH);

    ctx.translate(drawX, drawY);
    ctx.rotate((crashed ? slopeAngle : flyingAngle) + diveAngle);
    ctx.scale((PLANE_W / 64) * takeoff, (PLANE_W / 64) * takeoff);
    ctx.translate(-32, -16);
    ctx.fillStyle = crashed ? '#FECDD3' : '#FFFFFF';
    ctx.fill(PLANE_FILL_PATH);
    ctx.strokeStyle = crashed ? '#E11D48' : '#7C3AED';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke(PLANE_STROKE_PATH);

    ctx.restore();
  },
};

ChartJS.register(LineElement, CategoryScale, LinearScale, Title, Tooltip, Legend, TimeScale, PointElement, planePlugin);

const tickStyle = {
  color: '#94A3B8',
  font: { family: "'Chakra Petch', sans-serif", size: 11 },
};

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  // Inset the plot area so the plane at the edge points isn't on the very
  // rim of the canvas (the plugin also clamps it inside — belt and braces).
  layout: { padding: 24 },
  // Animation duration is set per-render below (one tick interval) so the
  // line and plane glide between ticks instead of jumping every 200ms.
  animation: { duration: 200, easing: 'linear' },
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: false },
    plane: { crashed: false, crashProgress: 0 },
    tooltip: {
      backgroundColor: '#1E1C35',
      borderColor: '#4C1D95',
      borderWidth: 1,
      titleColor: '#E2E8F0',
      bodyColor: '#E2E8F0',
      padding: 12,
      callbacks: {
        label(context) {
          const label = context.dataset.label || '';
          const value = context.raw || 0;
          const time = format(context.label, 'HH:mm:ss');
          return `${label}: ${value.toFixed(2)}x (${time})`;
        },
      },
    },
  },
  scales: {
    x: {
      type: 'time',
      time: { unit: 'second', displayFormats: { second: 'HH:mm:ss' } },
      grid: { color: 'rgba(255, 255, 255, 0.04)' },
      border: { display: false },
      ticks: tickStyle,
      title: {
        display: true,
        text: 'Time',
        color: '#94A3B8',
        font: { family: "'Chakra Petch', sans-serif", size: 12, weight: '600' },
      },
    },
    y: {
      grid: { color: 'rgba(255, 255, 255, 0.06)' },
      border: { display: false },
      ticks: { ...tickStyle, stepSize: 0.1 },
      title: {
        display: true,
        text: 'Multiplier',
        color: '#94A3B8',
        font: { family: "'Chakra Petch', sans-serif", size: 12, weight: '600' },
      },
    },
  },
};

// Stepped axis ceilings. Auto-scaling axes rescale on every tick at take-off
// (range growing ~50%/tick), which drags earlier points — and the plane —
// downward. Stepped bounds stay fixed between expansions: the y-axis is
// anchored at 1.0 with a stepped max, the x-axis spans a stepped window
// from the first timestamp.
const Y_STEPS = [1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12.5, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 150, 200, 250, 300, 400, 500, 600, 800, 1000];
const X_STEPS_SEC = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 450, 600, 900, 1200, 1800, 3600];

function yAxisMax(currentMax) {
  const target = currentMax * 1.15;
  return Y_STEPS.find((step) => step >= target) ?? Math.ceil(target / 100) * 100;
}

function xWindowSec(elapsedSec) {
  const target = Math.max(5, elapsedSec * 1.2);
  return X_STEPS_SEC.find((step) => step >= target) ?? Math.ceil(target / 600) * 600;
}

export default function MultiplierChart({ data, crashed = false, speed = 1 }) {
  const [crashProgress, setCrashProgress] = useState(0);
  const chartRef = useRef(null);

  // Stamp the moment each new point lands so the plane plugin can glide
  // from the previous point to it over the tick interval.
  useEffect(() => {
    const plane = chartRef.current?.options?.plugins?.plane;
    if (plane && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      plane.tickStartedAt = performance.now();
    }
  }, [data]);

  useEffect(() => {
    if (!crashed) {
      setCrashProgress(0);
      return undefined;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCrashProgress(1);
      return undefined;
    }
    let raf;
    const start = performance.now();
    const duration = 650;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      setCrashProgress(t);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [crashed]);

  const options = useMemo(() => {
    const values = data.datasets?.[0]?.data ?? [];
    const currentMax = values.length > 0 ? values[values.length - 1] : 1;
    const firstTime = data.labels?.length > 0 ? new Date(data.labels[0]).getTime() : undefined;
    const lastTime = data.labels?.length > 0 ? new Date(data.labels[data.labels.length - 1]).getTime() : undefined;
    const elapsedSec = firstTime !== undefined && lastTime !== undefined ? Math.max(0, (lastTime - firstTime) / 1000) : 0;

    return {
      ...baseOptions,
      // One tick's worth of linear animation per update: at 1x that's a
      // continuous 200ms glide, at 4x a continuous 50ms glide.
      animation: { duration: Math.round(TICK_MS / speed), easing: 'linear' },
      plugins: {
        ...baseOptions.plugins,
        plane: { crashed, crashProgress, tickDuration: Math.round(TICK_MS / speed) },
      },
      scales: {
        ...baseOptions.scales,
        x: {
          ...baseOptions.scales.x,
          ...(firstTime !== undefined
            ? { min: firstTime, max: firstTime + xWindowSec(elapsedSec) * 1000 }
            : {}),
        },
        y: { ...baseOptions.scales.y, min: 1, max: yAxisMax(currentMax) },
      },
    };
  }, [crashed, crashProgress, speed, data]);

  return <Line ref={chartRef} data={data} options={options} />;
}
