'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3, Flame, MessageCircle, PhoneCall, TrendingUp, Users } from 'lucide-react';
import type { DailyRecord, DailyState } from '@/lib/daily-tracker';

type RangeMode = '7' | '14' | '30' | 'all';
type ChartStyle = 'bar' | 'line';

interface SocialDayPoint {
  id: string;
  dateKey: string;
  dayLabel: string;
  talkedCount: number;
  talkedDone: boolean;
  calledDone: boolean;
  isLiveToday: boolean;
}

interface SocialConnectionsInsightsCardProps {
  records: DailyRecord[];
  dailyState: DailyState;
}

function topRoundedBarPath(x: number, y: number, w: number, h: number, radius: number): string {
  if (h <= 0 || w <= 0) return '';
  const r = Math.max(0, Math.min(radius, w / 2, h));
  if (r <= 0.5) {
    return `M ${x.toFixed(1)} ${(y + h).toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${(y + h).toFixed(1)} Z`;
  }
  return [
    `M ${x.toFixed(1)} ${(y + h).toFixed(1)}`,
    `L ${x.toFixed(1)} ${(y + r).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}`,
    `L ${(x + w - r).toFixed(1)} ${y.toFixed(1)}`,
    `Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)}`,
    `L ${(x + w).toFixed(1)} ${(y + h).toFixed(1)}`,
    'Z',
  ].join(' ');
}

export function SocialConnectionsInsightsCard({
  records,
  dailyState,
}: SocialConnectionsInsightsCardProps) {
  const [range, setRange] = useState<RangeMode>('14');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('bar');
  const [includeToday, setIncludeToday] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const allPoints = useMemo<SocialDayPoint[]>(() => {
    const sorted = [...records].sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.archivedAtMs - b.archivedAtMs;
    });

    const mapped: SocialDayPoint[] = sorted.map((rec) => {
      const talkedDone = Boolean(rec.friendsTalkedDone);
      const rawCount =
        typeof rec.friendsTalkedCount === 'number' && Number.isFinite(rec.friendsTalkedCount)
          ? Math.max(0, Math.round(rec.friendsTalkedCount))
          : talkedDone
          ? 5
          : 0;
      return {
        id: rec.id,
        dateKey: rec.dateKey,
        dayLabel: rec.dayLabel,
        talkedCount: Math.max(rawCount, talkedDone ? 5 : 0),
        talkedDone,
        calledDone: Boolean(rec.friendsCalledDone),
        isLiveToday: false,
      };
    });

    if (includeToday) {
      const liveTalked = dailyState.socialConnections?.talkedFiveFriends;
      const liveCalled = dailyState.socialConnections?.calledFriend;
      const talkedDone = Boolean(liveTalked?.completed);
      const rawCount =
        typeof liveTalked?.count === 'number' && Number.isFinite(liveTalked.count)
          ? Math.max(0, Math.round(liveTalked.count))
          : talkedDone
          ? 5
          : 0;
      mapped.push({
        id: '__live_today_social__',
        dateKey: dailyState.dateKey,
        dayLabel: `${dailyState.dayLabel} (Today)`,
        talkedCount: Math.max(rawCount, talkedDone ? 5 : 0),
        talkedDone,
        calledDone: Boolean(liveCalled?.completed),
        isLiveToday: true,
      });
    }

    return mapped;
  }, [records, dailyState, includeToday]);

  const visiblePoints = useMemo(() => {
    if (range === 'all') return allPoints;
    const limit = Number(range);
    const archivedOnly = allPoints.filter((p) => !p.isLiveToday);
    const todayPt = allPoints.find((p) => p.isLiveToday);
    const sliced = archivedOnly.slice(-limit);
    return todayPt ? [...sliced, todayPt] : sliced;
  }, [allPoints, range]);

  const stats = useMemo(() => {
    const total = visiblePoints.length;
    if (total === 0) {
      return {
        talkedDays: 0,
        calledDays: 0,
        bothDays: 0,
        talkedRate: 0,
        calledRate: 0,
        avgFriends: 0,
        streak: 0,
      };
    }
    const talkedDays = visiblePoints.filter((p) => p.talkedDone).length;
    const calledDays = visiblePoints.filter((p) => p.calledDone).length;
    const bothDays = visiblePoints.filter((p) => p.talkedDone && p.calledDone).length;
    const totalFriends = visiblePoints.reduce((acc, p) => acc + p.talkedCount, 0);

    // Current consecutive streak where user either talked to 5+ friends OR called a friend
    let streak = 0;
    for (let i = allPoints.length - 1; i >= 0; i--) {
      if (allPoints[i].talkedDone || allPoints[i].calledDone) {
        streak++;
      } else if (i === allPoints.length - 1 && allPoints[i].isLiveToday) {
        // Don't break streak if today hasn't finished yet
        continue;
      } else {
        break;
      }
    }

    return {
      talkedDays,
      calledDays,
      bothDays,
      talkedRate: Math.round((talkedDays / total) * 100),
      calledRate: Math.round((calledDays / total) * 100),
      avgFriends: Math.round((totalFriends / total) * 10) / 10,
      streak,
    };
  }, [visiblePoints, allPoints]);

  const selectedPoint =
    visiblePoints.find((p) => p.id === selectedId) ??
    (visiblePoints.length > 0 ? visiblePoints[visiblePoints.length - 1] : null);

  // Chart layout constants
  const width = 880;
  const height = 228;
  const padLeft = 36;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baseLineY = padTop + plotH;

  const maxCount = useMemo(() => {
    const peak = visiblePoints.reduce((m, p) => Math.max(m, p.talkedCount), 0);
    return Math.max(5, Math.ceil(peak));
  }, [visiblePoints]);

  const yTarget5 = baseLineY - (5 / maxCount) * plotH;

  return (
    <section
      aria-labelledby="social-insights-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="social-insights-heading"
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Friends Connections
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Calling &amp; messaging consistency · Messaged count (target 5+) &amp; voice calls
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Chart shape"
            className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#13182B]"
          >
            <button
              type="button"
              onClick={() => setChartStyle('bar')}
              aria-pressed={chartStyle === 'bar'}
              title="Show as bars"
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                chartStyle === 'bar'
                  ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3 h-3" aria-hidden="true" />
              <span>Bars</span>
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('line')}
              aria-pressed={chartStyle === 'line'}
              title="Show as points"
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                chartStyle === 'line'
                  ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3 h-3" aria-hidden="true" />
              <span>Points</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIncludeToday((prev) => !prev)}
            aria-pressed={includeToday}
            className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
              includeToday
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#13182B] text-slate-500 dark:text-slate-400'
            }`}
          >
            {includeToday ? 'Today: On' : 'Today: Off'}
          </button>

          <label htmlFor="social-range-select" className="sr-only">
            Date range
          </label>
          <select
            id="social-range-select"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeMode)}
            className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-sky-500"
          >
            <option value="7">7 Days</option>
            <option value="14">14 Days</option>
            <option value="30">30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>

      {/* KPI Tiles */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400">
              <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Messaged 5+
            </span>
            <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-800 dark:text-sky-300 tabular-nums">
              {stats.talkedDays}/{visiblePoints.length}d
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {stats.talkedRate}%
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            Avg {stats.avgFriends} friends / day
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Called a Friend
            </span>
            <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 tabular-nums">
              {stats.calledDays}/{visiblePoints.length}d
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {stats.calledRate}%
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            Both done on {stats.bothDays} {stats.bothDays === 1 ? 'day' : 'days'}
          </p>
        </div>

        <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
              <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Social Streak
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {stats.streak}d
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            Consecutive active days
          </p>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-3.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-medium">
          <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" aria-hidden="true" />
          Friends Messaged (count)
        </span>
        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
          Called a Friend
        </span>
        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
          <span className="w-3 border-t border-dashed border-sky-400/80" aria-hidden="true" />
          5+ target
        </span>
      </div>

      {visiblePoints.length === 0 ? (
        <div className="mt-4 py-8 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center px-4 text-xs text-slate-500 dark:text-slate-400">
          No days recorded yet. Check off Friends Talked or Friends Called to start tracking.
        </div>
      ) : (
        <>
          <div className="mt-2 w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`Friends talking and calling chart across ${visiblePoints.length} days`}
              className="w-full h-auto block select-none"
            >
              <defs>
                <linearGradient id="ruvoSocialTalkGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="1" />
                  <stop offset="100%" stopColor="#0284C7" stopOpacity="0.68" />
                </linearGradient>
                <linearGradient id="ruvoSocialTalkMetGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" stopOpacity="1" />
                  <stop offset="100%" stopColor="#059669" stopOpacity="0.72" />
                </linearGradient>
                <linearGradient id="ruvoSocialAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Baseline & 5+ target line */}
              <line
                x1={padLeft}
                y1={baseLineY}
                x2={width - padRight}
                y2={baseLineY}
                className="stroke-slate-300 dark:stroke-slate-600/70"
                strokeWidth="1.25"
              />
              <line
                x1={padLeft}
                y1={yTarget5}
                x2={width - padRight}
                y2={yTarget5}
                stroke="#38BDF8"
                strokeOpacity="0.45"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={yTarget5 + 3}
                textAnchor="end"
                className="fill-sky-500 dark:fill-sky-400 text-[10px] font-mono"
              >
                5
              </text>
              <text
                x={padLeft - 8}
                y={baseLineY + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
              >
                0
              </text>

              {chartStyle === 'line' && visiblePoints.length >= 2 && (() => {
                const slotW = plotW / Math.max(1, visiblePoints.length);
                const coords = visiblePoints.map((pt, idx) => ({
                  x: padLeft + (idx + 0.5) * slotW,
                  y: baseLineY - (pt.talkedCount / maxCount) * plotH,
                }));
                const linePath = coords
                  .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                  .join(' ');
                const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`;
                return (
                  <g aria-hidden="true">
                    <path d={areaPath} fill="url(#ruvoSocialAreaGrad)" />
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })()}

              {visiblePoints.map((pt, idx) => {
                const slotW = plotW / Math.max(1, visiblePoints.length);
                const cx = padLeft + (idx + 0.5) * slotW;
                const barW = Math.min(28, Math.max(8, slotW * 0.52));
                const barH = pt.talkedCount > 0 ? Math.max(4, (pt.talkedCount / maxCount) * plotH) : 0;
                const barX = cx - barW / 2;
                const barY = baseLineY - barH;
                const pointY = baseLineY - (pt.talkedCount / maxCount) * plotH;
                const isSelected = selectedPoint?.id === pt.id;
                const showDate =
                  visiblePoints.length <= 10 ||
                  idx === 0 ||
                  idx === visiblePoints.length - 1 ||
                  idx % Math.ceil(visiblePoints.length / 7) === 0;
                const label = pt.isLiveToday ? 'Today' : pt.dateKey.slice(5);

                return (
                  <g
                    key={pt.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setSelectedId(pt.id)}
                    onClick={() => setSelectedId(pt.id)}
                  >
                    {/* Track rail (bar mode only) */}
                    {chartStyle === 'bar' && (
                      <path
                        d={topRoundedBarPath(barX, padTop, barW, plotH, Math.min(6, barW / 2.5))}
                        className="fill-slate-200/40 dark:fill-white/[0.03]"
                      />
                    )}

                    {/* Subtle vertical guide in points mode for selected day */}
                    {chartStyle === 'line' && isSelected && (
                      <line
                        x1={cx}
                        y1={padTop}
                        x2={cx}
                        y2={baseLineY}
                        stroke="#38BDF8"
                        strokeOpacity="0.25"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                    )}

                    {/* Invisible hit area */}
                    <rect
                      x={cx - slotW / 2}
                      y={padTop - 10}
                      width={slotW}
                      height={plotH + 34}
                      fill="transparent"
                    />

                    {/* Friends Messaged bar or point */}
                    {chartStyle === 'bar' ? (
                      barH > 0 && (
                        <path
                          d={topRoundedBarPath(
                            barX,
                            barY,
                            barW,
                            barH,
                            Math.min(6, barW / 2.5, barH / 2)
                          )}
                          fill={
                            pt.talkedDone
                              ? 'url(#ruvoSocialTalkMetGrad)'
                              : 'url(#ruvoSocialTalkGrad)'
                          }
                          fillOpacity={isSelected ? 1 : 0.85}
                          stroke={isSelected ? '#BAE6FD' : 'rgba(255,255,255,0.08)'}
                          strokeWidth={isSelected ? 1.5 : 0.6}
                        />
                      )
                    ) : (
                      <g>
                        {isSelected && (
                          <circle
                            cx={cx}
                            cy={pointY}
                            r={10}
                            fill={pt.talkedDone ? '#34D399' : '#38BDF8'}
                            fillOpacity="0.18"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={pointY}
                          r={isSelected ? 6 : 4.6}
                          fill={pt.talkedDone ? '#10B981' : '#38BDF8'}
                          className="stroke-white dark:stroke-[#0D111E]"
                          strokeWidth={isSelected ? 2 : 1.5}
                        />
                      </g>
                    )}

                    {/* Voice call indicator dot above track */}
                    <circle
                      cx={cx}
                      cy={padTop - 12}
                      r={isSelected ? 5.2 : 4.2}
                      fill={pt.calledDone ? '#10B981' : 'transparent'}
                      className={
                        pt.calledDone
                          ? 'stroke-white dark:stroke-[#0D111E]'
                          : 'stroke-slate-300 dark:stroke-slate-700'
                      }
                      strokeWidth={pt.calledDone ? 1.4 : 1.2}
                    />

                    {showDate && (
                      <text
                        x={cx}
                        y={height - 10}
                        textAnchor="middle"
                        className={`text-[10px] font-mono ${
                          pt.isLiveToday
                            ? 'fill-sky-600 dark:fill-sky-400 font-semibold'
                            : isSelected
                            ? 'fill-slate-900 dark:fill-white font-semibold'
                            : 'fill-slate-500 dark:fill-slate-400'
                        }`}
                      >
                        {label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {selectedPoint && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1A2036] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {selectedPoint.dayLabel}
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                <span className={selectedPoint.talkedDone ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-sky-600 dark:text-sky-400'}>
                  {selectedPoint.talkedCount} {selectedPoint.talkedCount === 1 ? 'friend' : 'friends'} messaged
                  {selectedPoint.talkedDone ? ' ✓' : ''}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className={selectedPoint.calledDone ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                  {selectedPoint.calledDone ? 'Called a friend ✓' : 'No call logged'}
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
