import {
  defineSettings,
  type PluginWorkspaceSnapshot,
  type WorkspaceIndicator,
} from "@getpaseo/plugin";
import { z } from "zod";

export type HostConnectionStatus = "idle" | "connecting" | "online" | "offline" | "error";

export interface HostSummaryItem {
  readonly serverId: string;
  readonly label: string;
  readonly status: HostConnectionStatus;
}

export const HOST_SIDEBAR_VIEW_ID = "by-host";
export const ALL_HOSTS_TAB_ID = "all";
export const ATTENTION_TAB_ID = "attention";
const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const NO_PROJECT_ID = "__no_project__";

/**
 * 스마트폰·데스크톱 각 기기마다 독립적으로 유지되는 사이드바 상태 설정(scope: "device").
 */
export const hostSidebarSettingsSchema = z.object({
  selectedHostId: z.string().default(ALL_HOSTS_TAB_ID),
  collapsedHostIds: z.array(z.string()).default([]),
  collapsedProjectKeys: z.array(z.string()).default([]),
});

export type HostSidebarSettingsValues = z.infer<typeof hostSidebarSettingsSchema>;

export const DEFAULT_HOST_SIDEBAR_SETTINGS: HostSidebarSettingsValues =
  hostSidebarSettingsSchema.parse({});

export const hostSidebarSettings = defineSettings({
  id: "host-sidebar",
  scope: "device",
  version: 1,
  schema: hostSidebarSettingsSchema,
});

export type HostBadgeTone = "danger" | "warning" | "accent" | "muted";

export interface LiveCounts {
  readonly totalCount: number;
  readonly attentionCount: number;
  readonly failedCount: number;
  readonly runningCount: number;
  readonly badgeTone: HostBadgeTone;
}

export const EMPTY_COUNTS: LiveCounts = Object.freeze({
  totalCount: 0,
  attentionCount: 0,
  failedCount: 0,
  runningCount: 0,
  badgeTone: "muted",
});

/** 백그라운드 헬퍼나 보관 진행 중인 워크스페이스는 사이드바 목록에서 제외합니다. */
export function isVisibleWorkspace(
  ws: Pick<PluginWorkspaceSnapshot, "background" | "archivingAt">,
): boolean {
  return !ws.background && ws.archivingAt === null;
}

/** 사용자 확인·승인·오류 조치가 필요한 상태인지 판별합니다. */
export function isAttentionIndicator(indicator: WorkspaceIndicator): boolean {
  return indicator === "needs_input" || indicator === "failed" || indicator === "attention";
}

/** 현재 에이전트가 실행 중이거나 백그라운드 대기 중인 상태인지 판별합니다. */
export function isRunningIndicator(indicator: WorkspaceIndicator): boolean {
  return indicator === "running" || indicator === "waiting";
}

/** 완료(done) 상태가 아닌 진행·대기·주의 워크스페이스 여부. */
export function isActiveWorkspace(ws: Pick<PluginWorkspaceSnapshot, "indicator">): boolean {
  return isAttentionIndicator(ws.indicator) || isRunningIndicator(ws.indicator);
}

/**
 * 모바일 작은 화면에서 중요한 작업이 항상 맨 위에 보이도록 상태 우선순위를 부여합니다.
 */
export function getWorkspaceSortPriority(
  ws: Pick<PluginWorkspaceSnapshot, "indicator" | "pinnedAt">,
): number {
  switch (ws.indicator) {
    case "needs_input":
      return 0;
    case "failed":
      return 1;
    case "attention":
      return 2;
    case "running":
      return 3;
    case "waiting":
      return 4;
    case "done":
    default:
      return ws.pinnedAt !== null ? 5 : 6;
  }
}

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/** 워크스페이스의 가장 최근 활동 시각(ms)을 반환합니다. */
export function getWorkspaceActivityMs(
  ws: Pick<PluginWorkspaceSnapshot, "lastPromptAt" | "statusEnteredAt" | "createdAt">,
): number {
  return Math.max(
    parseIsoMs(ws.lastPromptAt),
    parseIsoMs(ws.statusEnteredAt),
    parseIsoMs(ws.createdAt),
  );
}

/** 워크스페이스 정렬 비교 함수: 주의/실행 우선 → 고정됨 → 최근 활동순 → 이름순. */
export function compareWorkspaces(
  a: Pick<
    PluginWorkspaceSnapshot,
    "indicator" | "pinnedAt" | "lastPromptAt" | "statusEnteredAt" | "createdAt" | "title" | "name"
  >,
  b: Pick<
    PluginWorkspaceSnapshot,
    "indicator" | "pinnedAt" | "lastPromptAt" | "statusEnteredAt" | "createdAt" | "title" | "name"
  >,
): number {
  const priorityDiff = getWorkspaceSortPriority(a) - getWorkspaceSortPriority(b);
  if (priorityDiff !== 0) return priorityDiff;

  if (a.pinnedAt && b.pinnedAt) {
    const pinDiff = parseIsoMs(b.pinnedAt) - parseIsoMs(a.pinnedAt);
    if (pinDiff !== 0) return pinDiff;
  }

  const activityDiff = getWorkspaceActivityMs(b) - getWorkspaceActivityMs(a);
  if (activityDiff !== 0) return activityDiff;

  const labelA = a.title || a.name;
  const labelB = b.title || b.name;
  return labelA.localeCompare(labelB);
}

/**
 * 오래 활동이 없어 접어 둘 작업인지 판별합니다.
 * 고정했거나 진행·확인 중이거나 활동 시각을 알 수 없는 작업은 접지 않습니다.
 */
export function isStaleWorkspace(
  ws: Pick<
    PluginWorkspaceSnapshot,
    "indicator" | "pinnedAt" | "lastPromptAt" | "statusEnteredAt" | "createdAt"
  >,
  nowMs: number,
): boolean {
  if (ws.pinnedAt !== null || isActiveWorkspace(ws)) return false;
  const activityMs = getWorkspaceActivityMs(ws);
  return activityMs > 0 && nowMs - activityMs > STALE_AFTER_MS;
}

/**
 * 앱에 등록된 호스트 목록(꺼진 PC 포함)과 워크스페이스에서 발견된 호스트 ID를 병합·정렬합니다.
 * 온라인 PC를 앞에 두고 나머지는 등록 순서를 유지합니다. 꺼진 PC는 '연결 중'과 '연결 오류'를
 * 오가므로 둘을 구분해 정렬하면 순서가 계속 바뀝니다.
 */
export function resolveOrderedHosts(
  configuredHosts: readonly HostSummaryItem[],
  discoveredHostIds: Iterable<string>,
): HostSummaryItem[] {
  const byId = new Map<string, { host: HostSummaryItem; index: number }>();
  configuredHosts.forEach((host, index) => {
    byId.set(host.serverId, { host, index });
  });

  let nextIndex = configuredHosts.length;
  for (const hostId of discoveredHostIds) {
    if (!hostId || byId.has(hostId)) continue;
    const shortLabel = hostId.startsWith("srv_") ? hostId.slice(4, 12) : hostId;
    byId.set(hostId, {
      host: {
        serverId: hostId,
        label: shortLabel,
        status: "online",
      },
      index: nextIndex++,
    });
  }

  return Array.from(byId.values())
    .sort((left, right) => {
      const rankDiff =
        Number(right.host.status === "online") - Number(left.host.status === "online");
      return rankDiff !== 0 ? rankDiff : left.index - right.index;
    })
    .map((entry) => entry.host);
}

/** PC와 폴더 단위의 상태 집계용 그룹 키 목록을 생성합니다. */
export function getStatGroupKeys(
  ws: Pick<PluginWorkspaceSnapshot, "hostId" | "projectId" | "indicator">,
): readonly string[] {
  const stats = ["total"];
  if (ws.indicator === "failed") stats.push("failed");
  if (isAttentionIndicator(ws.indicator)) stats.push("attention");
  if (isRunningIndicator(ws.indicator)) stats.push("running");

  const scopes = [ws.hostId, makeProjectGroupKey(ws.hostId, ws.projectId)];
  return scopes.flatMap((scope) => stats.map((stat) => `${stat}:${scope}`));
}

/** scopeKey는 PC ID이거나 makeProjectGroupKey로 만든 폴더 키입니다. */
export function computeLiveCounts(
  scopeKey: string,
  countByGroupKey: ReadonlyMap<string, number>,
): LiveCounts {
  const totalCount = countByGroupKey.get(`total:${scopeKey}`) ?? 0;
  const attentionCount = countByGroupKey.get(`attention:${scopeKey}`) ?? 0;
  const failedCount = countByGroupKey.get(`failed:${scopeKey}`) ?? 0;
  const runningCount = countByGroupKey.get(`running:${scopeKey}`) ?? 0;

  let badgeTone: HostBadgeTone = "muted";
  if (failedCount > 0) {
    badgeTone = "danger";
  } else if (attentionCount > 0) {
    badgeTone = "warning";
  } else if (runningCount > 0) {
    badgeTone = "accent";
  }

  return {
    totalCount,
    attentionCount,
    failedCount,
    runningCount,
    badgeTone,
  };
}

export function makeProjectGroupKey(hostId: string, projectId: string | null): string {
  return `${hostId}::${projectId ?? NO_PROJECT_ID}`;
}

export function parseProjectGroupKey(groupKey: string): {
  hostId: string;
  projectId: string | null;
} {
  const separatorIdx = groupKey.indexOf("::");
  if (separatorIdx < 0) {
    return { hostId: groupKey, projectId: null };
  }
  const hostId = groupKey.slice(0, separatorIdx);
  const rawProject = groupKey.slice(separatorIdx + 2);
  return {
    hostId,
    projectId: !rawProject || rawProject === NO_PROJECT_ID ? null : rawProject,
  };
}

/** 쉬는 작업이면 null을 반환합니다. */
export function getIndicatorTone(indicator: WorkspaceIndicator): HostBadgeTone | null {
  if (indicator === "failed") return "danger";
  if (isAttentionIndicator(indicator)) return "warning";
  if (isRunningIndicator(indicator)) return "accent";
  return null;
}

export interface RelativeTime {
  readonly unit: "now" | "minutes" | "hours" | "days" | "months";
  readonly n: number;
}

/** 시각을 알 수 없으면 null을 반환합니다. */
export function getRelativeTime(ts: number, nowMs: number): RelativeTime | null {
  if (ts <= 0) return null;
  const minutes = Math.floor(Math.max(0, nowMs - ts) / 60_000);
  if (minutes < 1) return { unit: "now", n: 0 };
  if (minutes < 60) return { unit: "minutes", n: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: "hours", n: hours };
  const days = Math.floor(hours / 24);
  if (days < 30) return { unit: "days", n: days };
  return { unit: "months", n: Math.floor(days / 30) };
}
