import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useWorkspace, type WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { SidebarStyles } from "./sidebar-styles";

interface WorkspaceMenuProps {
  wsRef: WorkspaceRef;
  theme: PluginTheme;
  styles: SidebarStyles;
  onClose(): void;
}

type Step =
  | { kind: "actions" }
  | { kind: "rename" }
  | { kind: "archive"; warnings: readonly string[] };

/** 작업을 길게 눌렀을 때 여는 고정·이름 변경·보관 메뉴. */
export function WorkspaceMenu({ wsRef, theme, styles, onClose }: WorkspaceMenuProps) {
  const ws = useWorkspace(wsRef);
  const paseo = usePaseo();
  const toast = useToast();
  const [step, setStep] = useState<Step>({ kind: "actions" });
  const [draftTitle, setDraftTitle] = useState("");
  const [busy, setBusy] = useState(false);

  if (!ws) return null;

  const currentTitle = ws.title || ws.name;
  const isPinned = ws.pinnedAt !== null;
  const nextTitle = draftTitle.trim();

  /** action이 false를 돌려주면 메뉴를 열어 둡니다. */
  const run = async (action: () => Promise<boolean | void>) => {
    if (busy) return;
    setBusy(true);
    try {
      if ((await action()) !== false) onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "요청을 처리하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const togglePinned = () =>
    run(async () => {
      await paseo.workspaces.ref(wsRef).setPinned(!isPinned);
    });

  const rename = () =>
    run(async () => {
      await paseo.workspaces.ref(wsRef).setTitle(nextTitle);
    });

  const archive = (force: boolean) =>
    run(async () => {
      const result = await paseo.workspaces.ref(wsRef).archive({ force });
      if (result.archivedAt !== null) {
        toast.show("작업을 보관했습니다.", { variant: "success" });
        return true;
      }
      if (result.warnings?.length) {
        setStep({ kind: "archive", warnings: result.warnings.map((warning) => warning.message) });
        return false;
      }
      throw new Error(result.error ?? "작업을 보관하지 못했습니다.");
    });

  const renderAction = (icon: string, label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        minHeight: 48,
        paddingHorizontal: 12,
        gap: 12,
        borderRadius: 8,
        backgroundColor: pressed ? theme.colors.surface2 : "transparent",
        opacity: busy ? 0.5 : 1,
      })}
    >
      <Icon name={icon} size={18} color={theme.colors.foregroundMuted} />
      <Text style={styles.text.workspace}>{label}</Text>
    </Pressable>
  );

  const renderButton = (
    label: string,
    onPress: () => void,
    tone: "neutral" | "accent" | "danger",
    disabled = busy,
  ) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 8,
        borderWidth: tone === "accent" ? 0 : 1,
        borderColor: tone === "danger" ? theme.colors.statusDanger : theme.colors.border,
        backgroundColor: tone === "accent" ? theme.colors.accent : "transparent",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text
        style={[
          styles.text.workspace,
          tone === "accent" ? { color: theme.colors.accentForeground } : null,
          tone === "danger" ? { color: theme.colors.statusDanger } : null,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  const renderButtons = (confirm: ReactNode) => (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {renderButton("취소", onClose, "neutral")}
      {confirm}
    </View>
  );

  const renderStep = () => {
    switch (step.kind) {
      case "actions":
        return (
          <View>
            {renderAction(isPinned ? "PinOff" : "Pin", isPinned ? "고정 해제" : "고정", togglePinned)}
            {renderAction("Pencil", "이름 변경", () => {
              setDraftTitle(currentTitle);
              setStep({ kind: "rename" });
            })}
            {renderAction("Archive", "보관", () => setStep({ kind: "archive", warnings: [] }))}
          </View>
        );
      case "rename":
        return (
          <>
            <TextInput
              autoFocus
              accessibilityLabel="작업 이름"
              defaultValue={currentTitle}
              onChangeText={setDraftTitle}
              style={[
                styles.text.workspace,
                {
                  minHeight: 44,
                  paddingHorizontal: 12,
                  borderWidth: 1,
                  borderRadius: 8,
                  borderColor: theme.colors.border,
                },
              ]}
            />
            {renderButtons(
              renderButton("저장", rename, "accent", busy || !nextTitle || nextTitle === currentTitle),
            )}
          </>
        );
      case "archive": {
        const hasWarnings = step.warnings.length > 0;
        return (
          <>
            <Text style={styles.text.workspace}>
              {hasWarnings
                ? "보관하면 다음 내용이 중단되거나 사라집니다."
                : "작업을 목록에서 치우고 터미널을 닫습니다. Paseo가 이 작업용으로 만든 작업 폴더(worktree)는 삭제될 수 있습니다."}
            </Text>
            {step.warnings.map((message) => (
              <Text key={message} style={[styles.text.workspace, { color: theme.colors.statusDanger }]}>
                {message}
              </Text>
            ))}
            {renderButtons(
              renderButton(hasWarnings ? "그래도 보관" : "보관", () => archive(hasWarnings), "danger"),
            )}
          </>
        );
      }
    }
  };

  return (
    <Modal title={currentTitle} open onOpenChange={(open) => (open ? undefined : onClose())}>
      <Modal.Content>{renderStep()}</Modal.Content>
    </Modal>
  );
}
