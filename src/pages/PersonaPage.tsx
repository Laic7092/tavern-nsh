import { signal, Text, View } from "nsh";
import { config, messageOf, saveOptions } from "../store";
import {
  ActionButton,
  compact,
  Field,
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

  return (
    <PageScaffold
      title="用户人设"
      description="设置你在对话中的名字与身份。这里只描述“你”，不会修改角色卡或提示词预设。"
      testID="persona-panel"
      maxWidth={860}
      hideHeader
      footer={
        <SaveBar>
          <View class="flex-1 gap-2" style={{ minWidth: 180 }}>
            <NoticeBar testID="persona-error" message={error()} tone="error" />
            <NoticeBar testID="persona-notice" message={pageNotice()} />
            {!error() && !pageNotice() ? (
              <Text class="text-xs text-muted-foreground">
                名称会替换 {"{{user}}"}，人设会作为固定前缀写入发给模型的消息。
              </Text>
            ) : null}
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
      }
    >
      <View testID="persona-guide" class="gap-1 rounded-2xl border border-border bg-card p-4">
        <Text class="text-sm font-medium text-card-foreground">
          用户人设和角色卡是两回事
        </Text>
        <Text class="text-xs text-muted-foreground">
          角色卡描述角色。这里填写的是玩家的名字与背景，会进入提示词里的用户人设层，用于替换 {"{{user}}"} 并帮助角色理解你是谁。
        </Text>
      </View>

      <SectionCard
        title="你的身份"
        description="会用于所有角色和聊天；修改后点击底部「保存人设」生效。"
      >
        <Field
          label="用户名称"
          testID="persona-user-name"
          value={userName()}
          placeholder="User"
          hint="用于替换提示词里的 {{user}}，也用于新建聊天的用户名"
          onChange={(value) => userName.set(value)}
        />
        <Field
          label="用户人设"
          testID="persona-content"
          value={persona()}
          placeholder="例如：一名游历四方的旅人，随身带着一本旧笔记。"
          hint="留空则不注入用户人设；描述越具体，角色越容易记住你的身份"
          multiline
          minHeight={120}
          onChange={(value) => persona.set(value)}
        />
      </SectionCard>
    </PageScaffold>
  );
}
