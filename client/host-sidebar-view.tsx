import type { PluginTheme, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import {
  useHosts,
  usePaseo,
  useProjects,
  useSettings,
  useTranslation,
  useWorkspace,
  useWorkspaces,
  type Group,
  type PluginHostSummary,
  type PluginSidebarViewProps,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import {
  Icon,
  ProjectIcon,
  ScrollView,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  ALL_HOSTS_TAB_ID,
  ATTENTION_TAB_ID,
  compareWorkspaces,
  computeLiveCounts,
  DEFAULT_HOST_SIDEBAR_SETTINGS,
  EMPTY_COUNTS,
  getIndicatorTone,
  getRelativeTime,
  getStatGroupKeys,
  getWorkspaceActivityMs,
  hostSidebarSettings,
  isAttentionIndicator,
  isStaleWorkspace,
  isVisibleWorkspace,
  makeProjectGroupKey,
  parseProjectGroupKey,
  resolveOrderedHosts,
  type HostBadgeTone,
  type LiveCounts,
  type HostSidebarSettingsValues,
} from "../shared/host-sidebar";
import { messages } from "./messages";
import { createSidebarStyles, getToneColor, type SidebarStyles } from "./sidebar-styles";
import { WorkspaceMenu } from "./workspace-menu";

const CLOCK_INTERVAL_MS = 60_000;
const DISCONNECT_GRACE_MS = 5_000;
const ATTENTION_QUERY = {
  where: (ws: PluginWorkspaceSnapshot) =>
    isVisibleWorkspace(ws) && isAttentionIndicator(ws.indicator),
  orderBy: compareWorkspaces,
};

function getHostDotColor(status: PluginHostSummary["status"], theme: PluginTheme): string {
  switch (status) {
    case "online":
      return theme.colors.statusSuccess;
    case "connecting":
      return theme.colors.statusWarning;
    case "error":
      return theme.colors.statusDanger;
    case "idle":
    case "offline":
    default:
      return theme.colors.foregroundMuted;
  }
}

/**
 * 일정 시간 이상 온라인이 아닌 PC의 ID.
 * 앱을 다시 열 때처럼 잠깐 끊긴 동안에는 목록이 접히지 않게 합니다.
 */
function useDisconnectedHostIds(hosts: readonly PluginHostSummary[]): ReadonlySet<string> {
  const [disconnectedIds, setDisconnectedIds] = useState<ReadonlySet<string>>(new Set());
  const offlineKey = JSON.stringify(
    hosts.filter((host) => host.status !== "online").map((host) => host.serverId),
  );

  useEffect(() => {
    const offlineIds: string[] = JSON.parse(offlineKey);
    setDisconnectedIds((prev) => new Set(offlineIds.filter((id) => prev.has(id))));
    if (offlineIds.length === 0) return;
    const timer = setTimeout(() => setDisconnectedIds(new Set(offlineIds)), DISCONNECT_GRACE_MS);
    return () => clearTimeout(timer);
  }, [offlineKey]);

  return disconnectedIds;
}

function toggleInSet(values: Iterable<string>, value: string): Set<string> {
  const next = new Set(values);
  if (!next.delete(value)) next.add(value);
  return next;
}

function StatusDot({
  color,
  hollow = false,
  dimmed = false,
}: {
  color: string;
  hollow?: boolean;
  dimmed?: boolean;
}) {
  return (
    <View
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: hollow ? "transparent" : color,
        borderWidth: hollow ? 1.5 : 0,
        borderColor: color,
        opacity: dimmed ? 0.3 : 1,
      }}
    />
  );
}

interface RowContext {
  readonly theme: PluginTheme;
  readonly styles: SidebarStyles;
  readonly nowMs: number;
  readonly activeWorkspaceKey: string | null;
  onSelectWorkspace(ref: WorkspaceRef): void;
  onOpenMenu(ref: WorkspaceRef): void;
}

interface WorkspaceItemRowProps {
  wsRef: WorkspaceRef;
  row: RowContext;
  /** 여러 PC의 작업을 섞어 보여 줄 때 이름 아래에 PC와 폴더를 표시합니다. */
  hostLabel?: string;
}

function WorkspaceItemRow({ wsRef, row, hostLabel }: WorkspaceItemRowProps) {
  const { theme, styles } = row;
  const { t } = useTranslation(messages);
  const ws = useWorkspace(wsRef);
  if (!ws) return null;

  const isSelected = row.activeWorkspaceKey === wsRef.key;
  const title = ws.title || ws.name;
  const tone = getIndicatorTone(ws.indicator);
  const toneColor = getToneColor(tone ?? "muted", theme);
  const statusLabel =
    ws.indicator === "done" ? null : ws.indicatorLabel || t(`indicator.${ws.indicator}`);
  const lastActive = getRelativeTime(getWorkspaceActivityMs(ws), row.nowMs);
  const statusText = statusLabel ?? (lastActive && t(`time.${lastActive.unit}`, { n: lastActive.n }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={statusLabel ? `${title}, ${statusLabel}` : title}
      accessibilityState={{ selected: isSelected }}
      accessibilityHint={t("action.openMenuHint")}
      onPress={() => row.onSelectWorkspace(ws.ref)}
      onLongPress={() => row.onOpenMenu(ws.ref)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        minHeight: styles.rowHeight,
        paddingHorizontal: 8,
        paddingVertical: hostLabel ? 6 : 0,
        borderRadius: 8,
        backgroundColor: isSelected || pressed ? theme.colors.surface2 : "transparent",
        gap: 8,
      })}
    >
      <View style={{ width: styles.leadingWidth, alignItems: "center" }}>
        <StatusDot color={toneColor} dimmed={tone === null} />
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={[styles.text.workspace, { opacity: isSelected || tone ? 1 : 0.8 }]}
        >
          {title}
        </Text>
        {hostLabel ? (
          <Text numberOfLines={1} style={styles.text.meta}>
            {[hostLabel, ws.projectDisplayName].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
      </View>

      {ws.pinnedAt !== null ? (
        <Icon name="Pin" size={12} color={theme.colors.foregroundMuted} />
      ) : null}
      {statusText ? (
        <Text style={[styles.text.meta, { color: toneColor }]}>{statusText}</Text>
      ) : null}
    </Pressable>
  );
}

function ActivityCounts({
  counts,
  theme,
  styles,
}: {
  counts: LiveCounts;
  theme: PluginTheme;
  styles: SidebarStyles;
}) {
  const { t } = useTranslation(messages);
  const attentionColor = getToneColor(counts.failedCount > 0 ? "danger" : "warning", theme);
  return (
    <>
      {counts.attentionCount > 0 ? (
        <Text style={[styles.text.meta, { color: attentionColor }]}>
          {t("count.attention", { n: counts.attentionCount })}
        </Text>
      ) : null}
      {counts.runningCount > 0 ? (
        <Text style={[styles.text.meta, { color: getToneColor("accent", theme) }]}>
          {t("count.running", { n: counts.runningCount })}
        </Text>
      ) : null}
    </>
  );
}

interface ProjectFolderSectionProps {
  groupKey: string;
  title: string;
  items: readonly WorkspaceRef[];
  counts: LiveCounts;
  staleKeys: ReadonlySet<string>;
  projectRef: ProjectRef | null;
  hostOnline: boolean;
  collapsed: boolean;
  onToggleCollapse(groupKey: string): void;
  onCreateWorkspace(projectRef: ProjectRef): void;
  creatingProjectKey: string | null;
  row: RowContext;
}

function ProjectFolderSection({
  groupKey,
  title,
  items,
  counts,
  staleKeys,
  projectRef,
  hostOnline,
  collapsed,
  onToggleCollapse,
  onCreateWorkspace,
  creatingProjectKey,
  row,
}: ProjectFolderSectionProps) {
  const { theme, styles } = row;
  const { t } = useTranslation(messages);
  const [showStale, setShowStale] = useState(false);
  const isStale = (ref: WorkspaceRef) =>
    staleKeys.has(ref.key) && ref.key !== row.activeWorkspaceKey;
  const staleItems = items.filter(isStale);
  const recentItems = items.filter((ref) => !isStale(ref));
  const renderRow = (ref: WorkspaceRef) => <WorkspaceItemRow key={ref.key} wsRef={ref} row={row} />;
  const isCreating = projectRef !== null && creatingProjectKey === projectRef.key;

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(collapsed ? "action.expand" : "action.collapse", { name: title })}
          onPress={() => onToggleCollapse(groupKey)}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            minHeight: styles.rowHeight,
            paddingHorizontal: 8,
            gap: 8,
          }}
        >
          <View style={{ width: styles.leadingWidth, alignItems: "center" }}>
            {projectRef ? (
              <ProjectIcon project={projectRef} size={styles.leadingWidth} displayName={title} />
            ) : (
              <Icon name="Folder" size={14} color={theme.colors.foregroundMuted} />
            )}
          </View>
          <Text numberOfLines={1} style={[styles.text.folder, { flexShrink: 1 }]}>
            {title}
          </Text>
          <Icon
            name={collapsed ? "ChevronRight" : "ChevronDown"}
            size={14}
            color={theme.colors.foregroundMuted}
          />
          {collapsed ? (
            <>
              <Text style={styles.text.meta}>{items.length}</Text>
              <ActivityCounts counts={counts} theme={theme} styles={styles} />
            </>
          ) : null}
        </Pressable>

        {projectRef && hostOnline ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("action.createWorkspace", { name: title })}
            disabled={isCreating}
            hitSlop={6}
            onPress={() => onCreateWorkspace(projectRef)}
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              opacity: isCreating ? 0.4 : 1,
            }}
          >
            <Icon name="Plus" size={16} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>

      {collapsed ? null : (
        <>
          {recentItems.map(renderRow)}
          {staleItems.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(showStale ? "action.collapse" : "action.expand", {
                name: `${title} ${t("count.older", { n: staleItems.length })}`,
              })}
              onPress={() => setShowStale((prev) => !prev)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                minHeight: styles.rowHeight,
                paddingHorizontal: 8,
                gap: 8,
              }}
            >
              <View style={{ width: styles.leadingWidth, alignItems: "center" }}>
                <Icon
                  name={showStale ? "ChevronDown" : "ChevronRight"}
                  size={14}
                  color={theme.colors.foregroundMuted}
                />
              </View>
              <Text style={styles.text.meta}>
                {t("count.older", { n: staleItems.length })}
              </Text>
            </Pressable>
          ) : null}
          {showStale ? staleItems.map(renderRow) : null}
        </>
      )}
    </View>
  );
}

function useNowMs(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), CLOCK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
  return nowMs;
}

/** 상단 PC 탭 한 줄과 PC → 폴더 → 작업 순서의 접이식 목록. */
export function HostSidebarView({
  theme,
  layout,
  active,
  navigation,
  dismiss,
}: PluginSidebarViewProps) {
  const configuredHosts = useHosts();
  const projectRefs = useProjects();
  const settings = useSettings(hostSidebarSettings);
  const paseo = usePaseo();
  const toast = useToast();

  const { t } = useTranslation(messages);
  const nowMs = useNowMs();
  const [menuRef, setMenuRef] = useState<WorkspaceRef | null>(null);
  const [expandedDisconnectedHosts, setExpandedDisconnectedHosts] = useState<ReadonlySet<string>>(new Set());
  const [creatingProjectKey, setCreatingProjectKey] = useState<string | null>(null);
  const [optimisticPrefs, setOptimisticPrefs] = useState<Partial<HostSidebarSettingsValues>>({});

  const styles = useMemo(
    () => createSidebarStyles(theme, layout.compact),
    [theme, layout.compact],
  );

  const persistedPrefs =
    settings.status === "ready" ? settings.values : DEFAULT_HOST_SIDEBAR_SETTINGS;

  const prefs: HostSidebarSettingsValues = useMemo(
    () => ({
      ...persistedPrefs,
      ...optimisticPrefs,
    }),
    [persistedPrefs, optimisticPrefs],
  );

  const latestPrefsRef = useRef<HostSidebarSettingsValues>(prefs);
  latestPrefsRef.current = prefs;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (settings.status === "ready") {
      setOptimisticPrefs((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    }
  }, [settings.status, settings.status === "ready" ? settings.revision : null]);

  const updatePrefs = useCallback((patch: Partial<HostSidebarSettingsValues>) => {
    const nextValues: HostSidebarSettingsValues = {
      ...latestPrefsRef.current,
      ...patch,
    };
    latestPrefsRef.current = nextValues;
    setOptimisticPrefs((prev) => ({ ...prev, ...patch }));

    const currentSettings = settingsRef.current;
    if (currentSettings.status === "ready") {
      void currentSettings.save(nextValues, currentSettings.revision);
    }
  }, []);

  const statGroups = useWorkspaces(
    useMemo(
      () => ({
        where: isVisibleWorkspace,
        groupBy: getStatGroupKeys,
      }),
      [],
    ),
  );

  const { countByStatKey, discoveredHostIds } = useMemo(() => {
    const counts = new Map<string, number>();
    const hostIds = new Set<string>();
    for (const group of statGroups) {
      counts.set(group.key, group.items.length);
      if (group.key.startsWith("total:")) {
        hostIds.add(parseProjectGroupKey(group.key.slice("total:".length)).hostId);
      }
    }
    for (const proj of projectRefs) {
      hostIds.add(proj.hostId);
    }
    return { countByStatKey: counts, discoveredHostIds: hostIds };
  }, [statGroups, projectRefs]);

  const orderedHosts = useMemo(
    () => resolveOrderedHosts(configuredHosts, discoveredHostIds),
    [configuredHosts, discoveredHostIds],
  );

  const disconnectedHostIds = useDisconnectedHostIds(orderedHosts);

  const hostById = useMemo(() => {
    const map = new Map<string, PluginHostSummary>();
    for (const host of orderedHosts) {
      map.set(host.serverId, host);
    }
    return map;
  }, [orderedHosts]);

  const projectRefByGroupKey = useMemo(() => {
    const map = new Map<string, ProjectRef>();
    for (const ref of projectRefs) {
      map.set(makeProjectGroupKey(ref.hostId, ref.id), ref);
    }
    return map;
  }, [projectRefs]);

  const hostCountsById = useMemo(() => {
    const map = new Map<string, LiveCounts>();
    for (const host of orderedHosts) {
      map.set(host.serverId, computeLiveCounts(host.serverId, countByStatKey));
    }
    return map;
  }, [orderedHosts, countByStatKey]);

  const globalCounts = useMemo(() => {
    let totalCount = 0;
    let attentionCount = 0;
    let failedCount = 0;
    let runningCount = 0;
    for (const counts of hostCountsById.values()) {
      totalCount += counts.totalCount;
      attentionCount += counts.attentionCount;
      failedCount += counts.failedCount;
      runningCount += counts.runningCount;
    }
    let badgeTone: HostBadgeTone = "muted";
    if (failedCount > 0) badgeTone = "danger";
    else if (attentionCount > 0) badgeTone = "warning";
    else if (runningCount > 0) badgeTone = "accent";
    return { totalCount, attentionCount, failedCount, runningCount, badgeTone };
  }, [hostCountsById]);

  const effectiveSelectedHostId =
    prefs.selectedHostId === ATTENTION_TAB_ID || hostById.has(prefs.selectedHostId)
      ? prefs.selectedHostId
      : ALL_HOSTS_TAB_ID;

  const projectGroups = useWorkspaces(
    useMemo(
      () => ({
        hosts:
          effectiveSelectedHostId === ALL_HOSTS_TAB_ID ||
          effectiveSelectedHostId === ATTENTION_TAB_ID
            ? undefined
            : [effectiveSelectedHostId],
        where: isVisibleWorkspace,
        orderBy: compareWorkspaces,
        groupBy: (ws) => ({
          key: makeProjectGroupKey(ws.hostId, ws.projectId),
          title: ws.projectDisplayName ?? undefined,
        }),
      }),
      [effectiveSelectedHostId],
    ),
  );

  const attentionRefs = useWorkspaces(ATTENTION_QUERY);
  const staleQuery = useMemo(
    () => ({ where: (ws: PluginWorkspaceSnapshot) => isStaleWorkspace(ws, nowMs) }),
    [nowMs],
  );
  const staleRefs = useWorkspaces(staleQuery);
  const staleKeys = useMemo(() => new Set(staleRefs.map((ref) => ref.key)), [staleRefs]);

  const projectGroupsByHostId = useMemo(() => {
    const map = new Map<string, Group<WorkspaceRef>[]>();
    for (const group of projectGroups) {
      const { hostId } = parseProjectGroupKey(group.key);
      const list = map.get(hostId) ?? [];
      list.push(group);
      map.set(hostId, list);
    }
    return map;
  }, [projectGroups]);

  const collapsedHostSet = useMemo(
    () => new Set(prefs.collapsedHostIds),
    [prefs.collapsedHostIds],
  );
  const collapsedProjectSet = useMemo(
    () => new Set(prefs.collapsedProjectKeys),
    [prefs.collapsedProjectKeys],
  );

  const handleSelectHostTab = useCallback(
    (hostId: string) => {
      if (hostId !== ALL_HOSTS_TAB_ID && effectiveSelectedHostId === hostId) {
        updatePrefs({ selectedHostId: ALL_HOSTS_TAB_ID });
        return;
      }
      updatePrefs({ selectedHostId: hostId });
    },
    [effectiveSelectedHostId, updatePrefs],
  );

  const handleToggleHostCollapse = useCallback(
    (hostId: string, isOffline: boolean) => {
      if (isOffline) {
        setExpandedDisconnectedHosts((prev) => toggleInSet(prev, hostId));
        return;
      }
      const next = toggleInSet(latestPrefsRef.current.collapsedHostIds, hostId);
      updatePrefs({ collapsedHostIds: Array.from(next) });
    },
    [updatePrefs],
  );

  const handleToggleProjectCollapse = useCallback(
    (groupKey: string) => {
      const next = toggleInSet(latestPrefsRef.current.collapsedProjectKeys, groupKey);
      updatePrefs({ collapsedProjectKeys: Array.from(next) });
    },
    [updatePrefs],
  );

  const handleSelectWorkspace = useCallback(
    (wsRef: WorkspaceRef) => {
      navigation.openWorkspace(wsRef);
      if (layout.compact) {
        dismiss();
      }
    },
    [navigation, layout.compact, dismiss],
  );

  const handleCreateWorkspaceInProject = useCallback(
    async (projectRef: ProjectRef) => {
      try {
        setCreatingProjectKey(projectRef.key);
        const created = await paseo.projects.ref(projectRef).createWorkspace();
        navigation.openWorkspace({
          kind: "workspace",
          key: JSON.stringify([projectRef.hostId, created.id]),
          hostId: projectRef.hostId,
          id: created.id,
        });
        if (layout.compact) {
          dismiss();
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : t("error.create");
        toast.error(message);
      } finally {
        setCreatingProjectKey(null);
      }
    },
    [paseo, navigation, layout.compact, dismiss, toast, t],
  );

  const renderHostTab = (id: string, label: string, host: PluginHostSummary | null) => {
    const selected = effectiveSelectedHostId === id;
    const counts = host ? (hostCountsById.get(id) ?? EMPTY_COUNTS) : globalCounts;
    // 전체 합계는 '확인 필요' 탭에 표시하므로 '전체' 탭에는 숫자를 붙이지 않습니다.
    const alertCount =
      id === ALL_HOSTS_TAB_ID ? 0 : counts.attentionCount || (host ? counts.runningCount : 0);

    return (
      <Pressable
        key={id}
        accessibilityRole="tab"
        accessibilityLabel={host ? `${label}, ${t(`host.${host.status}`)}` : label}
        accessibilityState={{ selected }}
        onPress={() => handleSelectHostTab(id)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: styles.tabHeight,
          paddingHorizontal: 12,
          borderRadius: 8,
          backgroundColor: selected ? theme.colors.surface2 : "transparent",
          gap: 6,
        }}
      >
        {host ? (
          <StatusDot
            color={getHostDotColor(host.status, theme)}
            hollow={disconnectedHostIds.has(host.serverId)}
          />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.text.tab,
            { maxWidth: 140 },
            selected ? { color: theme.colors.foreground, fontWeight: "600" } : null,
          ]}
        >
          {label}
        </Text>
        {alertCount > 0 ? (
          <Text style={[styles.text.meta, { color: getToneColor(counts.badgeTone, theme) }]}>
            {alertCount}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  const row: RowContext = {
    theme,
    styles,
    nowMs,
    activeWorkspaceKey: active.workspace?.key ?? null,
    onSelectWorkspace: handleSelectWorkspace,
    onOpenMenu: setMenuRef,
  };

  const renderHostFolders = (host: PluginHostSummary) => (
    <View style={{ gap: 6 }}>
      {(projectGroupsByHostId.get(host.serverId) ?? []).map((group) => (
        <ProjectFolderSection
          key={group.key}
          groupKey={group.key}
          title={group.title ?? t("folder.none")}
          items={group.items}
          counts={computeLiveCounts(group.key, countByStatKey)}
          staleKeys={staleKeys}
          projectRef={projectRefByGroupKey.get(group.key) ?? null}
          hostOnline={host.status === "online"}
          collapsed={collapsedProjectSet.has(group.key)}
          onToggleCollapse={handleToggleProjectCollapse}
          onCreateWorkspace={handleCreateWorkspaceInProject}
          creatingProjectKey={creatingProjectKey}
          row={row}
        />
      ))}
    </View>
  );

  const renderEmptyMessage = (message: string) => (
    <Text style={[styles.text.workspace, { color: theme.colors.foregroundMuted, padding: 12 }]}>
      {message}
    </Text>
  );

  const renderHostSection = (host: PluginHostSummary, index: number) => {
    const counts = hostCountsById.get(host.serverId) ?? EMPTY_COUNTS;
    const isEmpty = counts.totalCount === 0;
    const isOffline = disconnectedHostIds.has(host.serverId);
    const isCollapsed = isOffline
      ? !expandedDisconnectedHosts.has(host.serverId)
      : collapsedHostSet.has(host.serverId);

    return (
      <View
        key={host.serverId}
        style={{
          borderTopWidth: index === 0 ? 0 : 1,
          borderTopColor: theme.colors.border,
          paddingVertical: 4,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(isCollapsed ? "action.expand" : "action.collapse", {
            name: host.label,
          })}
          disabled={isEmpty}
          onPress={() => handleToggleHostCollapse(host.serverId, isOffline)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            minHeight: styles.hostRowHeight,
            paddingHorizontal: 8,
            gap: 8,
          }}
        >
          <View style={{ width: styles.leadingWidth, alignItems: "center" }}>
            <StatusDot color={getHostDotColor(host.status, theme)} hollow={isOffline} />
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.text.host,
              { flex: 1 },
              isOffline ? { color: theme.colors.foregroundMuted } : null,
            ]}
          >
            {host.label}
          </Text>
          <ActivityCounts counts={counts} theme={theme} styles={styles} />
          {isOffline || isEmpty ? (
            <Text style={styles.text.meta}>
              {isOffline ? t(`host.${host.status}`) : t("empty.host")}
            </Text>
          ) : null}
          {isEmpty ? null : (
            <Icon
              name={isCollapsed ? "ChevronRight" : "ChevronDown"}
              size={16}
              color={theme.colors.foregroundMuted}
            />
          )}
        </Pressable>

        {isCollapsed || isEmpty ? null : renderHostFolders(host)}
      </View>
    );
  };

  const selectedHost =
    effectiveSelectedHostId !== ALL_HOSTS_TAB_ID
      ? (hostById.get(effectiveSelectedHostId) ?? null)
      : null;

  const renderList = () => {
    if (orderedHosts.length === 0) return renderEmptyMessage(t("empty.noHosts"));
    if (effectiveSelectedHostId === ATTENTION_TAB_ID) {
      if (attentionRefs.length === 0) return renderEmptyMessage(t("empty.attention"));
      return attentionRefs.map((ref) => (
        <WorkspaceItemRow
          key={ref.key}
          wsRef={ref}
          row={row}
          hostLabel={hostById.get(ref.hostId)?.label ?? ref.hostId}
        />
      ));
    }
    if (!selectedHost) return orderedHosts.map(renderHostSection);
    if (projectGroupsByHostId.has(selectedHost.serverId)) return renderHostFolders(selectedHost);
    return renderEmptyMessage(
      t(selectedHost.status !== "online" ? "empty.disconnected" : "empty.workspaces"),
    );
  };

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View
        style={{
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ flexDirection: "row", alignItems: "center", gap: 4 }}
        >
          {renderHostTab(ALL_HOSTS_TAB_ID, t("tab.all"), null)}
          {renderHostTab(ATTENTION_TAB_ID, t("tab.attention"), null)}
          {orderedHosts.map((host) => renderHostTab(host.serverId, host.label, host))}
        </ScrollView>
      </View>

      <ScrollView
        key={effectiveSelectedHostId}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 8,
          paddingTop: 4,
          paddingBottom: layout.compact ? 20 : 12,
        }}
      >
        {renderList()}
      </ScrollView>

      {menuRef ? (
        <WorkspaceMenu
          key={menuRef.key}
          wsRef={menuRef}
          theme={theme}
          styles={styles}
          onClose={() => setMenuRef(null)}
        />
      ) : null}
    </View>
  );
}
