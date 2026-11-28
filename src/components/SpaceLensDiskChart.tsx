import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { MacSystemState, StorageNode } from "../types/system";
import { computeDiskMetrics, formatBytes } from "../utils/format";

export type DiskCategoryId =
  | "media"
  | "applications"
  | "documents"
  | "caches"
  | "system"
  | "free";

export interface DiskCategoryDatum {
  id: DiskCategoryId;
  label: string;
  detail: string;
  bytes: number;
  color: string;
}

interface SpaceLensDiskChartProps {
  state: MacSystemState;
  activeCategory: DiskCategoryId | null;
  onSelectCategory: (id: DiskCategoryId | null) => void;
}

function classifyLeafNode(node: StorageNode): Exclude<DiskCategoryId, "free"> {
  const p = node.path.toLowerCase();
  if (node.protectedSystem || p.startsWith("/system")) return "system";
  if (p.startsWith("/applications")) return "applications";
  if (
    p.includes("/movies") ||
    p.includes("logic") ||
    p.includes("prores") ||
    p.includes("obs")
  ) {
    return "media";
  }
  if (
    p.includes("node_modules") ||
    p.includes("gguf") ||
    p.includes("docker") ||
    p.includes("installers") ||
    p.includes("/updates")
  ) {
    return "caches";
  }
  return "documents";
}

function accumulateTreeByCategory(
  node: StorageNode,
  totals: Record<Exclude<DiskCategoryId, "free">, number>,
) {
  if (node.cleaned) return;
  if (!node.children || node.children.length === 0) {
    const cat = classifyLeafNode(node);
    totals[cat] += node.sizeBytes;
    return;
  }
  for (const child of node.children) {
    accumulateTreeByCategory(child, totals);
  }
}

export function SpaceLensDiskChart({
  state,
  activeCategory,
  onSelectCategory,
}: SpaceLensDiskChartProps) {
  const [scope, setScope] = useState<"used" | "capacity">("used");
  const [hoveredId, setHoveredId] = useState<DiskCategoryId | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const barSvgRef = useRef<SVGSVGElement | null>(null);

  const metrics = useMemo(() => computeDiskMetrics(state), [state]);

  const categories = useMemo<DiskCategoryDatum[]>(() => {
    const totals: Record<Exclude<DiskCategoryId, "free">, number> = {
      media: 0,
      applications: 0,
      documents: 0,
      caches: 0,
      system: state.baseSystemUsedBytes,
    };

    accumulateTreeByCategory(state.spaceLensRoot, totals);

    const activeJunk = state.junkItems
      .filter((i) => !i.cleaned)
      .reduce((s, i) => s + i.sizeBytes, 0);
    const activePrivacy = state.privacySources.reduce(
      (s, src) =>
        s + src.items.filter((it) => !it.cleaned).reduce((a, b) => a + b.sizeBytes, 0),
      0,
    );
    totals.caches += activeJunk + activePrivacy;

    const list: DiskCategoryDatum[] = [
      {
        id: "media",
        label: "Media",
        detail: "4K ProRes, screen captures & audio libraries",
        bytes: totals.media,
        color: "#06B6D4",
      },
      {
        id: "applications",
        label: "Applications",
        detail: "Installed macOS app bundles",
        bytes: totals.applications,
        color: "#EC4899",
      },
      {
        id: "documents",
        label: "Documents",
        detail: "Projects, backups & archives",
        bytes: totals.documents,
        color: "#10B981",
      },
      {
        id: "caches",
        label: "Caches & Dev",
        detail: "Xcode DerivedData, Docker VMs & browser caches",
        bytes: totals.caches,
        color: "#F59E0B",
      },
      {
        id: "system",
        label: "System",
        detail: "macOS Sequoia & protected OS volumes",
        bytes: totals.system,
        color: "#8B5CF6",
      },
    ];

    if (scope === "capacity") {
      list.push({
        id: "free",
        label: "Available",
        detail: "Free SSD space on Macintosh HD",
        bytes: metrics.freeBytes,
        color: "#334155",
      });
    }

    return list.filter((d) => d.bytes > 0);
  }, [state, scope, metrics.freeBytes]);

  const totalScopeBytes = useMemo(
    () => categories.reduce((sum, d) => sum + d.bytes, 0),
    [categories],
  );

  const focusedId = hoveredId ?? activeCategory;
  const focusedDatum = useMemo(
    () => categories.find((d) => d.id === focusedId) ?? null,
    [categories, focusedId],
  );

  // D3.js Donut Chart Rendering & Transitions
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const size = 216;
    const outerRadius = 92;
    const innerRadius = 62;

    const svg = d3.select(svgEl);
    svg.attr("viewBox", `0 0 ${size} ${size}`);

    let g = svg.select<SVGGElement>("g.donut-root");
    if (g.empty()) {
      g = svg
        .append("g")
        .attr("class", "donut-root")
        .attr("transform", `translate(${size / 2}, ${size / 2})`);
    }

    const pie = d3
      .pie<DiskCategoryDatum>()
      .value((d) => d.bytes)
      .sort(null)
      .padAngle(0.022);

    const arcBase = d3
      .arc<d3.PieArcDatum<DiskCategoryDatum>>()
      .innerRadius(innerRadius)
      .outerRadius(outerRadius)
      .cornerRadius(5);

    const arcExpanded = d3
      .arc<d3.PieArcDatum<DiskCategoryDatum>>()
      .innerRadius(innerRadius - 2)
      .outerRadius(outerRadius + 7)
      .cornerRadius(6);

    const arcs = pie(categories);

    const paths = g
      .selectAll<SVGPathElement, d3.PieArcDatum<DiskCategoryDatum>>("path.slice")
      .data(arcs, (d) => d.data.id);

    paths.exit().remove();

    const entered = paths
      .enter()
      .append("path")
      .attr("class", "slice")
      .style("cursor", (d) => (d.data.id === "free" ? "default" : "pointer"))
      .attr("fill", (d) => d.data.color)
      .attr("stroke", "rgba(7, 11, 20, 0.7)")
      .attr("stroke-width", 1.5);

    const merged = entered.merge(paths);

    merged
      .on("mouseenter", (_event, d) => {
        setHoveredId(d.data.id);
      })
      .on("mouseleave", () => {
        setHoveredId(null);
      })
      .on("click", (_event, d) => {
        if (d.data.id === "free") return;
        onSelectCategory(activeCategory === d.data.id ? null : d.data.id);
      });

    merged
      .transition()
      .duration(220)
      .ease(d3.easeCubicOut)
      .attr("fill", (d) => d.data.color)
      .attr("opacity", (d) =>
        focusedId && focusedId !== d.data.id ? 0.38 : 1,
      )
      .attr("d", (d) =>
        focusedId === d.data.id ? arcExpanded(d) ?? "" : arcBase(d) ?? "",
      );
  }, [categories, focusedId, activeCategory, onSelectCategory]);

  // D3.js Stacked Proportional Storage Bar
  useEffect(() => {
    const barEl = barSvgRef.current;
    if (!barEl) return;

    const width = 600;
    const height = 14;
    const svg = d3.select(barEl);
    svg.attr("viewBox", `0 0 ${width} ${height}`).attr("preserveAspectRatio", "none");

    const xScale = d3
      .scaleLinear()
      .domain([0, Math.max(1, totalScopeBytes)])
      .range([0, width]);

    let offset = 0;
    const segments = categories.map((d) => {
      const seg = {
        ...d,
        x: xScale(offset),
        w: Math.max(2, xScale(d.bytes)),
      };
      offset += d.bytes;
      return seg;
    });

    const rects = svg
      .selectAll<SVGRectElement, (typeof segments)[number]>("rect.seg")
      .data(segments, (d) => d.id);

    rects.exit().remove();

    const entered = rects
      .enter()
      .append("rect")
      .attr("class", "seg")
      .attr("y", 0)
      .attr("height", height)
      .attr("rx", 2);

    entered
      .merge(rects)
      .style("cursor", (d) => (d.id === "free" ? "default" : "pointer"))
      .on("mouseenter", (_e, d) => setHoveredId(d.id))
      .on("mouseleave", () => setHoveredId(null))
      .on("click", (_e, d) => {
        if (d.id === "free") return;
        onSelectCategory(activeCategory === d.id ? null : d.id);
      })
      .transition()
      .duration(220)
      .ease(d3.easeCubicOut)
      .attr("x", (d) => d.x)
      .attr("width", (d) => Math.max(0, d.w - 2))
      .attr("fill", (d) => d.color)
      .attr("opacity", (d) => (focusedId && focusedId !== d.id ? 0.35 : 1));
  }, [categories, totalScopeBytes, focusedId, activeCategory, onSelectCategory]);

  return (
    <section
      aria-label="Disk usage statistics by file type"
      className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="font-display text-sm font-semibold text-white">
            Disk Usage by File Type
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Live D3.js breakdown across Macintosh HD · Click a category to highlight
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setScope("used")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              scope === "used"
                ? "bg-cyan-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Used Space ({formatBytes(metrics.usedBytes, 0)})
          </button>
          <button
            type="button"
            onClick={() => setScope("capacity")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              scope === "capacity"
                ? "bg-cyan-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {formatBytes(state.totalCapacityBytes, 0)} Total
          </button>
        </div>
      </div>

      {/* Main Split: D3 Donut Left + D3 Stacked Bar & Category Table Right */}
      <div className="flex flex-col lg:flex-row items-center gap-7">
        {/* D3 Donut */}
        <div className="relative w-[216px] h-[216px] shrink-0 flex items-center justify-center">
          <svg
            ref={svgRef}
            className="w-full h-full overflow-visible"
            role="img"
            aria-label="D3 disk usage donut chart"
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <span className="text-[11px] font-medium text-slate-400 truncate max-w-[116px]">
              {focusedDatum
                ? focusedDatum.label
                : scope === "used"
                  ? "Total Used"
                  : "Macintosh HD"}
            </span>
            <span className="font-mono tabular-nums text-lg font-semibold text-white mt-0.5">
              {formatBytes(focusedDatum ? focusedDatum.bytes : totalScopeBytes, 1)}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              {focusedDatum && totalScopeBytes > 0
                ? `${Math.round((focusedDatum.bytes / totalScopeBytes) * 100)}% share`
                : `${metrics.usedPercent}% of SSD`}
            </span>
          </div>
        </div>

        {/* Right: D3 Horizontal Stacked Bar + Interactive Breakdown Rows */}
        <div className="flex-1 w-full min-w-0 space-y-4">
          <div className="rounded-lg bg-black/25 p-1.5 border border-white/[0.06]">
            <svg ref={barSvgRef} className="w-full h-3.5 block rounded" />
          </div>

          <div className="divide-y divide-white/[0.06]">
            {categories.map((cat) => {
              const pct =
                totalScopeBytes > 0
                  ? Math.max(1, Math.round((cat.bytes / totalScopeBytes) * 100))
                  : 0;
              const isSelected = activeCategory === cat.id;
              const isDimmed = focusedId !== null && focusedId !== cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={cat.id === "free"}
                  onMouseEnter={() => setHoveredId(cat.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() =>
                    cat.id !== "free" &&
                    onSelectCategory(isSelected ? null : cat.id)
                  }
                  className={`w-full flex items-center justify-between gap-4 py-2 px-2 text-left transition-opacity ${
                    cat.id === "free" ? "cursor-default" : "cursor-pointer hover:bg-white/[0.03]"
                  } ${isDimmed ? "opacity-45" : "opacity-100"} ${
                    isSelected ? "bg-white/[0.05] rounded-md" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-slate-100">
                        {cat.label}
                      </span>
                      <span className="text-xs text-slate-500 ml-2 hidden sm:inline truncate">
                        {cat.detail}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums text-xs">
                    <span className="text-slate-400 w-10 text-right">{pct}%</span>
                    <span className="text-slate-100 font-medium w-20 text-right">
                      {formatBytes(cat.bytes, 1)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
