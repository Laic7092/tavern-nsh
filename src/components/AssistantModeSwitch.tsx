import { ActionButton } from "./ui";
import { isBuiltinAssistantCharacter, nextBuiltinAssistantMode } from "../roxy";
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
    return nextBuiltinAssistantMode(current);
  };
  return (
    <If when={target() !== null}>
      <ActionButton
        testID={`assistant-mode-${target()!.key}`}
        label={target()!.name}
        icon="switch"
        hideLabel
        tone="ghost"
        disabled={sending()}
        hitSlop={4}
        class="h-8 w-8 rounded-lg px-0"
        accessibilityLabel={`切换到 ${target()!.name} 模式`}
        onPress={() => {
          const next = target();
          if (next) void openBuiltinAssistant(next);
        }}
      />
    </If>
  );
}
