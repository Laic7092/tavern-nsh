import { computed, List, Text, token, View } from "nsh";
import { Button, createNavStack, Input, NavStack } from "nsh/base";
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
import { pageSpacing, isCompact } from "../adaptation";
import { PageFrame } from "../components/PageFrame";
import { SectionTabs } from "../components/ui";
import { AppIcon } from "../icons";
import { toastSignal } from "../toast";
import { t } from "../i18n";

const FILTERS: { id: "all" | SearchKind; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "character", label: "角色" },
  { id: "chat", label: "聊天" },
  { id: "world", label: "世界书" },
  { id: "quickreply", label: "快捷回复" },
];

const KIND_LABELS: Record<SearchKind, string> = {
  character: "角色",
  chat: "聊天",
  world: "世界书",
  quickreply: "快捷回复",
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

  return (
    <NavStack testID="search-nav" class="flex-1" state={stack}>
      {() => (
        <PageFrame testID="search-page" title={t("shell.search")}>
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
                <View class="flex-row items-center gap-2">
                  <View class="flex-1">
                    <Input
                      testID="search-input"
                      accessibilityLabel="搜索"
                      value={searchQuery()}
                      placeholder="搜索角色、对话、世界书…"
                      returnKeyType="search"
                      autoFocus={!isCompact()}
                      onChange={(event: { value: string }) => searchQuery.set(event.value)}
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
                      {searchLoading() ? "搜索中…" : "搜索"}
                    </Text>
                  </Button>
                </View>

                <View class="gap-1.5">
                  <SectionTabs
                    testID="search-filters"
                    accessibilityLabel="搜索类型"
                    items={FILTERS.map((filter) => ({
                      value: filter.id,
                      label: filter.label,
                      testID: `search-filter-${filter.id}`,
                    }))}
                    value={searchKindFilter()}
                    onChange={(value) => searchKindFilter.set(value)}
                  />
                  {searchRan() ? (
                    <Text testID="search-count" class="px-1 text-xs text-muted-foreground">
                      找到 {searchResults().length} 条结果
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
                    <View class="items-center gap-2 py-16">
                      <View class="h-12 w-12 items-center justify-center rounded-2xl bg-muted">
                        <AppIcon
                          name="search"
                          size={22}
                          color={token("muted-foreground")}
                        />
                      </View>
                      <Text class="text-sm text-muted-foreground">
                        搜索角色、对话、世界书和快捷回复
                      </Text>
                    </View>
                  ) : filteredResults().length === 0 ? (
                    <View
                      testID="search-empty"
                      class="items-center gap-1 rounded-2xl border border-border bg-card py-12"
                    >
                      <Text class="text-sm text-muted-foreground">没有匹配的结果</Text>
                      <Text class="text-xs text-muted-foreground">
                        换一个关键词或类型试试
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
                            {KIND_LABELS[result().kind]}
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
