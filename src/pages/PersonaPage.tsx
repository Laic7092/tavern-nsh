import { effect, signal } from "nsh";
import { config, messageOf, saveOptions } from "../store";
import { Field, PageScaffold, SectionCard } from "../components/ui";
import { notify, toastSignal } from "../toast";

export function PersonaPage() {
  const initial = config();
  const userName = signal(initial.user_name || "User");
  const persona = signal(initial.persona || "");
  const savedUserName = signal(initial.user_name || "User");
  const savedPersona = signal(initial.persona || "");
  const saving = signal(false);
  const error = signal("");
  const pageNotice = signal("");

  toastSignal(() => error(), () => error.set(""), {
    tone: "error",
    testID: "persona-error",
  });

  toastSignal(() => pageNotice(), () => pageNotice.set(""), {
    testID: "persona-notice",
  });

  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  function queueSave(delay = 500) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      void persist();
    }, delay);
  }

  async function persist() {
    const nextUser = userName();
    const nextPersona = persona();
    if (nextUser === savedUserName() && nextPersona === savedPersona()) return;
    if (saving()) {
      queueSave(200);
      return;
    }
    saving.set(true);
    error.set("");
    pageNotice.set("");
    try {
      await saveOptions({
        user_name: nextUser,
        persona: nextPersona,
      });
      savedUserName.set(nextUser);
      savedPersona.set(nextPersona);
      notify("用户人设已保存", { testID: "persona-notice" });
    } catch (caught) {
      error.set(`保存用户人设失败：${messageOf(caught)}`);
    } finally {
      saving.set(false);
      if (
        userName() !== savedUserName() ||
        persona() !== savedPersona()
      ) {
        queueSave(500);
      }
    }
  }

  effect(() => {
    const nextUser = userName();
    const nextPersona = persona();
    if (nextUser === savedUserName() && nextPersona === savedPersona()) return;
    queueSave(500);
    return () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
      }
    };
  });

  effect(() => {
    return () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
      }
      void persist();
    };
  });

  return (
    <PageScaffold
      title="用户人设"
      testID="persona-panel"
      maxWidth={860}
      hideHeader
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
