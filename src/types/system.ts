export type ModuleId =
  | "smart-scan"
  | "space-lens"
  | "file-finder"
  | "uninstaller"
  | "privacy";

export type DataSourceMode =
  | "demo"
  | "unconnected"
  | "browser-folder"
  | "mac-snapshot"
  | "hermes-live"
  | "native-mac";

export type JunkCategory =
  | "system-cache"
  | "dev-junk"
  | "logs"
  | "mail"
  | "trash";

export interface JunkItem {
  id: string;
  category: JunkCategory;
  name: string;
  path: string;
  sizeBytes: number;
  safeToClean: boolean;
  note: string;
  selected: boolean;
  cleaned: boolean;
}

export interface StorageNode {
  id: string;
  name: string;
  path: string;
  kind: "folder" | "file";
  sizeBytes: number;
  accent: "cyan" | "pink" | "violet" | "amber" | "emerald" | "slate";
  protectedSystem?: boolean;
  selected: boolean;
  cleaned: boolean;
  children?: StorageNode[];
}

export type FileKind = "archive" | "video" | "dmg" | "document" | "image";

export interface FinderFile {
  id: string;
  name: string;
  path: string;
  kind: FileKind;
  sizeBytes: number;
  lastAccessedDaysAgo: number;
  checksumGroupId?: string;
  isPrimaryCopy?: boolean;
  selected: boolean;
  cleaned: boolean;
}

export interface AppComponent {
  id: string;
  label: string;
  kind: "Binary" | "Caches" | "Support Files" | "Preferences";
  path: string;
  sizeBytes: number;
  selected: boolean;
  cleaned: boolean;
}

export interface AppBundle {
  id: string;
  name: string;
  vendor: string;
  version: string;
  category: string;
  lastUsed: string;
  accentColor: string;
  initials: string;
  components: AppComponent[];
}

export interface StartupAgent {
  id: string;
  name: string;
  publisher: string;
  kind: "Login Item" | "Launch Agent";
  path: string;
  ramImpactMB: number;
  cpuImpact: "High" | "Medium" | "Low";
  enabled: boolean;
}

export interface PrivacyTraceItem {
  id: string;
  label: string;
  detail: string;
  path?: string;
  count: number;
  sizeBytes: number;
  selected: boolean;
  cleaned: boolean;
}

export interface PrivacySource {
  id: string;
  name: string;
  kind: "Browser" | "System";
  accentColor: string;
  items: PrivacyTraceItem[];
}

export interface MacSystemState {
  sourceMode: DataSourceMode;
  deviceName: string;
  chip: string;
  osVersion: string;
  username: string;
  totalCapacityBytes: number;
  baseSystemUsedBytes: number;
  reportedUsedBytes?: number;
  reclaimedBytes: number;
  scanStatus: "idle" | "scanning" | "review" | "cleaned";
  lastScanTimestamp: string | null;
  junkItems: JunkItem[];
  spaceLensRoot: StorageNode;
  finderFiles: FinderFile[];
  installedApps: AppBundle[];
  startupAgents: StartupAgent[];
  privacySources: PrivacySource[];
}

export type AiEngine = "gemini" | "hermes";

export interface AiRecommendationPlan {
  summary: string;
  safetyLevel: "safe" | "caution" | "critical";
  recommendedJunkIds: string[];
  recommendedFinderIds: string[];
  recommendedStartupDisableIds: string[];
  recommendedPrivacyIds: string[];
  shellTip?: string;
}

export interface AiExplanation {
  purpose: string;
  safetyVerdict: "Safe to Remove" | "Review Before Deleting" | "Keep System Critical";
  impact: string;
}

export interface HermesStatus {
  configured: boolean;
  reachable: boolean;
  hostLabel: string | null;
  models: string[];
  message?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  engine: AiEngine;
  content: string;
  streaming?: boolean;
  error?: string;
  plan?: AiRecommendationPlan;
  planApplied?: boolean;
  timestamp: string;
}

export interface EnvironmentInfo {
  platform: string;
  isNativeMac: boolean;
  hostname: string | null;
  hermesConfigured: boolean;
}
