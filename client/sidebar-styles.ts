import type { PluginTheme } from "@getpaseo/plugin";
import type { TextStyle } from "react-native";
import type { HostBadgeTone } from "../shared/host-sidebar";

const DEFAULT_FONT_SIZE = { sm: 12, base: 14, lg: 16 };

export interface SidebarStyles {
  readonly text: Record<"host" | "folder" | "workspace" | "tab" | "meta", TextStyle>;
  readonly rowHeight: number;
  readonly hostRowHeight: number;
  readonly tabHeight: number;
  /** 상태 점과 폴더 아이콘이 공유하는 왼쪽 칸. 폴더명과 작업명의 시작선을 맞춥니다. */
  readonly leadingWidth: number;
}

/**
 * Paseo 기본 사이드바와 같은 글씨 기준(작업명 base, 폴더명 한 단계 작은 회색)을 씁니다.
 * 앱의 글씨 크기 설정을 키우면 줄 높이도 같은 비율로 커집니다.
 */
export function createSidebarStyles(theme: PluginTheme, compact: boolean): SidebarStyles {
  const { sm, base, lg } = theme.fontSize ?? DEFAULT_FONT_SIZE;
  const { foreground, foregroundMuted } = theme.colors;
  const ratio = Math.max(1, base / DEFAULT_FONT_SIZE.base);
  const scale = (value: number) => Math.round(value * ratio);

  return {
    text: {
      host: { color: foreground, fontSize: lg, lineHeight: scale(22), fontWeight: "700" },
      folder: {
        color: foregroundMuted,
        fontSize: base - 1,
        lineHeight: scale(18),
        fontWeight: "600",
      },
      workspace: { color: foreground, fontSize: base, lineHeight: scale(20), fontWeight: "400" },
      tab: { color: foregroundMuted, fontSize: base, lineHeight: scale(20), fontWeight: "500" },
      meta: { color: foregroundMuted, fontSize: sm, lineHeight: scale(16), fontWeight: "500" },
    },
    rowHeight: scale(compact ? 38 : 30),
    hostRowHeight: scale(compact ? 42 : 34),
    tabHeight: scale(compact ? 34 : 28),
    leadingWidth: scale(16),
  };
}

export function getToneColor(tone: HostBadgeTone, theme: PluginTheme): string {
  switch (tone) {
    case "danger":
      return theme.colors.statusDanger;
    case "warning":
      return theme.colors.statusWarning;
    case "accent":
      // accent는 배경용 색이라 어두운 테마에서 글씨로 쓰면 읽기 어렵습니다.
      return theme.colors.statusSuccess;
    case "muted":
      return theme.colors.foregroundMuted;
  }
}
