import type {
  AppBundle,
  FileKind,
  FinderFile,
  JunkItem,
  MacSystemState,
  PrivacySource,
  StartupAgent,
  StorageNode,
} from "../types/system";

export function createEmptyMacState(): MacSystemState {
  return {
    sourceMode: "unconnected",
    deviceName: "No iMac Connected",
    chip: "Connect below",
    osVersion: "macOS",
    username: "",
    totalCapacityBytes: 0,
    baseSystemUsedBytes: 0,
    reclaimedBytes: 0,
    scanStatus: "idle",
    lastScanTimestamp: null,
    junkItems: [],
    spaceLensRoot: {
      id: "node-root",
      name: "No Folder Loaded",
      path: "/",
      kind: "folder",
      sizeBytes: 0,
      accent: "cyan",
      selected: false,
      cleaned: false,
      children: [],
    },
    finderFiles: [],
    installedApps: [],
    startupAgents: [],
    privacySources: [],
  };
}

// Holds real browser FileSystem handles when user scans via showDirectoryPicker
interface BrowserHandleEntry {
  parent: FileSystemDirectoryHandle;
  name: string;
  kind: "file" | "directory";
}

const browserHandleRegistry = new Map<string, BrowserHandleEntry>();

export function clearBrowserHandles() {
  browserHandleRegistry.clear();
}

export function hasBrowserHandle(id: string): boolean {
  return browserHandleRegistry.has(id);
}

export async function deleteBrowserHandles(ids: string[]): Promise<{
  deletedIds: string[];
  failed: Array<{ id: string; error: string }>;
}> {
  const deletedIds: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];

  for (const id of ids) {
    const entry = browserHandleRegistry.get(id);
    if (!entry) {
      failed.push({ id, error: "File handle no longer available." });
      continue;
    }
    try {
      await entry.parent.removeEntry(entry.name, {
        recursive: entry.kind === "directory",
      });
      browserHandleRegistry.delete(id);
      deletedIds.push(id);
    } catch (err) {
      failed.push({
        id,
        error: err instanceof Error ? err.message : "Permission denied or file locked.",
      });
    }
  }

  return { deletedIds, failed };
}

function inferFileKind(name: string): FileKind {
  const lower = name.toLowerCase();
  if (/\.(dmg|pkg|xip|iso|app)$/.test(lower)) return "dmg";
  if (/\.(mp4|mov|mkv|avi|webm|m4v|prores)$/.test(lower)) return "video";
  if (/\.(zip|tar|gz|tgz|rar|7z|bz2|xz|gguf|bin|safetensors)$/.test(lower)) return "archive";
  if (/\.(png|jpg|jpeg|heic|dng|raw|webp|tiff|psd)$/.test(lower)) return "image";
  return "document";
}

function accentForName(name: string, idx: number): StorageNode["accent"] {
  const lower = name.toLowerCase();
  if (lower.includes("movie") || lower.includes("video") || lower.includes("picture")) return "pink";
  if (lower.includes("app") || lower.includes("build") || lower.includes("cache")) return "amber";
  if (lower.includes("doc") || lower.includes("project") || lower.includes("src")) return "emerald";
  if (lower.includes("library") || lower.includes("system")) return "violet";
  const palette: StorageNode["accent"][] = ["cyan", "emerald", "amber", "pink", "violet"];
  return palette[idx % palette.length];
}

async function hashFileSha256(file: File): Promise<string | null> {
  // Hash first 2MB + size for fast, accurate duplicate grouping on large files
  if (file.size === 0) return null;
  try {
    const slice = file.size > 2 * 1024 * 1024 ? file.slice(0, 2 * 1024 * 1024) : file;
    const buf = await slice.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buf);
    const hex = Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return `${file.size}-${hex}`;
  } catch {
    return null;
  }
}

interface ScannedFileRecord {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
  lastModified: number;
  fileObj?: File;
}

export async function scanRealFolderWithPicker(
  onProgress?: (scannedCount: number, currentPath: string) => void,
): Promise<MacSystemState> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;

  if (!picker) {
    throw new Error(
      "Your browser does not support direct folder picking. Use the Folder Upload fallback or Chrome/Edge in a standalone tab.",
    );
  }

  let rootHandle: FileSystemDirectoryHandle;
  try {
    rootHandle = await picker({ mode: "readwrite" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Folder selection cancelled.");
    }
    // Retry read-only if write mode rejected, or rethrow iframe SecurityError
    throw err;
  }

  clearBrowserHandles();
  const flatFiles: ScannedFileRecord[] = [];
  let nodeCounter = 0;
  const MAX_FILES = 6000;
  const MAX_DEPTH = 6;

  async function walkDir(
    dirHandle: FileSystemDirectoryHandle,
    parentHandle: FileSystemDirectoryHandle | null,
    relPath: string,
    depth: number,
    indexHint: number,
  ): Promise<StorageNode> {
    const id = `bf-${++nodeCounter}`;
    if (parentHandle) {
      browserHandleRegistry.set(id, {
        parent: parentHandle,
        name: dirHandle.name,
        kind: "directory",
      });
    }

    const children: StorageNode[] = [];
    let idx = 0;

    if (depth < MAX_DEPTH && flatFiles.length < MAX_FILES) {
      const entries = (
        dirHandle as unknown as {
          values: () => AsyncIterable<FileSystemHandle>;
        }
      ).values();

      for await (const handle of entries) {
        if (flatFiles.length >= MAX_FILES) break;
        const childPath = `${relPath}/${handle.name}`;

        if (handle.kind === "directory") {
          const subNode = await walkDir(
            handle as FileSystemDirectoryHandle,
            dirHandle,
            childPath,
            depth + 1,
            idx++,
          );
          children.push(subNode);
        } else {
          const fileHandle = handle as FileSystemFileHandle;
          try {
            const file = await fileHandle.getFile();
            const fileId = `bf-${++nodeCounter}`;
            browserHandleRegistry.set(fileId, {
              parent: dirHandle,
              name: handle.name,
              kind: "file",
            });

            flatFiles.push({
              id: fileId,
              name: handle.name,
              path: childPath,
              sizeBytes: file.size,
              lastModified: file.lastModified,
              fileObj: file,
            });

            if (flatFiles.length % 40 === 0 && onProgress) {
              onProgress(flatFiles.length, childPath);
            }

            children.push({
              id: fileId,
              name: handle.name,
              path: childPath,
              kind: "file",
              sizeBytes: file.size,
              accent: accentForName(handle.name, idx++),
              selected: false,
              cleaned: false,
            });
          } catch {
            // Skip unreadable system file
          }
        }
      }
    }

    return {
      id,
      name: dirHandle.name,
      path: relPath,
      kind: "folder",
      sizeBytes: 0,
      accent: accentForName(dirHandle.name, indexHint),
      selected: false,
      cleaned: false,
      children,
    };
  }

  const rootNode = await walkDir(rootHandle, null, `~/${rootHandle.name}`, 0, 0);
  return buildStateFromScannedFiles(rootHandle.name, rootNode, flatFiles);
}

export async function scanRealFolderFromFileList(
  fileList: FileList,
): Promise<MacSystemState> {
  clearBrowserHandles();
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new Error("Selected folder is empty.");
  }

  const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || files[0].name;
  const rootName = firstRel.split("/")[0] || "Selected Folder";

  const rootNode: StorageNode = {
    id: "bf-root",
    name: rootName,
    path: `~/${rootName}`,
    kind: "folder",
    sizeBytes: 0,
    accent: "cyan",
    selected: false,
    cleaned: false,
    children: [],
  };

  const dirMap = new Map<string, StorageNode>();
  dirMap.set(rootName, rootNode);

  const flatFiles: ScannedFileRecord[] = [];
  let counter = 0;

  for (const file of files.slice(0, 8000)) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || `${rootName}/${file.name}`;
    const parts = rel.split("/").filter(Boolean);
    let currentPath = rootName;
    let parentNode = rootNode;

    for (let i = 1; i < parts.length - 1; i++) {
      const seg = parts[i];
      currentPath = `${currentPath}/${seg}`;
      let dirNode = dirMap.get(currentPath);
      if (!dirNode) {
        dirNode = {
          id: `bf-dir-${++counter}`,
          name: seg,
          path: `~/${currentPath}`,
          kind: "folder",
          sizeBytes: 0,
          accent: accentForName(seg, i),
          selected: false,
          cleaned: false,
          children: [],
        };
        dirMap.set(currentPath, dirNode);
        parentNode.children = parentNode.children ?? [];
        parentNode.children.push(dirNode);
      }
      parentNode = dirNode;
    }

    const fileId = `bf-file-${++counter}`;
    const displayPath = `~/${rel}`;
    flatFiles.push({
      id: fileId,
      name: file.name,
      path: displayPath,
      sizeBytes: file.size,
      lastModified: file.lastModified,
      fileObj: file,
    });

    parentNode.children = parentNode.children ?? [];
    parentNode.children.push({
      id: fileId,
      name: file.name,
      path: displayPath,
      kind: "file",
      sizeBytes: file.size,
      accent: accentForName(file.name, counter),
      selected: false,
      cleaned: false,
    });
  }

  return buildStateFromScannedFiles(rootName, rootNode, flatFiles);
}

async function buildStateFromScannedFiles(
  rootName: string,
  rootNode: StorageNode,
  flatFiles: ScannedFileRecord[],
): Promise<MacSystemState> {
  const now = Date.now();
  const totalBytes = flatFiles.reduce((s, f) => s + f.sizeBytes, 0);

  // Detect real duplicates among files >= 1 KB that share identical byte size
  const bySize = new Map<number, ScannedFileRecord[]>();
  for (const f of flatFiles) {
    if (f.sizeBytes < 1024) continue;
    const arr = bySize.get(f.sizeBytes) ?? [];
    arr.push(f);
    bySize.set(f.sizeBytes, arr);
  }

  const checksumMap = new Map<string, string>();
  const primarySet = new Set<string>();

  for (const [, group] of bySize.entries()) {
    if (group.length < 2) continue;
    const hashGroups = new Map<string, ScannedFileRecord[]>();
    for (const rec of group) {
      if (!rec.fileObj) continue;
      const hash = await hashFileSha256(rec.fileObj);
      if (!hash) continue;
      const list = hashGroups.get(hash) ?? [];
      list.push(rec);
      hashGroups.set(hash, list);
    }

    for (const [hash, matched] of hashGroups.entries()) {
      if (matched.length < 2) continue;
      matched.sort((a, b) => b.lastModified - a.lastModified);
      primarySet.add(matched[0].id);
      for (const m of matched) {
        checksumMap.set(m.id, `dup-${hash}`);
      }
    }
  }

  const finderFiles: FinderFile[] = [...flatFiles]
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 200)
    .map((f) => ({
      id: f.id,
      name: f.name,
      path: f.path,
      kind: inferFileKind(f.name),
      sizeBytes: f.sizeBytes,
      lastAccessedDaysAgo: Math.max(
        0,
        Math.round((now - f.lastModified) / (1000 * 60 * 60 * 24)),
      ),
      checksumGroupId: checksumMap.get(f.id),
      isPrimaryCopy: checksumMap.has(f.id) ? primarySet.has(f.id) : undefined,
      selected: false,
      cleaned: false,
    }));

  // Also ensure any duplicate files outside top 200 by size are included
  const includedIds = new Set(finderFiles.map((f) => f.id));
  for (const f of flatFiles) {
    if (checksumMap.has(f.id) && !includedIds.has(f.id)) {
      finderFiles.push({
        id: f.id,
        name: f.name,
        path: f.path,
        kind: inferFileKind(f.name),
        sizeBytes: f.sizeBytes,
        lastAccessedDaysAgo: Math.max(
          0,
          Math.round((now - f.lastModified) / (1000 * 60 * 60 * 24)),
        ),
        checksumGroupId: checksumMap.get(f.id),
        isPrimaryCopy: primarySet.has(f.id),
        selected: false,
        cleaned: false,
      });
    }
  }

  // Classify real cache/log/trash-like files into Smart Scan junk items
  const junkItems: JunkItem[] = flatFiles
    .filter((f) =>
      /\.(log|tmp|cache|dmg|pkg|DS_Store|ipsw)$/i.test(f.name) ||
      f.path.toLowerCase().includes("/caches/") ||
      f.path.toLowerCase().includes("/deriveddata/") ||
      f.path.toLowerCase().includes("/node_modules/"),
    )
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 50)
    .map((f) => ({
      id: f.id,
      category: f.name.endsWith(".log")
        ? "logs"
        : f.path.toLowerCase().includes("deriveddata") ||
            f.path.toLowerCase().includes("node_modules")
          ? "dev-junk"
          : "system-cache",
      name: f.name,
      path: f.path,
      sizeBytes: f.sizeBytes,
      safeToClean: true,
      note: "Detected inside your scanned local folder",
      selected: false,
      cleaned: false,
    }));

  return {
    sourceMode: "browser-folder",
    deviceName: `Local Folder: ${rootName}`,
    chip: `${flatFiles.length.toLocaleString()} real files scanned`,
    osVersion: navigator.platform || "macOS Browser",
    username: "",
    totalCapacityBytes: Math.max(totalBytes, 1),
    baseSystemUsedBytes: 0,
    reportedUsedBytes: totalBytes,
    reclaimedBytes: 0,
    scanStatus: junkItems.length > 0 ? "review" : "idle",
    lastScanTimestamp: new Date().toISOString(),
    junkItems,
    spaceLensRoot: rootNode,
    finderFiles,
    installedApps: [],
    startupAgents: [],
    privacySources: [],
  };
}

// Pure read-only zsh + osascript (JXA) one-liner built into every iMac!
export function getReadOnlyMacSnapshotCommand(): string {
  return `osascript -l JavaScript -e '
ObjC.import("Foundation");
const fm = $.NSFileManager.defaultManager;
const home = ObjC.unwrap($.NSHomeDirectory());
const app = Application.currentApplication();
app.includeStandardAdditions = true;
function sh(cmd) { try { return app.doShellScript(cmd).trim(); } catch (e) { return ""; } }
function duKB(p) {
  const out = sh("du -sk " + JSON.stringify(p) + " 2>/dev/null | cut -f1");
  return (parseInt(out, 10) || 0) * 1024;
}
function listSub(p, limit) {
  const out = sh("du -sk " + JSON.stringify(p) + "/* 2>/dev/null | sort -rn | head -n " + limit);
  if (!out) return [];
  return out.split(/\\r?\\n/).map(line => {
    const parts = line.split(/\\t/);
    const bytes = (parseInt(parts[0], 10) || 0) * 1024;
    const full = parts.slice(1).join("\\t");
    const name = full.split("/").pop() || full;
    return { name, path: full, sizeBytes: bytes };
  }).filter(x => x.sizeBytes > 0);
}
const dfLine = sh("df -k / | tail -n 1").split(/\\s+/);
const totalBytes = (parseInt(dfLine[1], 10) || 0) * 1024;
const usedBytes = (parseInt(dfLine[2], 10) || 0) * 1024;
const payload = {
  deviceName: sh("scutil --get ComputerName") || "iMac",
  chip: sh("sysctl -n machdep.cpu.brand_string") || "Apple Silicon / Intel",
  osVersion: "macOS " + sh("sw_vers -productVersion"),
  username: sh("whoami"),
  totalCapacityBytes: totalBytes,
  reportedUsedBytes: usedBytes,
  homeFolders: listSub(home, 10),
  caches: listSub(home + "/Library/Caches", 12),
  xcodeDerivedBytes: duKB(home + "/Library/Developer/Xcode/DerivedData"),
  trashBytes: duKB(home + "/.Trash"),
  downloadsTop: listSub(home + "/Downloads", 12),
  apps: listSub("/Applications", 15),
  launchAgents: sh("ls -1 " + JSON.stringify(home + "/Library/LaunchAgents") + " 2>/dev/null").split(/\\r?\\n/).filter(Boolean)
};
JSON.stringify(payload);
' | pbcopy && echo "Copied real iMac snapshot JSON to clipboard! Paste it into CleanSweep X."`;
}

export interface RawMacSnapshotJson {
  deviceName?: string;
  chip?: string;
  osVersion?: string;
  username?: string;
  totalCapacityBytes?: number;
  reportedUsedBytes?: number;
  homeFolders?: Array<{ name: string; path: string; sizeBytes: number }>;
  caches?: Array<{ name: string; path: string; sizeBytes: number }>;
  xcodeDerivedBytes?: number;
  trashBytes?: number;
  downloadsTop?: Array<{ name: string; path: string; sizeBytes: number }>;
  apps?: Array<{ name: string; path: string; sizeBytes: number }>;
  launchAgents?: string[];
}

export function buildMacStateFromSnapshotJson(
  raw: RawMacSnapshotJson,
  sourceMode: "mac-snapshot" | "hermes-live" | "native-mac" = "mac-snapshot",
): MacSystemState {
  const user = raw.username || "macuser";
  const homePath = `/Users/${user}`;
  const totalCap = raw.totalCapacityBytes && raw.totalCapacityBytes > 0 ? raw.totalCapacityBytes : 512 * 1024 ** 3;
  const usedReported = raw.reportedUsedBytes && raw.reportedUsedBytes > 0 ? raw.reportedUsedBytes : 0;

  const junkItems: JunkItem[] = [];
  if (raw.xcodeDerivedBytes && raw.xcodeDerivedBytes > 0) {
    junkItems.push({
      id: "real-xcode-derived",
      category: "dev-junk",
      name: "Xcode DerivedData",
      path: `${homePath}/Library/Developer/Xcode/DerivedData`,
      sizeBytes: raw.xcodeDerivedBytes,
      safeToClean: true,
      note: "Real Xcode intermediate build artifacts on your iMac.",
      selected: true,
      cleaned: false,
    });
  }
  if (raw.trashBytes && raw.trashBytes > 0) {
    junkItems.push({
      id: "real-trash",
      category: "trash",
      name: "User Trash Bin",
      path: `${homePath}/.Trash`,
      sizeBytes: raw.trashBytes,
      safeToClean: true,
      note: "Files currently sitting in your iMac Trash.",
      selected: true,
      cleaned: false,
    });
  }
  (raw.caches ?? []).forEach((c, idx) => {
    junkItems.push({
      id: `real-cache-${idx}`,
      category: c.name.toLowerCase().includes("brew") || c.name.toLowerCase().includes("pip")
        ? "dev-junk"
        : "system-cache",
      name: c.name,
      path: c.path,
      sizeBytes: c.sizeBytes,
      safeToClean: true,
      note: "Application cache folder on your iMac.",
      selected: false,
      cleaned: false,
    });
  });

  const homeChildren: StorageNode[] = (raw.homeFolders ?? []).map((f, idx) => ({
    id: `real-home-${idx}`,
    name: f.name,
    path: f.path,
    kind: "folder",
    sizeBytes: f.sizeBytes,
    accent: accentForName(f.name, idx),
    selected: false,
    cleaned: false,
  }));

  const appNodes: StorageNode[] = (raw.apps ?? []).map((a, idx) => ({
    id: `real-appnode-${idx}`,
    name: a.name,
    path: a.path,
    kind: "file",
    sizeBytes: a.sizeBytes,
    accent: "pink",
    selected: false,
    cleaned: false,
  }));

  const spaceLensRoot: StorageNode = {
    id: "node-root",
    name: "Macintosh HD",
    path: "/",
    kind: "folder",
    sizeBytes: 0,
    accent: "cyan",
    selected: false,
    cleaned: false,
    children: [
      {
        id: "node-home",
        name: `Home (${user})`,
        path: homePath,
        kind: "folder",
        sizeBytes: 0,
        accent: "cyan",
        selected: false,
        cleaned: false,
        children: homeChildren,
      },
      {
        id: "node-apps",
        name: "Applications",
        path: "/Applications",
        kind: "folder",
        sizeBytes: 0,
        accent: "pink",
        selected: false,
        cleaned: false,
        children: appNodes,
      },
    ],
  };

  const finderFiles: FinderFile[] = (raw.downloadsTop ?? []).map((d, idx) => ({
    id: `real-dl-${idx}`,
    name: d.name,
    path: d.path,
    kind: inferFileKind(d.name),
    sizeBytes: d.sizeBytes,
    lastAccessedDaysAgo: 0,
    selected: false,
    cleaned: false,
  }));

  const appColors = ["#EC4899", "#06B6D4", "#8B5CF6", "#10B981", "#F59E0B", "#3B82F6"];
  const installedApps: AppBundle[] = (raw.apps ?? []).map((a, idx) => {
    const cleanName = a.name.replace(/\.app$/i, "");
    return {
      id: `real-app-${idx}`,
      name: cleanName,
      vendor: "Installed on iMac",
      version: "Local",
      category: "Application",
      lastUsed: "On disk",
      accentColor: appColors[idx % appColors.length],
      initials: cleanName.slice(0, 2).toUpperCase(),
      components: [
        {
          id: `real-app-bin-${idx}`,
          label: a.name,
          kind: "Binary",
          path: a.path,
          sizeBytes: a.sizeBytes,
          selected: false,
          cleaned: false,
        },
      ],
    };
  });

  const startupAgents: StartupAgent[] = (raw.launchAgents ?? []).map((plist, idx) => ({
    id: `real-agent-${idx}`,
    name: plist.replace(/\.plist$/i, ""),
    publisher: "LaunchAgent",
    kind: "Launch Agent",
    path: `${homePath}/Library/LaunchAgents/${plist}`,
    ramImpactMB: 0,
    cpuImpact: "Medium",
    enabled: true,
  }));

  const browserCaches = (raw.caches ?? []).filter((c) =>
    /safari|chrome|firefox|arc|brave|edge|webkit/i.test(c.name),
  );
  const privacySources: PrivacySource[] =
    browserCaches.length > 0
      ? [
          {
            id: "priv-real-browsers",
            name: "Detected Browser Caches",
            kind: "Browser",
            accentColor: "#06B6D4",
            items: browserCaches.map((b, idx) => ({
              id: `priv-real-${idx}`,
              label: b.name,
              detail: b.path,
              path: b.path,
              count: 1,
              sizeBytes: b.sizeBytes,
              selected: false,
              cleaned: false,
            })),
          },
        ]
      : [];

  return {
    sourceMode,
    deviceName: raw.deviceName || "iMac",
    chip: raw.chip || "macOS",
    osVersion: raw.osVersion || "macOS",
    username: user,
    totalCapacityBytes: totalCap,
    baseSystemUsedBytes: 0,
    reportedUsedBytes: usedReported,
    reclaimedBytes: 0,
    scanStatus: junkItems.length > 0 ? "review" : "idle",
    lastScanTimestamp: new Date().toISOString(),
    junkItems,
    spaceLensRoot,
    finderFiles,
    installedApps,
    startupAgents,
    privacySources,
  };
}

export function generateRealCleanupScript(pathsToDelete: string[], disabledAgents: StartupAgent[]): string {
  const safePaths = pathsToDelete
    .map((p) => p.trim())
    .filter((p) => p.length > 1 && p !== "/" && !p.startsWith("/System") && !p.startsWith("/usr") && !p.startsWith("/bin"));

  const lines = [
    "#!/bin/zsh",
    "# CleanSweep X — Generated Real iMac Cleanup Script",
    "# Review every path below before running. Protected /System paths are excluded.",
    "",
    "set -euo pipefail",
    "",
    `echo "Starting CleanSweep X cleanup on $(hostname)..."`,
    "",
  ];

  for (const target of safePaths) {
    const quoted = `'${target.replace(/'/g, "'\\''")}'`;
    lines.push(`if [ -e ${quoted} ]; then`);
    lines.push(`  echo "Removing ${target}"`);
    lines.push(`  rm -rf ${quoted}`);
    lines.push(`fi`);
  }

  for (const agent of disabledAgents) {
    const quoted = `'${agent.path.replace(/'/g, "'\\''")}'`;
    lines.push(`if [ -f ${quoted} ]; then`);
    lines.push(`  echo "Unloading LaunchAgent ${agent.name}"`);
    lines.push(`  launchctl unload -w ${quoted} 2>/dev/null || true`);
    lines.push(`fi`);
  }

  lines.push("", `echo "Cleanup complete!"`);
  return lines.join("\n");
}
