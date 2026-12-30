import type {
  PluginClientContext,
  PluginSidebarItemProps,
  PluginSidebarViewController,
} from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { SidebarFooterIcon } from "@getpaseo/plugin/client/ui";
import { useCallback, useSyncExternalStore } from "react";
import { HostSidebarView } from "./client/host-sidebar-view";
import { messages } from "./client/messages";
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

export default function contribute(client: PluginClientContext) {
  function ToggleHostSidebarFooterButton(_props: PluginSidebarItemProps) {
    const { t } = useTranslation(messages);
    const isActive = useIsHostSidebarActive(client.sidebarView);
    return (
      <SidebarFooterIcon
        icon="Server"
        label={t(isActive ? "entry.switchToDefault" : "entry.switchToHosts")}
        active={isActive}
        onPress={() => {
          void client.sidebarView.toggle(HOST_SIDEBAR_VIEW_ID);
        }}
      />
    );
  }

  const stopView = client.addSidebarView({
    id: HOST_SIDEBAR_VIEW_ID,
    title: messages.message("entry.viewTitle"),
    description: messages.message("entry.viewDescription"),
    Component: HostSidebarView,
  });

  const stopFooterIcon = client.addSidebarFooterIcon({
    id: "toggle-host-sidebar",
    title: messages.message("entry.toggleTitle"),
    Component: ToggleHostSidebarFooterButton,
  });

  const stopCommand = client.addCommandCenterItem({
    id: "toggle-host-sidebar-cmd",
    title: messages.message("entry.toggleCommand"),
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
