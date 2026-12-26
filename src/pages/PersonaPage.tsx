import { effect, signal, View } from "nsh";
import { config, messageOf, saveOptions } from "../store";
import {
  ActionButton,
  bindIOSHeaderAction,
  compact,
  Field,
  nativeIOSHeader,
  NoticeBar,
  PageScaffold,
  SaveBar,
  SectionCard,
} from "../components/ui";

export function PersonaPage() {
  const initial = config();
  const userName = signal(initial.user_name || "User");
  const persona = signal(initial.persona || "");
  const saving = signal(false);
  const error = signal("");
  const pageNotice = signal("");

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
      pageNotice.set("用户人设已保存");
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
            <View class="flex-1 gap-2" style={{ minWidth: 180 }}>
              <NoticeBar testID="persona-error" message={error()} tone="error" />
              <NoticeBar testID="persona-notice" message={pageNotice()} />
            </View>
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
      {nativeIOSHeader() ? (
        <View class="gap-2">
          <NoticeBar testID="persona-error" message={error()} tone="error" />
          <NoticeBar testID="persona-notice" message={pageNotice()} />
        </View>
      ) : null}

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
