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
  groupByProject: z.boolean().default(true),
  onlyActive: z.boolean().default(false),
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

export interface HostLiveCounts {
  readonly totalCount: number;
  readonly attentionCount: number;
  readonly failedCount: number;
  readonly runningCount: number;
  readonly badgeTone: HostBadgeTone;
}

export const EMPTY_HOST_COUNTS: HostLiveCounts = Object.freeze({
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

/** 검색어 및 '진행·대기만' 필터 일치 여부를 검사합니다. */
export function matchesWorkspaceFilter(
  ws: Pick<
    PluginWorkspaceSnapshot,
    | "background"
    | "archivingAt"
    | "indicator"
    | "title"
    | "name"
    | "projectDisplayName"
    | "branch"
    | "directory"
    | "labels"
  >,
  options: {
    readonly searchQuery: string;
    readonly onlyActive: boolean;
    readonly hostLabel?: string;
  },
): boolean {
  if (!isVisibleWorkspace(ws)) return false;
  if (options.onlyActive && !isActiveWorkspace(ws)) return false;

  const query = options.searchQuery.trim().toLowerCase();
  if (!query) return true;

  const haystacks = [
    ws.title,
    ws.name,
    ws.projectDisplayName,
    ws.branch,
    ws.directory,
    options.hostLabel,
    ...ws.labels,
  ];
  return haystacks.some((value) => Boolean(value && value.toLowerCase().includes(query)));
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

/** 호스트별 상태 집계용 그룹 키 목록을 생성합니다. */
export function getHostStatGroupKeys(
  ws: Pick<PluginWorkspaceSnapshot, "hostId" | "indicator">,
): readonly string[] {
  const keys = [`total:${ws.hostId}`];
  if (ws.indicator === "failed") {
    keys.push(`failed:${ws.hostId}`, `attention:${ws.hostId}`);
  } else if (isAttentionIndicator(ws.indicator)) {
    keys.push(`attention:${ws.hostId}`);
  } else if (isRunningIndicator(ws.indicator)) {
    keys.push(`running:${ws.hostId}`);
  }
  return keys;
}

/** 그룹 키별 카운트 맵으로부터 특정 호스트의 요약 배지 정보를 계산합니다. */
export function computeHostLiveCounts(
  hostId: string,
  countByGroupKey: ReadonlyMap<string, number>,
): HostLiveCounts {
  const totalCount = countByGroupKey.get(`total:${hostId}`) ?? 0;
  const attentionCount = countByGroupKey.get(`attention:${hostId}`) ?? 0;
  const failedCount = countByGroupKey.get(`failed:${hostId}`) ?? 0;
  const runningCount = countByGroupKey.get(`running:${hostId}`) ?? 0;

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

export function getHostStatusLabelKo(status: HostConnectionStatus): string {
  switch (status) {
    case "online":
      return "온라인";
    case "connecting":
      return "연결 중";
    case "error":
      return "연결 오류";
    case "idle":
      return "대기";
    case "offline":
    default:
      return "오프라인";
  }
}

export function getWorkspaceBadgeMeta(
  indicator: WorkspaceIndicator,
  indicatorLabel: string | null,
): { label: string; tone: HostBadgeTone } | null {
  switch (indicator) {
    case "needs_input":
      return { label: indicatorLabel || "입력 대기", tone: "warning" };
    case "failed":
      return { label: indicatorLabel || "오류", tone: "danger" };
    case "attention":
      return { label: indicatorLabel || "확인", tone: "warning" };
    case "running":
      return { label: indicatorLabel || "실행 중", tone: "accent" };
    case "waiting":
      return { label: indicatorLabel || "대기 중", tone: "accent" };
    case "done":
    default:
      return null;
  }
}

/** 모바일 한 줄 메타 표시용 짧은 한국어 상대 시간 포맷터. */
export function formatRelativeTimeKo(
  ts: number,
  nowMs: number,
): string | null {
  if (ts <= 0) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "방금";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}일 전`;
  const diffMonth = Math.floor(diffDay / 30);
  return `${diffMonth}개월 전`;
}
