import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { computeSMA, computeEMA, computeBollingerBands } from '../../utils/indicators.js';

/**
 * High-performance interactive Canvas candlestick/area/line chart with:
 * - ResizeObserver sharp DPR scaling
 * - Wheel zoom & drag-to-pan across historical candles
 * - Live latest-price line & crosshair scrubbing (mouse + touch)
 * - EMA(9), SMA(20), and Bollinger Bands(20, 2) overlays
 */
export function CanvasChart({
  candles = [],
  chartMode = 'CANDLESTICK',
  setHoveredCandle,
  showSma20 = false,
  showEma9 = true,
  showBb20 = false,
  tradeMarkers = []
}) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isMouseOver, setIsMouseOver] = useState(false);
  const [sizeTick, setSizeTick] = useState(0);
  // Viewport slice [startOffset, visibleCount] relative to candles array
  const [viewWindow, setViewWindow] = useState({ count: 0, endIdx: 0 });
  const dragRef = useRef({ active: false, startX: 0, startEndIdx: 0 });

  // Reset viewport when full candle series changes significantly (new stock/timeframe)
  useEffect(() => {
    setViewWindow({ count: candles.length, endIdx: candles.length });
  }, [candles.length]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setSizeTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const total = candles.length;
  const visibleCount = viewWindow.count > 0 ? Math.min(total, Math.max(12, viewWindow.count)) : total;
  const safeEnd = Math.min(total, Math.max(visibleCount, viewWindow.endIdx || total));
  const safeStart = Math.max(0, safeEnd - visibleCount);
  const isZoomed = total > 12 && (visibleCount < total || safeEnd < total);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = rect.width;
    const height = rect.height;
    if (width <= 0 || height <= 0) return;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, height);
    const visible = candles.slice(safeStart, safeEnd);
    if (visible.length === 0) return;

    const paddingLeft = 15;
    const paddingRight = 68;
    const paddingTop = 22;
    const paddingBottom = 26;

    const plotWidth = width - paddingLeft - paddingRight;
    const plotHeight = height - paddingTop - paddingBottom;

    const highs = visible.map((c) => c.high);
    const lows = visible.map((c) => c.low);
    const maxPrice = Math.max(...highs) * 1.002;
    const minPrice = Math.min(...lows) * 0.998;
    const priceRange = maxPrice - minPrice || 1;

    const xProj = (index) => paddingLeft + (index / Math.max(1, visible.length - 1)) * plotWidth;
    const yProj = (price) => paddingTop + plotHeight * (1 - (price - minPrice) / priceRange);

    // Gridlines + Y-axis price labels
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const p = minPrice + (i / 4) * priceRange;
      const y = yProj(p);
      ctx.beginPath();
      ctx.moveTo(paddingLeft, y);
      ctx.lineTo(paddingLeft + plotWidth, y);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('₹' + p.toFixed(2), paddingLeft + plotWidth + 6, y + 3);
    }

    // Determine whether candles span more than 1 day to format X-axis labels cleanly
    const firstTs = new Date(visible[0].time).getTime();
    const lastTs = new Date(visible[visible.length - 1].time).getTime();
    const isMultiDay = Number.isFinite(firstTs) && Number.isFinite(lastTs) && (lastTs - firstTs) > 20 * 60 * 60 * 1000;
    const formatAxisTime = (iso) => {
      const d = new Date(iso);
      return isMultiDay
        ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
        : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    };

    // X-axis time labels
    const step = Math.max(1, Math.floor(visible.length / 5));
    for (let i = 0; i < visible.length; i += step) {
      const x = xProj(i);
      ctx.beginPath();
      ctx.moveTo(x, paddingTop);
      ctx.lineTo(x, paddingTop + plotHeight);
      ctx.stroke();

      const timeStr = formatAxisTime(visible[i].time);
      ctx.fillStyle = '#64748b';
      ctx.font = '8px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(timeStr, x, paddingTop + plotHeight + 13);
    }

    // Volume histogram
    const maxVolume = Math.max(...visible.map((c) => c.volume || 0)) || 1;
    visible.forEach((c, idx) => {
      const isUp = c.close >= c.open;
      const x = xProj(idx);
      const w = Math.max(1.5, (plotWidth / visible.length) * 0.6);
      const volHeight = ((c.volume || 0) / maxVolume) * (plotHeight * 0.16);
      const y = paddingTop + plotHeight - volHeight;
      ctx.fillStyle = isUp ? 'rgba(0, 227, 138, 0.14)' : 'rgba(255, 59, 92, 0.14)';
      ctx.fillRect(x - w / 2, y, w, volHeight);
    });

    // Compute indicators on full history so zoomed slices stay accurate
    const allCloses = candles.map((c) => c.close);
    const drawOverlayLine = (fullSeries, stroke) => {
      const sliced = fullSeries.slice(safeStart, safeEnd);
      ctx.beginPath();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      let started = false;
      sliced.forEach((val, idx) => {
        if (val === null || val === undefined) return;
        const x = xProj(idx);
        const y = yProj(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      if (started) ctx.stroke();
    };

    if (showEma9) drawOverlayLine(computeEMA(allCloses, 9), 'rgba(167, 139, 250, 0.85)');
    if (showSma20) drawOverlayLine(computeSMA(allCloses, 20), 'rgba(251, 191, 36, 0.85)');
    if (showBb20) {
      const bands = computeBollingerBands(allCloses, 20, 2);
      drawOverlayLine(bands.upper, 'rgba(56, 189, 248, 0.55)');
      drawOverlayLine(bands.lower, 'rgba(56, 189, 248, 0.55)');
    }

    // Price series
    if (chartMode === 'CANDLESTICK') {
      visible.forEach((c, idx) => {
        const isUp = c.close >= c.open;
        const x = xProj(idx);
        const yOpen = yProj(c.open);
        const yClose = yProj(c.close);
        const yHigh = yProj(c.high);
        const yLow = yProj(c.low);
        const color = isUp ? '#00e38a' : '#ff3b5c';
        const bodyWidth = Math.max(2, (plotWidth / visible.length) * 0.7);

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.stroke();

        ctx.fillStyle = color;
        const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillRect(x - bodyWidth / 2, Math.min(yOpen, yClose), bodyWidth, bodyHeight);
      });
    } else if (chartMode === 'AREA') {
      ctx.beginPath();
      ctx.moveTo(xProj(0), yProj(visible[0].close));
      for (let i = 1; i < visible.length; i += 1) {
        ctx.lineTo(xProj(i), yProj(visible[i].close));
      }
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.lineTo(xProj(visible.length - 1), paddingTop + plotHeight);
      ctx.lineTo(xProj(0), paddingTop + plotHeight);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, paddingTop, 0, paddingTop + plotHeight);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0.25)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = grad;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(xProj(0), yProj(visible[0].close));
      for (let i = 1; i < visible.length; i += 1) {
        ctx.lineTo(xProj(i), yProj(visible[i].close));
      }
      ctx.strokeStyle = '#7c5cfc';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Latest price dashed reference line
    const lastCandle = visible[visible.length - 1];
    const lastY = yProj(lastCandle.close);
    ctx.strokeStyle = lastCandle.close >= lastCandle.open ? 'rgba(0, 227, 138, 0.4)' : 'rgba(255, 59, 92, 0.4)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(paddingLeft, lastY);
    ctx.lineTo(paddingLeft + plotWidth, lastY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Optional BUY/SELL execution fill markers on nearest matching candle
    if (Array.isArray(tradeMarkers) && tradeMarkers.length > 0) {
      tradeMarkers.forEach((marker) => {
        const mTs = new Date(marker.time).getTime();
        if (!Number.isFinite(mTs)) return;
        let bestIdx = -1;
        let bestDiff = Infinity;
        visible.forEach((c, idx) => {
          const diff = Math.abs(new Date(c.time).getTime() - mTs);
          if (diff < bestDiff) { bestDiff = diff; bestIdx = idx; }
        });
        if (bestIdx < 0) return;
        const isBuy = String(marker.type || '').toUpperCase() === 'BUY';
        const mx = xProj(bestIdx);
        const mc = visible[bestIdx];
        const my = isBuy ? yProj(mc.low) + 12 : yProj(mc.high) - 12;
        ctx.fillStyle = isBuy ? '#10b981' : '#f43f5e';
        ctx.beginPath();
        if (isBuy) {
          ctx.moveTo(mx, my - 5);
          ctx.lineTo(mx - 4.5, my + 3);
          ctx.lineTo(mx + 4.5, my + 3);
        } else {
          ctx.moveTo(mx, my + 5);
          ctx.lineTo(mx - 4.5, my - 3);
          ctx.lineTo(mx + 4.5, my - 3);
        }
        ctx.closePath();
        ctx.fill();
      });
    }

    // Crosshair + hover badge
    const hoverIdx = Math.round(((mousePos.x - paddingLeft) / plotWidth) * Math.max(1, visible.length - 1));
    if (isMouseOver && !dragRef.current.active && hoverIdx >= 0 && hoverIdx < visible.length) {
      const hoverCandle = visible[hoverIdx];
      const x = xProj(hoverIdx);
      const y = yProj(hoverCandle.close);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, paddingTop);
      ctx.lineTo(x, paddingTop + plotHeight);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(paddingLeft, y);
      ctx.lineTo(paddingLeft + plotWidth, y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#05070d';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(paddingLeft + plotWidth + 2, y - 8, 64, 16);
      ctx.fillStyle = '#05070d';
      ctx.font = 'bold 8.5px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('₹' + hoverCandle.close.toFixed(2), paddingLeft + plotWidth + 5, y + 3);

      const timeStr = formatAxisTime(hoverCandle.time);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x - 24, paddingTop + plotHeight + 13, 48, 13);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 8px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(timeStr, x, paddingTop + plotHeight + 22);
    }
  }, [candles, chartMode, mousePos, isMouseOver, showSma20, showEma9, showBb20, safeStart, safeEnd, sizeTick, tradeMarkers]);

  const zoomBy = (deltaFactor) => {
    if (total <= 12) return;
    setViewWindow((prev) => {
      const currCount = prev.count > 0 ? prev.count : total;
      const nextCount = Math.min(total, Math.max(12, Math.round(currCount * deltaFactor)));
      const endIdx = Math.min(total, Math.max(nextCount, prev.endIdx || total));
      return { count: nextCount, endIdx };
    });
  };

  const resetZoom = () => setViewWindow({ count: total, endIdx: total });

  const updateHoverAtPoint = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas || !total) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    setMousePos({ x, y });
    setIsMouseOver(true);

    const visible = candles.slice(safeStart, safeEnd);
    const paddingLeft = 15;
    const paddingRight = 68;
    const plotWidth = Math.max(1, rect.width - paddingLeft - paddingRight);
    const hoverIdx = Math.round(((x - paddingLeft) / plotWidth) * Math.max(1, visible.length - 1));
    if (setHoveredCandle) {
      setHoveredCandle(hoverIdx >= 0 && hoverIdx < visible.length ? visible[hoverIdx] : null);
    }
  };

  const handleWheel = (e) => {
    if (total <= 12) return;
    e.preventDefault();
    zoomBy(e.deltaY > 0 ? 1.18 : 0.84);
  };

  const handleMouseDown = (e) => {
    if (total <= 12) return;
    dragRef.current = { active: true, startX: e.clientX, startEndIdx: safeEnd };
  };

  const handleMouseMove = (e) => {
    if (dragRef.current.active) {
      const canvas = canvasRef.current;
      if (canvas) {
        const plotWidth = Math.max(1, canvas.getBoundingClientRect().width - 83);
        const dx = e.clientX - dragRef.current.startX;
        const candlesDelta = Math.round((-dx / plotWidth) * visibleCount);
        const nextEnd = Math.min(total, Math.max(visibleCount, dragRef.current.startEndIdx + candlesDelta));
        setViewWindow({ count: visibleCount, endIdx: nextEnd });
      }
      return;
    }
    updateHoverAtPoint(e.clientX, e.clientY);
  };

  const endDrag = () => {
    dragRef.current.active = false;
  };

  const handleMouseLeave = () => {
    dragRef.current.active = false;
    setIsMouseOver(false);
    if (setHoveredCandle) setHoveredCandle(null);
  };

  return (
    <div ref={containerRef} className="flex-1 w-full h-full relative select-none">
      {total > 12 && (
        <div className="absolute top-2 right-20 z-10 flex items-center gap-1 bg-[#0b0e14]/80 border border-slate-800 rounded-md p-0.5 backdrop-blur-sm">
          <button
            type="button"
            title="Zoom in"
            onClick={() => zoomBy(0.75)}
            className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          <button
            type="button"
            title="Zoom out"
            onClick={() => zoomBy(1.3)}
            className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          {isZoomed && (
            <button
              type="button"
              title="Reset zoom"
              onClick={resetZoom}
              className="p-1 text-cyan-400 hover:text-white rounded hover:bg-slate-800"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseUp={endDrag}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onDoubleClick={resetZoom}
        onTouchStart={(e) => e.touches?.[0] && updateHoverAtPoint(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => e.touches?.[0] && updateHoverAtPoint(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleMouseLeave}
        className="w-full h-full cursor-crosshair block touch-none"
      />
    </div>
  );
}
