import { effect, List, signal, Text, View } from "nsh";
import {
  config,
  deletePersona,
  loadPersonas,
  loadWorldBooks,
  messageOf,
  savePersona,
  setActivePersona,
  worldBooks,
} from "../store";
import type { Persona, PersonaLibrary } from "../types";
import { ActionButton, AppSelect, confirmDelete, Field, ItemContextMenu, MoreMenu, PageScaffold, SectionCard, SettingsGroup } from "../components/ui";
import { LibrarySectionFrame } from "../components/LibrarySectionFrame";
import { IconTile, SectionHeader } from "../components/ui";
import { AppIcon } from "../icons";
import { layout, surface, type } from "../styles";
import { toastSignal } from "../toast";
import type { HeaderAction } from "../headerActions";
import { isCompact } from "../adaptation";

function initialLibrary(): PersonaLibrary {
  const cfg = config();
  return {
    active_id: cfg.active_persona_id ?? cfg.personas?.[0]?.id ?? null,
    personas: cfg.personas ?? [],
  };
}

export function PersonaPage() {
  const library = signal<PersonaLibrary>(initialLibrary());
  const selectedId = signal("");
  const userName = signal("");
  const description = signal("");
  const worldBook = signal("");
  const savedUserName = signal("");
  const savedDescription = signal("");
  const savedWorldBook = signal("");
  const saving = signal(false);
  const error = signal("");

  toastSignal(() => error(), () => error.set(""), {
    tone: "error",
    testID: "persona-error",
  });

  function applyPersona(persona: Persona | null) {
    if (!persona) {
      selectedId.set("");
      userName.set("");
      description.set("");
      worldBook.set("");
      savedUserName.set("");
      savedDescription.set("");
      savedWorldBook.set("");
      return;
    }
    selectedId.set(persona.id);
    userName.set(persona.name);
    description.set(persona.description);
    worldBook.set(persona.world_book ?? "");
    savedUserName.set(persona.name);
    savedDescription.set(persona.description);
    savedWorldBook.set(persona.world_book ?? "");
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  function queueSave(delay = 500) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      void persist();
    }, delay);
  }

  async function persist(explicit = false) {
    const id = selectedId();
    if (!id) return true;
    const nextName = userName().trim();
    const nextDescription = description();
    const nextWorldBook = worldBook().trim();
    if (
      !explicit &&
      nextName === savedUserName() &&
      nextDescription === savedDescription() &&
      nextWorldBook === savedWorldBook()
    ) {
      return true;
    }
    if (saving()) {
      if (!explicit) queueSave(200);
      return false;
    }
    saving.set(true);
    error.set("");
    try {
      const next = await savePersona({
        id,
        name: nextName,
        description: nextDescription,
        world_book: nextWorldBook,
      });
      library.set(next);
      const savedPersona = next.personas.find((persona) => persona.id === id);
      const savedName = savedPersona?.name ?? nextName;
      const savedDescriptionValue =
        savedPersona?.description ?? nextDescription;
      const savedWorldBookValue = savedPersona?.world_book ?? nextWorldBook;
      savedUserName.set(savedName);
      savedDescription.set(savedDescriptionValue);
      savedWorldBook.set(savedWorldBookValue);
      if (userName() !== savedName) userName.set(savedName);
      return true;
    } catch (caught) {
      error.set(`保存用户人设失败：${messageOf(caught)}`);
      return false;
    } finally {
      saving.set(false);
      if (
        userName().trim() !== savedUserName() ||
        description() !== savedDescription() ||
        worldBook().trim() !== savedWorldBook()
      ) {
        queueSave(500);
      }
    }
  }

  const initial = initialLibrary();
  applyPersona(
    initial.personas.find((persona) => persona.id === initial.active_id) ??
      initial.personas[0] ??
      null,
  );

  async function load() {
    try {
      const current = await loadPersonas();
      library.set(current);
      const active =
        current.personas.find((persona) => persona.id === selectedId()) ??
        current.personas.find((persona) => persona.id === current.active_id) ??
        current.personas[0] ??
        null;
      if (!savedUserName() && !savedDescription()) applyPersona(active);
    } catch (caught) {
      error.set(`读取用户人设失败：${messageOf(caught)}`);
    }
  }
  void load();
  void loadWorldBooks();

  effect(() => {
    const nextName = userName();
    const nextDescription = description();
    const nextWorldBook = worldBook();
    if (!selectedId()) return;
    if (
      nextName === savedUserName() &&
      nextDescription === savedDescription() &&
      nextWorldBook === savedWorldBook()
    ) {
      return;
    }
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
      void persist(true);
    };
  });

  async function switchTo(id: string) {
    if (id === selectedId()) return;
    await persist(true);
    const persona = library().personas.find((item) => item.id === id) ?? null;
    applyPersona(persona);
  }

  async function createPersona() {
    await persist(true);
    try {
      const existingNames = new Set(library().personas.map((item) => item.name));
      let index = library().personas.length + 1;
      let name = `新人设 ${index}`;
      while (existingNames.has(name)) {
        index += 1;
        name = `新人设 ${index}`;
      }
      const before = new Set(library().personas.map((item) => item.id));
      const next = await savePersona({
        name,
        description: "",
        color: "#0088FF",
      });
      library.set(next);
      const created =
        next.personas.find((persona) => !before.has(persona.id)) ??
        next.personas[next.personas.length - 1] ??
        null;
      applyPersona(created);
    } catch (caught) {
      error.set(`创建人设失败：${messageOf(caught)}`);
    }
  }

  async function duplicatePersona(persona: Persona) {
    await persist(true);
    try {
      const before = new Set(library().personas.map((item) => item.id));
      const next = await savePersona({
        name: `${persona.name} 副本`,
        description: persona.description,
        avatar: persona.avatar,
        color: persona.color,
        world_book: persona.world_book ?? "",
      });
      library.set(next);
      const created =
        next.personas.find((item) => !before.has(item.id)) ??
        next.personas[next.personas.length - 1] ??
        null;
      applyPersona(created);
    } catch (caught) {
      error.set(`复制人设失败：${messageOf(caught)}`);
    }
  }

  async function activatePersona(persona: Persona) {
    await persist(true);
    try {
      const next = await setActivePersona(persona.id);
      library.set(next);
    } catch (caught) {
      error.set(`切换人设失败：${messageOf(caught)}`);
    }
  }

  async function removePersona(persona: Persona) {
    const ok = await confirmDelete({
      title: "删除人设",
      description: `删除人设「${persona.name || "未命名"}」后无法恢复。`,
    });
    if (!ok) return;
    await persist(true);
    try {
      const next = await deletePersona(persona.id);
      library.set(next);
      const target =
        next.personas.find((item) => item.id === next.active_id) ??
        next.personas[0] ??
        null;
      applyPersona(target);
    } catch (caught) {
      error.set(`删除人设失败：${messageOf(caught)}`);
    }
  }

  const sortedPersonas = () => {
    const activeId = library().active_id;
    return [...library().personas].sort(
      (left, right) =>
        Number(right.id === activeId) - Number(left.id === activeId) ||
        left.name.localeCompare(right.name),
    );
  };

  function personaNewAction(): HeaderAction {
    return {
      key: "persona-new",
      testID: "persona-new",
      label: "新建人设",
      icon: "add",
      onPress: () => void createPersona(),
    };
  }

  return (
    <LibrarySectionFrame
      testID="persona"
      title="用户人设"
      primaryAction={personaNewAction}
    >
    <PageScaffold testID="persona-panel" maxWidth={860}>
      <View class="gap-(--space-2)">
        <SectionHeader title="人设库" />
        <SettingsGroup>
        <List
          viewport="parent"
          each={sortedPersonas()}
          keyExtractor={(persona) => persona.id}
          estimatedItemSize={56}
          separator={<View class={surface.insetSeparator} />}
          contentClass="pb-0"
        >
          {(persona) => {
            const active = () => library().active_id === persona().id;
            const selected = () => selectedId() === persona().id;
            return (
              <ItemContextMenu
                testID={`persona-context-menu-${persona().id}`}
                actions={[
                  { id: "edit", label: "编辑人设", testID: `persona-context-edit-${persona().id}` },
                  ...(!active()
                    ? [
                        {
                          id: "activate",
                          label: "设为默认",
                          testID: `persona-context-activate-${persona().id}`,
                        },
                      ]
                    : []),
                  { id: "duplicate", label: "复制人设", testID: `persona-context-duplicate-${persona().id}` },
                  {
                    id: "delete",
                    label: "删除人设…",
                    testID: `persona-context-delete-${persona().id}`,
                    destructive: true,
                    disabled: library().personas.length <= 1,
                  },
                ]}
                onSelect={(id) => {
                  const current = persona();
                  if (id === "edit") void switchTo(current.id);
                  if (id === "activate") void activatePersona(current);
                  if (id === "duplicate") void duplicatePersona(current);
                  if (id === "delete") void removePersona(current);
                }}
                trigger={
              <View
                testID={`persona-row-${persona().id}`}
                class={`min-h-12 flex-row flex-wrap items-center gap-(--space-2) px-4 py-(--space-2) active:opacity-75 ${
                  selected() && !isCompact() ? "bg-selection" : "bg-card"
                }`}
              >
                <IconTile
                  icon="persona"
                  tone={active() ? "blue" : "gray"}
                />
                <ActionButton
                  testID={`persona-edit-${persona().id}`}
                  label={persona().name || "未命名"}
                  accessibilityLabel={`编辑人设 ${persona().name || "未命名"}`}
                  tone="ghost"
                  class="px-0"
                  onPress={() => void switchTo(persona().id)}
                />
                {active() ? (
                  <View class="rounded-full bg-primary-soft px-(--space-2) py-0.5">
                    <Text class={`${type.caption1} font-semibold text-primary`}>
                      默认
                    </Text>
                  </View>
                ) : (
                  <ActionButton
                    testID={`persona-activate-${persona().id}`}
                    label="设为默认"
                    accessibilityLabel={`设 ${persona().name} 为默认人设`}
                    tone="outline"
                    onPress={() => void activatePersona(persona())}
                  />
                )}
                <View class="flex-1" />
                <MoreMenu
                  testID={`persona-more-${persona().id}`}
                  accessibilityLabel={`更多人设操作 ${persona().name}`}
                  tone="ghost"
                  items={[
                    {
                      id: "duplicate",
                      label: "复制",
                      testID: `persona-duplicate-${persona().id}`,
                    },
                    {
                      id: "delete",
                      label: "删除",
                      testID: `persona-delete-${persona().id}`,
                      destructive: true,
                      disabled: library().personas.length <= 1,
                    },
                  ]}
                  onSelect={(id) => {
                    if (id === "duplicate") void duplicatePersona(persona());
                    if (id === "delete") void removePersona(persona());
                  }}
                />
              </View>
                }
              />
            );
          }}
        </List>
        </SettingsGroup>
        {library().personas.length === 0 ? (
          <Text class={`px-4 py-4 text-center ${type.footnote} text-secondary-label`}>还没有人设</Text>
        ) : null}
      </View>

      <SectionCard title="编辑当前人设">
        <Field
          inline
          label="用户名称"
          testID="persona-user-name"
          value={userName()}
          placeholder="User"
          onChange={(value) => userName.set(value)}
        />
        <Field
          label="用户人设"
          testID="persona-content"
          value={description()}
          placeholder="用户人设描述"
          multiline
          minHeight={120}
          onChange={(value) => description.set(value)}
        />
        <View class="gap-1.5">
          <Text class={`${type.footnote} font-medium text-secondary-label`}>
            Persona 世界书
          </Text>
          <AppSelect
            testID="persona-world-book"
            triggerTestID="persona-world-book-select"
            pickerTitle="选择 Persona 世界书"
            items={[
              { value: "", title: "不绑定" },
              ...worldBooks().map((book) => ({
                value: book.file_id,
                title: book.name,
              })),
            ]}
            value={worldBook() || ""}
            accessibilityLabel="选择 Persona 世界书"
            placeholder="不绑定"
            onChange={(event) => {
              if (event.value !== null) worldBook.set(event.value);
            }}
          />
        </View>
      </SectionCard>
    </PageScaffold>
    </LibrarySectionFrame>
  );
}
