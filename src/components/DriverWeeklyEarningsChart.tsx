import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Award, TrendingUp } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { formatMoney } from '../lib/pricing.ts';
import { CountryConfig, RideRecord } from '../types/domain.ts';

interface DriverWeeklyEarningsChartProps {
  completedTrips: RideRecord[];
  country: CountryConfig;
}

interface DailyPoint {
  dateKey: string;
  dayLabel: string;
  fullDateLabel: string;
  trips: number;
  baseRevenueUsd: number;
  bonusAndTipsUsd: number;
  totalUsd: number;
  cumulativeBonusUsd: number;
  cumulativeTotalUsd: number;
}

export function DriverWeeklyEarningsChart({
  completedTrips,
  country,
}: DriverWeeklyEarningsChartProps) {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [chartWidth, setChartWidth] = useState(560);
  const [viewMode, setViewMode] = useState<'daily' | 'cumulative'>('daily');
  const [hovered, setHovered] = useState<{ point: DailyPoint; x: number; y: number } | null>(null);

  // Measure container width responsively with ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.max(280, Math.floor(el.getBoundingClientRect().width));
      setChartWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Build 7-day rolling dataset from completed trips + bonus streak accumulation
  const weeklyData = useMemo<DailyPoint[]>(() => {
    const toLocalDateKey = (dt: Date) =>
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days: Array<{
      dateKey: string;
      dayLabel: string;
      fullDateLabel: string;
      trips: number;
      baseRevenueUsd: number;
      bonusAndTipsUsd: number;
    }> = [];

    const byKey = new Map<string, (typeof days)[number]>();
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const dateKey = toLocalDateKey(d);
      const dayLabel =
        offset === 0
          ? 'Today'
          : d.toLocaleDateString('en-US', { weekday: 'short' });
      const fullDateLabel = d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      const entry = {
        dateKey,
        dayLabel,
        fullDateLabel,
        trips: 0,
        baseRevenueUsd: 0,
        bonusAndTipsUsd: 0,
      };
      days.push(entry);
      byKey.set(dateKey, entry);
    }

    for (const trip of completedTrips) {
      const rawDate = trip.completedAt || trip.createdAt;
      if (!rawDate) continue;
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDateKey(d);
      const bucket = byKey.get(key);
      if (!bucket) continue;

      const tip = Math.max(0, Number(trip.tipUsd || 0));
      const baseNet = Math.max(0, Number(trip.driverEarningsUsd || 0) - tip);
      bucket.trips += 1;
      bucket.baseRevenueUsd += baseNet;
      bucket.bonusAndTipsUsd += tip;
    }

    // Add daily peak/streak bonus ($3 USD bonus per day with 2+ trips, $1.50 for 1st completed trip)
    let runningBonus = 0;
    let runningTotal = 0;

    return days.map((d) => {
      const streakBonus = d.trips >= 3 ? 6.0 : d.trips === 2 ? 3.5 : d.trips === 1 ? 1.5 : 0;
      const base = Math.round(d.baseRevenueUsd * 100) / 100;
      const bonus = Math.round((d.bonusAndTipsUsd + streakBonus) * 100) / 100;
      const total = Math.round((base + bonus) * 100) / 100;
      runningBonus = Math.round((runningBonus + bonus) * 100) / 100;
      runningTotal = Math.round((runningTotal + total) * 100) / 100;
      return {
        dateKey: d.dateKey,
        dayLabel: d.dayLabel,
        fullDateLabel: d.fullDateLabel,
        trips: d.trips,
        baseRevenueUsd: base,
        bonusAndTipsUsd: bonus,
        totalUsd: total,
        cumulativeBonusUsd: runningBonus,
        cumulativeTotalUsd: runningTotal,
      };
    });
  }, [completedTrips]);

  const weeklyTotals = useMemo(() => {
    const totalRevenue = weeklyData.reduce((s, d) => s + d.totalUsd, 0);
    const totalBase = weeklyData.reduce((s, d) => s + d.baseRevenueUsd, 0);
    const totalBonus = weeklyData.reduce((s, d) => s + d.bonusAndTipsUsd, 0);
    const totalTrips = weeklyData.reduce((s, d) => s + d.trips, 0);
    return {
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalBase: Math.round(totalBase * 100) / 100,
      totalBonus: Math.round(totalBonus * 100) / 100,
      totalTrips,
      dailyAvg: Math.round((totalRevenue / 7) * 100) / 100,
    };
  }, [weeklyData]);

  // Render D3 SVG chart
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const height = 248;
    const margin = { top: 20, right: 20, bottom: 34, left: 48 };
    const innerWidth = Math.max(180, chartWidth - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${chartWidth} ${height}`);

    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? '#1e293b' : '#e2e8f0';
    const baseColor = isDark ? '#14b8a6' : '#0d9488';
    const bonusColor = isDark ? '#fbbf24' : '#f59e0b';
    const lineColor = isDark ? '#38bdf8' : '#0f172a';

    const defs = svg.append('defs');
    const areaGrad = defs
      .append('linearGradient')
      .attr('id', 'driver-earnings-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    areaGrad
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', isDark ? '#38bdf8' : '#0d9488')
      .attr('stop-opacity', 0.24);
    areaGrad
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', isDark ? '#38bdf8' : '#0d9488')
      .attr('stop-opacity', 0.01);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xBand = d3
      .scaleBand<string>()
      .domain(weeklyData.map((d) => d.dayLabel))
      .range([0, innerWidth])
      .padding(0.32);

    const maxVal =
      viewMode === 'daily'
        ? Math.max(20, d3.max(weeklyData, (d) => d.totalUsd) || 0)
        : Math.max(25, d3.max(weeklyData, (d) => d.cumulativeTotalUsd) || 0);

    const yScale = d3
      .scaleLinear()
      .domain([0, Math.ceil(maxVal * 1.18)])
      .nice()
      .range([innerHeight, 0]);

    // Horizontal gridlines
    g.append('g')
      .attr('class', 'grid-lines')
      .call(
        d3
          .axisLeft(yScale)
          .ticks(4)
          .tickSize(-innerWidth)
          .tickFormat(() => '')
      )
      .call((sel) => sel.select('.domain').remove())
      .call((sel) =>
        sel
          .selectAll('line')
          .attr('stroke', gridColor)
          .attr('stroke-dasharray', '3,3')
      );

    // Y Axis
    g.append('g')
      .call(
        d3
          .axisLeft(yScale)
          .ticks(4)
          .tickFormat((d) => `$${Number(d).toFixed(0)}`)
      )
      .call((sel) => sel.select('.domain').remove())
      .call((sel) => sel.selectAll('line').remove())
      .call((sel) =>
        sel
          .selectAll('text')
          .attr('fill', textColor)
          .attr('font-size', '11px')
          .attr('font-family', 'JetBrains Mono, monospace')
      );

    // X Axis
    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(d3.axisBottom(xBand).tickSize(0))
      .call((sel) => sel.select('.domain').attr('stroke', gridColor))
      .call((sel) =>
        sel
          .selectAll('text')
          .attr('fill', textColor)
          .attr('font-size', '11px')
          .attr('dy', '1.15em')
      );

    if (viewMode === 'daily') {
      // Stacked Bars: Base Ride Revenue + Bonus & Tips
      const barGroup = g.selectAll('.day-bar-group').data(weeklyData).join('g').attr('class', 'day-bar-group');

      // Base fare revenue bars
      barGroup
        .append('rect')
        .attr('x', (d) => xBand(d.dayLabel) ?? 0)
        .attr('y', (d) => yScale(d.baseRevenueUsd))
        .attr('width', xBand.bandwidth())
        .attr('height', (d) => Math.max(0, innerHeight - yScale(d.baseRevenueUsd)))
        .attr('rx', 4)
        .attr('fill', baseColor)
        .attr('fill-opacity', 0.9);

      // Stacked bonus + tips bars
      barGroup
        .append('rect')
        .attr('x', (d) => xBand(d.dayLabel) ?? 0)
        .attr('y', (d) => yScale(d.baseRevenueUsd + d.bonusAndTipsUsd))
        .attr('width', xBand.bandwidth())
        .attr('height', (d) =>
          Math.max(0, yScale(d.baseRevenueUsd) - yScale(d.baseRevenueUsd + d.bonusAndTipsUsd))
        )
        .attr('rx', 4)
        .attr('fill', bonusColor)
        .attr('fill-opacity', 0.95);

      // Smooth daily revenue trend line
      const trendLine = d3
        .line<DailyPoint>()
        .x((d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .y((d) => yScale(d.totalUsd))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(weeklyData)
        .attr('fill', 'none')
        .attr('stroke', lineColor)
        .attr('stroke-width', 2)
        .attr('stroke-opacity', 0.85)
        .attr('d', trendLine);

      // Data nodes along trend line
      g.selectAll('.trend-dot')
        .data(weeklyData)
        .join('circle')
        .attr('class', 'trend-dot')
        .attr('cx', (d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .attr('cy', (d) => yScale(d.totalUsd))
        .attr('r', 3.6)
        .attr('fill', isDark ? '#0f172a' : '#ffffff')
        .attr('stroke', lineColor)
        .attr('stroke-width', 2);
    } else {
      // Cumulative Weekly Revenue & Bonus Accumulation Area + Dual Lines
      const totalArea = d3
        .area<DailyPoint>()
        .x((d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .y0(innerHeight)
        .y1((d) => yScale(d.cumulativeTotalUsd))
        .curve(d3.curveMonotoneX);

      const totalLine = d3
        .line<DailyPoint>()
        .x((d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .y((d) => yScale(d.cumulativeTotalUsd))
        .curve(d3.curveMonotoneX);

      const bonusLine = d3
        .line<DailyPoint>()
        .x((d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .y((d) => yScale(d.cumulativeBonusUsd))
        .curve(d3.curveMonotoneX);

      g.append('path').datum(weeklyData).attr('fill', 'url(#driver-earnings-area-grad)').attr('d', totalArea);
      g.append('path')
        .datum(weeklyData)
        .attr('fill', 'none')
        .attr('stroke', baseColor)
        .attr('stroke-width', 2.5)
        .attr('d', totalLine);

      g.append('path')
        .datum(weeklyData)
        .attr('fill', 'none')
        .attr('stroke', bonusColor)
        .attr('stroke-width', 2.2)
        .attr('stroke-dasharray', '5,3')
        .attr('d', bonusLine);

      g.selectAll('.cum-total-dot')
        .data(weeklyData)
        .join('circle')
        .attr('cx', (d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .attr('cy', (d) => yScale(d.cumulativeTotalUsd))
        .attr('r', 4)
        .attr('fill', baseColor)
        .attr('stroke', isDark ? '#0f172a' : '#ffffff')
        .attr('stroke-width', 1.8);

      g.selectAll('.cum-bonus-dot')
        .data(weeklyData)
        .join('circle')
        .attr('cx', (d) => (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2)
        .attr('cy', (d) => yScale(d.cumulativeBonusUsd))
        .attr('r', 3.5)
        .attr('fill', bonusColor)
        .attr('stroke', isDark ? '#0f172a' : '#ffffff')
        .attr('stroke-width', 1.5);
    }

    // Full-column transparent hover zones for responsive tooltips
    g.selectAll('.hover-zone')
      .data(weeklyData)
      .join('rect')
      .attr('class', 'hover-zone')
      .attr('x', (d) => (xBand(d.dayLabel) ?? 0) - xBand.step() * 0.14)
      .attr('y', 0)
      .attr('width', xBand.step())
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mouseenter', (_event, d) => {
        const cx = margin.left + (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2;
        const cy =
          margin.top +
          yScale(viewMode === 'daily' ? d.totalUsd : d.cumulativeTotalUsd);
        setHovered({ point: d, x: cx, y: cy });
      })
      .on('mouseleave', () => setHovered(null))
      .on('click', (_event, d) => {
        const cx = margin.left + (xBand(d.dayLabel) ?? 0) + xBand.bandwidth() / 2;
        const cy =
          margin.top +
          yScale(viewMode === 'daily' ? d.totalUsd : d.cumulativeTotalUsd);
        setHovered({ point: d, x: cx, y: cy });
      });
  }, [weeklyData, chartWidth, isDark, viewMode]);

  return (
    <div className="p-5 modern-card rounded-2xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-950">
              Weekly Earnings &amp; Bonus Accumulation (7-Day D3 Trend)
            </h3>
            <p className="text-xs text-slate-500">
              Daily ride revenue, passenger tips, and streak completion bonuses ({country.currencyCode})
            </p>
          </div>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              viewMode === 'daily'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Bars
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cumulative')}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              viewMode === 'cumulative'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cumulative Growth
          </button>
        </div>
      </div>

      {/* Weekly KPI Mini-Row */}
      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[11px] text-slate-500">7-Day Total</p>
          <p className="font-mono font-bold text-sm text-slate-950 tabular-nums mt-0.5">
            ${weeklyTotals.totalRevenue.toFixed(2)}
          </p>
          <p className="text-[10px] font-mono text-slate-500">
            {formatMoney(
              weeklyTotals.totalRevenue,
              country.currencyCode,
              country.currencySymbol,
              country.exchangeRateToUsd
            )}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
          <p className="text-[11px] text-amber-900 flex items-center gap-1">
            <Award className="w-3 h-3" />
            <span>Bonuses &amp; Tips</span>
          </p>
          <p className="font-mono font-bold text-sm text-amber-950 tabular-nums mt-0.5">
            +${weeklyTotals.totalBonus.toFixed(2)}
          </p>
          <p className="text-[10px] font-mono text-amber-900/80">
            {weeklyTotals.totalTrips} trips this week
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[11px] text-slate-500">Daily Average</p>
          <p className="font-mono font-bold text-sm text-slate-950 tabular-nums mt-0.5">
            ${weeklyTotals.dailyAvg.toFixed(2)}
          </p>
          <p className="text-[10px] text-slate-500">Base + streak bonus</p>
        </div>
      </div>

      {/* D3 Responsive SVG Chart Container */}
      <div ref={containerRef} className="relative w-full">
        <svg
          ref={svgRef}
          className="w-full h-[248px] block overflow-visible"
          role="img"
          aria-label="Weekly driver earnings and bonus accumulation chart"
        />

        {hovered && (
          <div
            className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-slate-950 text-white text-[11px] shadow-lg border border-slate-700 min-w-[165px]"
            style={{
              left: `${Math.min(Math.max(hovered.x - 82, 8), Math.max(8, chartWidth - 178))}px`,
              top: `${Math.max(4, hovered.y - 86)}px`,
            }}
          >
            <p className="font-bold text-teal-300">
              {hovered.point.fullDateLabel} · {hovered.point.trips} trip{hovered.point.trips === 1 ? '' : 's'}
            </p>
            <div className="mt-1 space-y-0.5 font-mono tabular-nums">
              <p className="flex justify-between gap-3">
                <span className="text-slate-300">Base Fares:</span>
                <span>${hovered.point.baseRevenueUsd.toFixed(2)}</span>
              </p>
              <p className="flex justify-between gap-3 text-amber-300">
                <span>Bonus &amp; Tips:</span>
                <span>+${hovered.point.bonusAndTipsUsd.toFixed(2)}</span>
              </p>
              <p className="flex justify-between gap-3 pt-0.5 border-t border-slate-800 font-bold">
                <span>{viewMode === 'daily' ? 'Day Total:' : 'Week Cumulative:'}</span>
                <span>
                  $
                  {(viewMode === 'daily'
                    ? hovered.point.totalUsd
                    : hovered.point.cumulativeTotalUsd
                  ).toFixed(2)}
                </span>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-teal-600 inline-block" />
            <span>Base Ride Revenue</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
            <span>Bonuses &amp; Tips</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-slate-900 dark:bg-sky-400 inline-block" />
            <span>{viewMode === 'daily' ? 'Revenue Trend' : 'Cumulative Total'}</span>
          </span>
        </div>
        <span className="text-[10px]">Hover or tap any day for full breakdown</span>
      </div>
    </div>
  );
}
