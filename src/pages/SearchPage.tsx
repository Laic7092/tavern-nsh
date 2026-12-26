import { computed, Scroll, Text, token, View } from "nsh";
import { Button, Input } from "nsh/base";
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
import { ActionButton, compact, NoticeBar } from "../components/ui";

const FILTERS: { id: "all" | SearchKind; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "character", label: "角色" },
  { id: "chat", label: "聊天" },
  { id: "world", label: "世界书" },
  { id: "quickreply", label: "快捷回复" },
];

export function SearchPage(props: { onClose?: () => void } = {}) {
  const filteredResults = computed(() => {
    const filter = searchKindFilter();
    const list = searchResults();
    if (filter === "all") return list;
    return list.filter((result) => result.kind === filter);
  });

  return (
    <View testID="search-panel" class="flex-1 flex-col bg-background">
      <View class="gap-3 px-4 pt-4">
        <View class="flex-row items-start justify-between gap-3">
          <View class="flex-1 gap-0.5">
            <Text class="text-lg font-semibold text-foreground">全局搜索</Text>
            <Text class="text-xs text-muted-foreground">
              搜索角色、聊天记录、世界书条目与快捷回复内容
            </Text>
          </View>
          {props.onClose ? (
            <ActionButton
              testID="search-close"
              label="关闭"
              onPress={props.onClose}
            />
          ) : null}
        </View>

        <View class="flex-row items-center gap-2">
          <View class="flex-1">
            <Input
              testID="search-input"
              accessibilityLabel="搜索内容"
              value={searchQuery()}
              placeholder="输入关键词，例如角色名、对话片段或世界书设定…"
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

        <View class="flex-row flex-wrap items-center gap-2">
          <Each of={FILTERS} key={(filter) => filter.id}>
            {(filter) => (
              <Button
                testID={`search-filter-${filter().id}`}
                onPress={() => searchKindFilter.set(filter().id)}
                class="rounded-lg px-3 py-1.5 active:opacity-70"
                style={{
                  backgroundColor:
                    searchKindFilter() === filter().id
                      ? token("primary")
                      : token("muted"),
                }}
              >
                <Text
                  class="text-xs font-medium"
                  style={{
                    color:
                      searchKindFilter() === filter().id
                        ? token("primary-foreground")
                        : token("muted-foreground"),
                  }}
                >
                  {filter().label}
                </Text>
              </Button>
            )}
          </Each>
          {searchRan() ? (
            <Text testID="search-count" class="text-xs text-muted-foreground">
              找到 {searchResults().length} 条结果
            </Text>
          ) : null}
        </View>
        {searchError() ? (
          <NoticeBar testID="search-error" message={searchError()} tone="error" />
        ) : null}
      </View>

      <Scroll class="flex-1">
        <View
          class="gap-2"
          style={{
            paddingLeft: compact() ? 16 : 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 24,
          }}
        >
          {searchRan() && filteredResults().length === 0 ? (
            <View
              testID="search-empty"
              class="items-center gap-1 rounded-2xl border border-border bg-card py-12"
            >
              <Text class="text-sm text-muted-foreground">没有匹配的结果</Text>
              <Text class="text-xs text-muted-foreground">
                换一个关键词或类型试试
              </Text>
            </View>
          ) : null}
          <Each of={filteredResults()} key={(result) => result.id}>
            {(result, index) => (
              <View
                testID={`search-result-${index()}`}
                class="gap-2 rounded-2xl border border-border bg-card p-4"
              >
                <View class="flex-row items-start gap-3">
                  <View class="flex-1 gap-0.5">
                    <Text class="text-sm font-semibold text-card-foreground">
                      {result().title}
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      {result().subtitle}
                    </Text>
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
                <Text class="text-sm text-card-foreground">
                  {result().snippet}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
