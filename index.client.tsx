import type {
  PluginClientContext,
  PluginSidebarItemProps,
  PluginSidebarViewController,
} from "@getpaseo/plugin/client";
import { SidebarFooterIcon } from "@getpaseo/plugin/client/ui";
import { useCallback, useSyncExternalStore } from "react";
import { HostSidebarView } from "./client/host-sidebar-view";
import { HOST_SIDEBAR_VIEW_ID } from "./shared/host-sidebar";

function useIsHostSidebarActive(sidebarView: PluginSidebarViewController): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const cleanup = sidebarView.subscribe(listener);
      return () => {
        void cleanup();
      };
    },
    [sidebarView],
  );
  const getSnapshot = useCallback(
    () => sidebarView.isActive(HOST_SIDEBAR_VIEW_ID),
    [sidebarView],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * 클라이언트 플러그인 진입점.
 * - `설정 → 사이드바 → 사이드바 보기`에 'PC별 보기'를 등록합니다.
 * - 사이드바 하단 아이콘 바(모바일에서는 하단 또는 ⋯ 더 보기)에 원터치 전환 버튼을 추가합니다.
 * - 명령 센터(Command Center)에서도 즉시 전환할 수 있게 등록합니다.
 */
export default function contribute(client: PluginClientContext) {
  function ToggleHostSidebarFooterButton(_props: PluginSidebarItemProps) {
    const isActive = useIsHostSidebarActive(client.sidebarView);
    return (
      <SidebarFooterIcon
        icon="Server"
        label={isActive ? "기본 사이드바로 전환" : "PC별 사이드바로 전환"}
        active={isActive}
        onPress={() => {
          void client.sidebarView.toggle(HOST_SIDEBAR_VIEW_ID);
        }}
      />
    );
  }

  const stopView = client.addSidebarView({
    id: HOST_SIDEBAR_VIEW_ID,
    title: "PC별 보기",
    description: "상단 PC 고정 탭과 호스트·폴더별 접이식 목록으로 워크스페이스를 분류합니다.",
    Component: HostSidebarView,
  });

  const stopFooterIcon = client.addSidebarFooterIcon({
    id: "toggle-host-sidebar",
    title: "PC별 사이드바",
    Component: ToggleHostSidebarFooterButton,
  });

  const stopCommand = client.addCommandCenterItem({
    id: "toggle-host-sidebar-cmd",
    title: "PC별 사이드바 보기 전환",
    icon: "Server",
    keywords: ["host", "pc", "sidebar", "호스트", "사이드바"],
    context: "global",
    onSelect() {
      void client.sidebarView.toggle(HOST_SIDEBAR_VIEW_ID);
    },
  });

  return () => {
    void stopCommand();
    void stopFooterIcon();
    void stopView();
  };
}
