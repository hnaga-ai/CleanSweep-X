import type { MacSystemState, StorageNode } from "../types/system";

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / KB).toFixed(0)} KB`;
  if (bytes < GB) return `${(bytes / MB).toFixed(decimals)} MB`;
  return `${(bytes / GB).toFixed(decimals)} GB`;
}

export function formatRelativeDays(days: number): string {
  if (days <= 1) return "Today";
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = (days / 365).toFixed(1);
  return `${years}y ago`;
}

export function computeNodeBytes(node: StorageNode): number {
  if (node.cleaned) return 0;
  if (!node.children || node.children.length === 0) {
    return node.sizeBytes;
  }
  return node.children.reduce((acc, child) => acc + computeNodeBytes(child), 0);
}

export function computeDiskMetrics(state: MacSystemState): {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  reclaimableBytes: number;
  usedPercent: number;
} {
  if (state.sourceMode === "unconnected" || state.totalCapacityBytes <= 0) {
    return {
      totalBytes: 0,
      usedBytes: 0,
      freeBytes: 0,
      reclaimableBytes: 0,
      usedPercent: 0,
    };
  }

  const activeJunk = state.junkItems
    .filter((i) => !i.cleaned)
    .reduce((sum, i) => sum + i.sizeBytes, 0);

  const activeFinder = state.finderFiles
    .filter((f) => !f.cleaned)
    .reduce((sum, f) => sum + f.sizeBytes, 0);

  const activeApps = state.installedApps.reduce(
    (sum, app) =>
      sum +
      app.components
        .filter((c) => !c.cleaned)
        .reduce((cSum, c) => cSum + c.sizeBytes, 0),
    0,
  );

  const activePrivacy = state.privacySources.reduce(
    (sum, src) =>
      sum +
      src.items
        .filter((item) => !item.cleaned)
        .reduce((iSum, item) => iSum + item.sizeBytes, 0),
    0,
  );

  const activeSpaceLens = computeNodeBytes(state.spaceLensRoot);

  let usedBytes: number;
  if (typeof state.reportedUsedBytes === "number" && state.reportedUsedBytes > 0) {
    usedBytes = Math.max(0, state.reportedUsedBytes - state.reclaimedBytes);
  } else if (state.sourceMode === "browser-folder") {
    usedBytes = activeSpaceLens;
  } else {
    usedBytes = Math.min(
      state.totalCapacityBytes,
      state.baseSystemUsedBytes + activeSpaceLens + activeJunk + activePrivacy,
    );
  }

  const freeBytes = Math.max(0, state.totalCapacityBytes - usedBytes);
  const reclaimableBytes =
    activeJunk +
    activePrivacy +
    state.finderFiles
      .filter((f) => !f.cleaned && f.checksumGroupId && !f.isPrimaryCopy)
      .reduce((s, f) => s + f.sizeBytes, 0) +
    Math.round(activeApps * 0.14);

  const usedPercent =
    state.totalCapacityBytes > 0
      ? Math.min(100, Math.round((usedBytes / state.totalCapacityBytes) * 100))
      : 0;

  return {
    totalBytes: state.totalCapacityBytes,
    usedBytes,
    freeBytes,
    reclaimableBytes,
    usedPercent,
  };
}

export function buildMacSnapshotSummary(state: MacSystemState) {
  const metrics = computeDiskMetrics(state);
  return {
    sourceMode: state.sourceMode,
    device: `${state.deviceName} · ${state.chip} · ${state.osVersion}`,
    username: state.username,
    disk: {
      total: formatBytes(metrics.totalBytes),
      used: formatBytes(metrics.usedBytes),
      free: formatBytes(metrics.freeBytes),
      reclaimedSoFar: formatBytes(state.reclaimedBytes),
    },
    junkItems: state.junkItems
      .filter((i) => !i.cleaned)
      .map((i) => ({
        id: i.id,
        category: i.category,
        name: i.name,
        path: i.path,
        size: formatBytes(i.sizeBytes),
        sizeBytes: i.sizeBytes,
        safeToClean: i.safeToClean,
      })),
    finderFiles: state.finderFiles
      .filter((f) => !f.cleaned)
      .slice(0, 40)
      .map((f) => ({
        id: f.id,
        name: f.name,
        path: f.path,
        kind: f.kind,
        size: formatBytes(f.sizeBytes),
        sizeBytes: f.sizeBytes,
        lastAccessedDaysAgo: f.lastAccessedDaysAgo,
        isDuplicateCopy: Boolean(f.checksumGroupId && !f.isPrimaryCopy),
      })),
    startupAgents: state.startupAgents
      .filter((a) => a.enabled)
      .map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
        ramImpactMB: a.ramImpactMB,
        cpuImpact: a.cpuImpact,
      })),
    privacyItems: state.privacySources.flatMap((src) =>
      src.items
        .filter((it) => !it.cleaned)
        .map((it) => ({
          id: it.id,
          source: src.name,
          label: it.label,
          size: formatBytes(it.sizeBytes),
          sizeBytes: it.sizeBytes,
        })),
    ),
    topDirectories: (state.spaceLensRoot.children ?? [])
      .filter((c) => !c.cleaned)
      .map((c) => ({
        name: c.name,
        path: c.path,
        size: formatBytes(computeNodeBytes(c)),
        protectedSystem: Boolean(c.protectedSystem),
      })),
  };
}
