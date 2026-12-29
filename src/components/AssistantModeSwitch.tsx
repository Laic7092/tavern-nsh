import { ActionButton } from "./ui";
import { BUILTIN_ASSISTANTS, isBuiltinAssistantCharacter } from "../roxy";
import {
  activeBuiltinAssistantMode,
  openBuiltinAssistant,
  selected,
  sending,
} from "../store";

export function AssistantModeSwitch() {
  const target = () => {
    if (!isBuiltinAssistantCharacter(selected())) return null;
    const current = activeBuiltinAssistantMode();
    if (!current) return null;
    return BUILTIN_ASSISTANTS.find((mode) => mode.key !== current.key) ?? null;
  };
  return (
    <If when={target() !== null}>
      <ActionButton
        testID={`assistant-mode-${target()!.key}`}
        label={target()!.name}
        tone="outline"
        disabled={sending()}
        class="h-7 px-2"
        accessibilityLabel={`切换到 ${target()!.name} 模式`}
        onPress={() => {
          const next = target();
          if (next) void openBuiltinAssistant(next);
        }}
      />
    </If>
  );
}
