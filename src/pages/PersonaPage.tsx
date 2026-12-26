import { effect, signal, View } from "nsh";
import { config, messageOf, saveOptions } from "../store";
import {
  ActionButton,
  bindIOSHeaderAction,
  compact,
  Field,
  nativeIOSHeader,
  PageScaffold,
  SaveBar,
  SectionCard,
} from "../components/ui";
import { notify, toastSignal } from "../toast";

export function PersonaPage() {
  const initial = config();
  const userName = signal(initial.user_name || "User");
  const persona = signal(initial.persona || "");
  const saving = signal(false);
  const error = signal("");
  const pageNotice = signal("");

  toastSignal(() => error(), () => error.set(""), { tone: "error", testID: "persona-error" });

  toastSignal(() => pageNotice(), () => pageNotice.set(""), { testID: "persona-notice" });

  async function save() {
    if (saving()) return;
    saving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      await saveOptions({
        user_name: userName(),
        persona: persona(),
      });
      notify("用户人设已保存", { testID: "persona-notice" });
    } catch (caught) {
      error.set(`保存用户人设失败：${messageOf(caught)}`);
    } finally {
      saving.set(false);
    }
  }

  effect(() => {
    if (!nativeIOSHeader()) return;
    return bindIOSHeaderAction({
      key: "save-persona",
      label: saving() ? "保存中…" : "保存人设",
      disabled: saving(),
      onPress: () => void save(),
    });
  });

  return (
    <PageScaffold
      title="用户人设"
      testID="persona-panel"
      maxWidth={860}
      hideHeader
      footer={
        nativeIOSHeader() ? undefined : (
          <SaveBar>
            <View class="flex-1" />
            <ActionButton
              testID="save-persona"
              label={saving() ? "保存中…" : "保存人设"}
              tone="primary"
              size="lg"
              disabled={saving()}
              onPress={() => void save()}
              class={compact() ? "w-full" : ""}
            />
          </SaveBar>
        )
      }
    >

      <SectionCard title="你的身份">
        <Field
          label="用户名称"
          testID="persona-user-name"
          value={userName()}
          placeholder="User"
          onChange={(value) => userName.set(value)}
        />
        <Field
          label="用户人设"
          testID="persona-content"
          value={persona()}
          placeholder="例如：一名游历四方的旅人，随身带着一本旧笔记。"
          multiline
          minHeight={120}
          onChange={(value) => persona.set(value)}
        />
      </SectionCard>
    </PageScaffold>
  );
}
