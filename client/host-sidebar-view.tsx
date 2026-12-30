import type { PluginTheme } from "@getpaseo/plugin";
import {
  useHosts,
  usePaseo,
  useProjects,
  useSettings,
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
  compareWorkspaces,
  computeHostLiveCounts,
  DEFAULT_HOST_SIDEBAR_SETTINGS,
  EMPTY_HOST_COUNTS,
  getHostStatGroupKeys,
  getHostStatusLabelKo,
  getWorkspaceBadgeMeta,
  hostSidebarSettings,
  isVisibleWorkspace,
  makeProjectGroupKey,
  parseProjectGroupKey,
  resolveOrderedHosts,
  type HostBadgeTone,
  type HostLiveCounts,
  type HostSidebarSettingsValues,
} from "../shared/host-sidebar";
import { createSidebarStyles, getToneColor, type SidebarStyles } from "./sidebar-styles";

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

function isHostOffline(status: PluginHostSummary["status"]): boolean {
  return status === "offline" || status === "idle";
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

interface WorkspaceItemRowProps {
  wsRef: WorkspaceRef;
  theme: PluginTheme;
  styles: SidebarStyles;
  isSelected: boolean;
  onSelectWorkspace(ref: WorkspaceRef): void;
}

function WorkspaceItemRow({
  wsRef,
  theme,
  styles,
  isSelected,
  onSelectWorkspace,
}: WorkspaceItemRowProps) {
  const ws = useWorkspace(wsRef);
  if (!ws) return null;

  const title = ws.title || ws.name;
  const badge = getWorkspaceBadgeMeta(ws.indicator, ws.indicatorLabel);
  const toneColor = getToneColor(badge?.tone ?? "muted", theme);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${title}, ${badge.label}` : title}
      accessibilityState={{ selected: isSelected }}
      onPress={() => onSelectWorkspace(ws.ref)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        minHeight: styles.rowHeight,
        paddingHorizontal: 8,
        borderRadius: 8,
        backgroundColor: isSelected || pressed ? theme.colors.surface2 : "transparent",
        gap: 8,
      })}
    >
      <View style={{ width: styles.leadingWidth, alignItems: "center" }}>
        <StatusDot color={toneColor} dimmed={badge === null} />
      </View>

      <Text
        numberOfLines={1}
        style={[styles.text.workspace, { flex: 1, opacity: isSelected || badge ? 1 : 0.8 }]}
      >
        {title}
      </Text>

      {ws.pinnedAt !== null ? (
        <Icon name="Pin" size={12} color={theme.colors.foregroundMuted} />
      ) : null}
      {badge ? (
        <Text style={[styles.text.meta, { color: toneColor }]}>{badge.label}</Text>
      ) : null}
    </Pressable>
  );
}

interface ProjectFolderSectionProps {
  groupKey: string;
  title: string;
  items: readonly WorkspaceRef[];
  projectRef: ProjectRef | null;
  hostOnline: boolean;
  collapsed: boolean;
  onToggleCollapse(groupKey: string): void;
  onCreateWorkspace(projectRef: ProjectRef): void;
  creatingProjectKey: string | null;
  activeWorkspaceKey: string | null;
  theme: PluginTheme;
  styles: SidebarStyles;
  onSelectWorkspace(ref: WorkspaceRef): void;
}

function ProjectFolderSection({
  groupKey,
  title,
  items,
  projectRef,
  hostOnline,
  collapsed,
  onToggleCollapse,
  onCreateWorkspace,
  creatingProjectKey,
  activeWorkspaceKey,
  theme,
  styles,
  onSelectWorkspace,
}: ProjectFolderSectionProps) {
  const isCreating = projectRef !== null && creatingProjectKey === projectRef.key;

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 폴더 ${collapsed ? "펼치기" : "접기"}`}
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
          {collapsed ? <Text style={styles.text.meta}>{items.length}</Text> : null}
        </Pressable>

        {projectRef && hostOnline ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title} 새 워크스페이스 만들기`}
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

      {collapsed
        ? null
        : items.map((wsRef) => (
            <WorkspaceItemRow
              key={wsRef.key}
              wsRef={wsRef}
              theme={theme}
              styles={styles}
              isSelected={activeWorkspaceKey === wsRef.key}
              onSelectWorkspace={onSelectWorkspace}
            />
          ))}
    </View>
  );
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

  // 1) 호스트별 작업 수·대기 수 실시간 집계
  const statGroups = useWorkspaces(
    useMemo(
      () => ({
        where: isVisibleWorkspace,
        groupBy: getHostStatGroupKeys,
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
        hostIds.add(group.key.slice("total:".length));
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
    const map = new Map<string, HostLiveCounts>();
    for (const host of orderedHosts) {
      map.set(host.serverId, computeHostLiveCounts(host.serverId, countByStatKey));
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
    prefs.selectedHostId !== ALL_HOSTS_TAB_ID && hostById.has(prefs.selectedHostId)
      ? prefs.selectedHostId
      : ALL_HOSTS_TAB_ID;

  // 2) 호스트 + 폴더(프로젝트) 단위 그룹 목록
  const projectGroups = useWorkspaces(
    useMemo(
      () => ({
        hosts:
          effectiveSelectedHostId === ALL_HOSTS_TAB_ID
            ? undefined
            : [effectiveSelectedHostId],
        where: isVisibleWorkspace,
        orderBy: compareWorkspaces,
        groupBy: (ws) => ({
          key: makeProjectGroupKey(ws.hostId, ws.projectId),
          title: ws.projectDisplayName ?? "기타 작업",
        }),
      }),
      [effectiveSelectedHostId],
    ),
  );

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
    (hostId: string) => {
      const next = new Set(latestPrefsRef.current.collapsedHostIds);
      if (next.has(hostId)) {
        next.delete(hostId);
      } else {
        next.add(hostId);
      }
      updatePrefs({ collapsedHostIds: Array.from(next) });
    },
    [updatePrefs],
  );

  const handleToggleProjectCollapse = useCallback(
    (groupKey: string) => {
      const next = new Set(latestPrefsRef.current.collapsedProjectKeys);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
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
        const message = err instanceof Error ? err.message : "새 워크스페이스를 만들지 못했습니다.";
        toast.error(message);
      } finally {
        setCreatingProjectKey(null);
      }
    },
    [paseo, navigation, layout.compact, dismiss, toast],
  );

  const renderActivityCounts = (counts: HostLiveCounts) => (
    <>
      {counts.attentionCount > 0 ? (
        <Text
          style={[
            styles.text.meta,
            { color: getToneColor(counts.failedCount > 0 ? "danger" : "warning", theme) },
          ]}
        >
          확인 {counts.attentionCount}
        </Text>
      ) : null}
      {counts.runningCount > 0 ? (
        <Text style={[styles.text.meta, { color: getToneColor("accent", theme) }]}>
          실행 {counts.runningCount}
        </Text>
      ) : null}
    </>
  );

  const renderHostTab = (id: string, label: string, host: PluginHostSummary | null) => {
    const selected = effectiveSelectedHostId === id;
    const counts = host ? (hostCountsById.get(id) ?? EMPTY_HOST_COUNTS) : globalCounts;
    const alertCount = counts.attentionCount || counts.runningCount;

    return (
      <Pressable
        key={id}
        accessibilityRole="tab"
        accessibilityLabel={host ? `${label}, ${getHostStatusLabelKo(host.status)}` : label}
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
            hollow={isHostOffline(host.status)}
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

  const renderHostFolders = (host: PluginHostSummary) => (
    <View style={{ gap: 6 }}>
      {(projectGroupsByHostId.get(host.serverId) ?? []).map((group) => (
        <ProjectFolderSection
          key={group.key}
          groupKey={group.key}
          title={group.title ?? "기타 작업"}
          items={group.items}
          projectRef={projectRefByGroupKey.get(group.key) ?? null}
          hostOnline={host.status === "online"}
          collapsed={collapsedProjectSet.has(group.key)}
          onToggleCollapse={handleToggleProjectCollapse}
          onCreateWorkspace={handleCreateWorkspaceInProject}
          creatingProjectKey={creatingProjectKey}
          activeWorkspaceKey={active.workspace?.key ?? null}
          theme={theme}
          styles={styles}
          onSelectWorkspace={handleSelectWorkspace}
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
    const counts = hostCountsById.get(host.serverId) ?? EMPTY_HOST_COUNTS;
    const isEmpty = counts.totalCount === 0;
    const isCollapsed = collapsedHostSet.has(host.serverId);
    const isOffline = isHostOffline(host.status);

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
          accessibilityLabel={`${host.label} ${isCollapsed ? "펼치기" : "접기"}`}
          disabled={isEmpty}
          onPress={() => handleToggleHostCollapse(host.serverId)}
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
          {renderActivityCounts(counts)}
          {isOffline || isEmpty ? (
            <Text style={styles.text.meta}>
              {isOffline ? getHostStatusLabelKo(host.status) : "작업 없음"}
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
    if (orderedHosts.length === 0) return renderEmptyMessage("연결된 PC가 없습니다.");
    if (!selectedHost) return orderedHosts.map(renderHostSection);
    if (projectGroupsByHostId.has(selectedHost.serverId)) return renderHostFolders(selectedHost);
    return renderEmptyMessage(
      isHostOffline(selectedHost.status) ? "PC가 꺼져 있습니다." : "열린 작업이 없습니다.",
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
          {renderHostTab(ALL_HOSTS_TAB_ID, "전체", null)}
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
    </View>
  );
}
