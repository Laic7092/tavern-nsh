import { computed, List, Text, token, View } from "nsh";
import { Button, createNavStack, Input, NavStack } from "nsh/base";
import { closeOverlay } from "../store";
import {
  openSearchResult,
  runGlobalSearch,
  searchError,
  searchKindFilter,
  searchLoading,
  searchQuery,
  searchRan,
  searchResults,
  type SearchKind,
} from "../search";
import { COMMAND_ENTRIES, runCommandEntry } from "../commands";
import { pageSpacing, isCompact } from "../adaptation";
import { PageFrame } from "../components/PageFrame";
import { ActionButton } from "../components/ui";
import { AppIcon } from "../icons";
import { toastSignal } from "../toast";
import { t } from "../i18n";

const QUICK_COMMAND_IDS = [
  "action-character-detail",
  "page-library-characters",
  "page-library-worldinfo",
  "page-library-prompts",
  "page-library-persona",
  "page-library-quickreplies",
  "page-settings-model",
  "page-settings-data",
];

const FILTERS: { id: "all" | SearchKind; labelKey: string }[] = [
  { id: "all", labelKey: "search.kindAll" },
  { id: "character", labelKey: "search.kindCharacter" },
  { id: "chat", labelKey: "search.kindChat" },
  { id: "world", labelKey: "search.kindWorld" },
  { id: "quickreply", labelKey: "search.kindQuickReply" },
];

const KIND_LABEL_KEYS: Record<SearchKind, string> = {
  character: "search.kindCharacter",
  chat: "search.kindChat",
  world: "search.kindWorld",
  quickreply: "search.kindQuickReply",
};

export function SearchPage() {
  toastSignal(() => searchError(), () => searchError.set(""), { tone: "error", testID: "search-error" });
  const stack = createNavStack(["root"]);
  const spacing = pageSpacing;

  const filteredResults = computed(() => {
    const filter = searchKindFilter();
    const list = searchResults();
    if (filter === "all") return list;
    return list.filter((result) => result.kind === filter);
  });

  const matchingCommands = computed(() => {
    const raw = searchQuery().trim().toLowerCase();
    if (raw === "") {
      return COMMAND_ENTRIES.filter(
        (entry) =>
          entry.id !== "action-search" &&
          QUICK_COMMAND_IDS.includes(entry.id),
      );
    }
    return COMMAND_ENTRIES.filter((entry) => {
      if (entry.id === "action-search") return false;
      const haystack = [
        t(entry.labelKey),
        t(entry.detailKey),
        ...entry.keywords,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(raw);
    });
  });

  function changeQuery(value: string) {
    searchQuery.set(value);
    if (searchRan()) searchRan.set(false);
  }

  function quickJumpBlock() {
    if (searchRan() || matchingCommands().length === 0) return null;
    return (
      <View testID="search-commands" class="gap-2 pb-4 pt-1">
        <Text class="px-1 text-xs font-medium text-muted-foreground">
          {t("search.quickJump")}
        </Text>
        <View class="flex-row flex-wrap gap-2">
          <Each of={matchingCommands()} key={(entry) => entry.id}>
            {(entry) => (
              <Button
                testID={`search-command-${entry().id}`}
                accessibilityLabel={t(entry().labelKey)}
                onPress={() => runCommandEntry(entry().id)}
                class="flex-row items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 active:opacity-80"
                style={{ width: isCompact() ? "100%" : "48%" }}
              >
                <AppIcon
                  name={entry().icon}
                  size={16}
                  color={token("primary")}
                />
                <View class="flex-1 gap-0.5">
                  <Text
                    class="text-left text-xs font-medium text-card-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {t(entry().labelKey)}
                  </Text>
                  <Text
                    class="text-left text-[11px] text-muted-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {t(entry().detailKey)}
                  </Text>
                </View>
                <Text class="text-xs text-muted-foreground">›</Text>
              </Button>
            )}
          </Each>
        </View>
      </View>
    );
  }

  return (
    <NavStack testID="search-nav" class="flex-1" state={stack}>
      {() => (
        <PageFrame testID="search-page" title={t("shell.search")} onBack={closeOverlay} backTestID="search-back" rootBack>
          <View testID="search-panel" class="flex-1 flex-col bg-background">
            <View class="border-b border-border bg-card">
              <View
                class="gap-3"
                style={{
                  alignSelf: "center",
                  width: "100%",
                  maxWidth: 860,
                  paddingLeft: spacing().x,
                  paddingRight: spacing().x,
                  paddingTop: spacing().top,
                  paddingBottom: spacing().sectionBottom,
                }}
              >
                <View class="gap-1">
                  <Text class="text-sm font-semibold text-card-foreground">
                    {t("shell.search")}
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    {t("search.subtitle")}
                  </Text>
                </View>
                <View class="flex-row items-center gap-2">
                  <View class="flex-1">
                    <Input
                      testID="search-input"
                      accessibilityLabel={t("shell.search")}
                      value={searchQuery()}
                      placeholder={t("search.placeholder")}
                      returnKeyType="search"
                      autoFocus={!isCompact()}
                      onChange={(event: { value: string }) => changeQuery(event.value)}
                      onSubmit={() => void runGlobalSearch()}
                      class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </View>
                  <Button
                    testID="search-button"
                    disabled={searchLoading()}
                    onPress={() => void runGlobalSearch()}
                    class="h-10 items-center justify-center rounded-xl px-5 active:opacity-80 disabled:opacity-50"
                    style={{ backgroundColor: token("primary") }}
                  >
                    <Text
                      class="text-sm font-medium"
                      style={{ color: token("primary-foreground") }}
                    >
                      {searchLoading() ? t("search.running") : t("shell.search")}
                    </Text>
                  </Button>
                </View>

                <View class="gap-1.5">
                  <View
                    testID="search-filters"
                    class="flex-row flex-wrap items-center gap-1.5"
                  >
                    <Each of={FILTERS} key={(filter) => filter.id}>
                      {(filter) => (
                        <ActionButton
                          testID={`search-filter-${filter().id}`}
                          label={t(filter().labelKey)}
                          tone={
                            searchKindFilter() === filter().id
                              ? "primary"
                              : "outline"
                          }
                          selected={searchKindFilter() === filter().id}
                          onPress={() => searchKindFilter.set(filter().id)}
                        />
                      )}
                    </Each>
                  </View>
                  {searchRan() ? (
                    <Text testID="search-count" class="px-1 text-xs text-muted-foreground">
                      {t("search.count", { count: searchResults().length })}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>

            <View
              class="flex-1 flex-col"
              style={{
                alignSelf: "center",
                width: "100%",
                maxWidth: 860,
                paddingLeft: spacing().x,
                paddingRight: spacing().x,
              }}
            >
              <List
                testID="search-results"
                each={filteredResults()}
                keyExtractor={(result) => result.id}
                estimatedItemSize={120}
                class="flex-1"
                contentClass="gap-2 py-3 pb-20"
                header={
                  !searchRan() ? (
                    <View class="gap-2">
                      {quickJumpBlock()}
                      {searchQuery().trim() === "" ? (
                        <View class="items-center gap-2 py-10">
                          <View class="h-12 w-12 items-center justify-center rounded-2xl bg-muted">
                            <AppIcon
                              name="search"
                              size={22}
                              color={token("muted-foreground")}
                            />
                          </View>
                          <Text class="text-sm text-muted-foreground">
                            {t("search.emptyHint")}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : filteredResults().length === 0 ? (
                    <View
                      testID="search-empty"
                      class="items-center gap-1 rounded-2xl border border-border bg-card py-12"
                    >
                      <Text class="text-sm text-muted-foreground">{t("search.noResults")}</Text>
                      <Text class="text-xs text-muted-foreground">
                        {t("search.noResultsHint")}
                      </Text>
                    </View>
                  ) : undefined
                }
              >
                {(result, index) => (
                  <View
                    testID={`search-result-${index()}`}
                    class="gap-2.5 rounded-2xl border border-border bg-card p-3.5"
                  >
                    <View class="flex-row items-start gap-3">
                      <View class="flex-1 gap-1">
                        <View class="flex-row items-center gap-2">
                          <Text class="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                            {t(KIND_LABEL_KEYS[result().kind])}
                          </Text>
                          <Text
                            class="flex-1 text-sm font-semibold text-card-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {result().title}
                          </Text>
                        </View>
                        {result().subtitle ? (
                          <Text
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 2 }}
                          >
                            {result().subtitle}
                          </Text>
                        ) : null}
                      </View>
                      <Button
                        testID={`search-open-${index()}`}
                        onPress={() => void openSearchResult(result())}
                        class="rounded-lg px-3 py-1.5 active:opacity-70"
                        style={{ backgroundColor: token("primary") }}
                      >
                        <Text
                          class="text-xs font-medium"
                          style={{ color: token("primary-foreground") }}
                        >
                          打开
                        </Text>
                      </Button>
                    </View>
                    {result().snippet ? (
                      <Text
                        class="text-sm text-card-foreground"
                        style={{ numberOfLines: 4 }}
                      >
                        {result().snippet}
                      </Text>
                    ) : null}
                  </View>
                )}
              </List>
            </View>
          </View>
        </PageFrame>
      )}
    </NavStack>
  );
}
