export interface CharacterAsset {
  type: string;
  uri: string;
  name: string;
  ext: string;
}

export interface CharacterItem {
  shallow: boolean;
  name: string;
  avatar: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  mes_example: string;
  creator: string;
  creator_notes: string;
  character_version: string;
  tags: string[];
  system_prompt: string;
  post_history_instructions: string;
  alternate_greetings: string[];
  character_book: unknown | null;
  extensions?: unknown;
  fav?: boolean;
  talkativeness?: number;
  create_date?: string;
  spec?: string;
  spec_version?: string;
  nickname?: string;
  creator_notes_multilingual?: Record<string, string>;
  source?: string[];
  group_only_greetings?: string[];
  assets?: CharacterAsset[];
  creation_date?: number | null;
  modification_date?: number | null;
  /** Present only on virtual group-chat targets constructed in the UI. */
  group_id?: string;
  group_members?: number;
}

export interface CharacterFields {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  mes_example: string;
  system_prompt: string;
  post_history_instructions: string;
  creator_notes: string;
  tags: string[];
  alternate_greetings?: string[];
  fav?: boolean;
  nickname?: string;
  creator_notes_multilingual?: Record<string, string>;
  source?: string[];
  group_only_greetings?: string[];
  assets?: CharacterAsset[];
  spec?: string;
}

export type MessageVisibility = "visible" | "hidden" | "prompt_only";

export interface ChatItem {
  file_name: string;
  chat_items: number;
  last_message: string;
  last_message_date: number;
  snippet?: string;
  chat_id?: string | null;
  parent_id?: string | null;
  branch_index?: number | null;
  branch_label?: string | null;
  path?: string;
}

export interface MessageAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  data_url?: string | null;
  path?: string | null;
  source?: string | null;
  prompt?: string | null;
  model?: string | null;
  [key: string]: unknown;
}

export interface MessageTranslation {
  text: string;
  target_language?: string;
  model?: string;
  created_at?: number;
}

export interface MessageUsage {
  prompt_tokens?: number;
  cached_tokens?: number;
  completion_tokens?: number;
  /** Cached prompt tokens divided by total prompt tokens, 0..1. */
  cache_hit_rate?: number;
}

export interface ChatMessageExtra {
  swipe_id?: number | null;
  swipes?: string[] | null;
  visibility?: MessageVisibility | string | null;
  attachments?: MessageAttachment[] | null;
  translation?: MessageTranslation | null;
  reasoning?: string | null;
  token_probabilities?: TokenProbabilityEntry[] | null;
  usage?: MessageUsage | null;
  emotion?: string | null;
  [key: string]: unknown;
}

export interface TokenAlternative {
  token: string;
  logprob: number;
  probability: number;
}

export interface TokenProbabilityEntry {
  token: string;
  logprob: number;
  probability: number;
  top?: TokenAlternative[];
}

export interface ChatMessage {
  name: string;
  is_user: boolean;
  is_system: boolean;
  mes: string;
  send_date?: string;
  extra?: ChatMessageExtra;
  /** Transcript entry discriminator: "message" (default), "reasoning", "tool_call", or "tool_result". */
  entry_type?: "message" | "reasoning" | "tool_call" | "tool_result" | string;
  tool_call_id?: string;
  tool_name?: string;
  arguments?: string;
  content?: string;
  ok?: boolean;
  /** Set on live streaming transcript entries before they are persisted. */
  streaming?: boolean;
  /** Effective visibility derived by the Rust domain layer. */
  visibility: MessageVisibility;
  /** Whether the message is included in prompt assembly. */
  prompt_visible: boolean;
  /** Whether the message is shown in the normal transcript. */
  display_visible: boolean;
  /** Regex placement for display scripts (user input / AI output). */
  display_placement: number;
  /** Regex depth for display scripts (0 = latest message). */
  display_depth: number;
}

export interface ChatData {
  character_name: string;
  user_name: string;
  file_name: string;
  messages: ChatMessage[];
  /** Target message index for "continue", or null when a new reply is appended. */
  continuation_target_index?: number | null;
  create_date?: string;
  chat_id?: string | null;
  parent_id?: string | null;
  branch_index?: number | null;
  branch_label?: string | null;
  group_id?: string;
  group_name?: string;
  group_speaker?: string;
  group?: Record<string, unknown>;
  summary?: string;
  summary_updated_at?: string;
  variables?: Record<string, string>;
  checkpoint_count?: number;
}

export interface ChatCheckpointItem {
  id: string;
  name: string;
  created_at: string;
  message_count: number;
  message_index: number;
  preview: string;
}

export interface WorldInfoSettings {
  activation: "static" | "keyword";
  scan_depth: number;
  include_names: boolean;
  recursive: boolean;
  max_recursion: number;
  case_sensitive: boolean;
  match_whole_words: boolean;
  budget_chars: number | null;
  seed: number | null;
  entry_format: string | null;
  separator: string;
}

export type RegexTarget = "user" | "ai" | "both";

export interface RegexScript {
  id: string;
  name: string;
  find: string;
  replace: string;
  flags: string;
  target: RegexTarget;
  enabled: boolean;
  placement?: number[];
  markdownOnly?: boolean;
  promptOnly?: boolean;
  runOnEdit?: boolean;
  trimStrings?: string[];
  minDepth?: number | null;
  maxDepth?: number | null;
  [key: string]: unknown;
}

export interface PromptLayer {
  id: string;
  enabled: boolean;
  role: string;
  content: string | null;
  section: string;
  injection_position?: number | null;
  injection_depth?: number | null;
  injection_order?: number | null;
  outlet_name?: string | null;
}

export interface PromptPreset {
  id?: string | null;
  name: string;
  layers: PromptLayer[] | null;
  disabled_layers: string[];
  post_history_instructions: string | null;
  regex_scripts?: RegexScript[] | null;
}

export interface PromptPresetRecord extends PromptPreset {
  id: string;
}

export interface PromptPresetLibrary {
  active_id: string | null;
  presets: PromptPresetRecord[];
}

export interface PromptDefaults {
  layers: PromptLayer[];
}

export interface CustomHeaderEntry {
  name: string;
  value: string;
}

export interface Persona {
  id: string;
  name: string;
  description: string;
  avatar: string;
  color: string;
  world_book?: string;
}

export interface PersonaLibrary {
  active_id: string | null;
  personas: Persona[];
}

export interface ConnectionProfile {
  id: string;
  name: string;
  provider: string;
  api_format: string;
  base_url: string;
  model: string;
  temperature?: number | null;
  max_tokens?: number | null;
  top_p?: number | null;
  frequency_penalty?: number | null;
  presence_penalty?: number | null;
  top_k?: number | null;
  min_p?: number | null;
  top_a?: number | null;
  typical_p?: number | null;
  repetition_penalty?: number | null;
  seed?: number | null;
  cfg_scale?: number | null;
  logprobs?: boolean | null;
  reasoning_effort?: string | null;
  include_reasoning?: boolean | null;
  custom_headers: CustomHeaderEntry[];
  extra_body?: Record<string, unknown> | null;
  prompt_cache_ttl: string;
  context_window?: number | null;
}

export interface GroupMember {
  character: string;
  name: string;
  muted: boolean;
}

export type GroupSpeakerMode = "natural" | "manual" | "round_robin" | "random";

export interface GroupInfo {
  id: string;
  name: string;
  members: GroupMember[];
  speaker_mode: GroupSpeakerMode;
  greeting: string;
  active_speaker?: string | null;
  created_at: number;
  activation_strategy: number;
  generation_mode: number;
  disabled_members: string[];
  chat_id: string;
  chats: string[];
  allow_self_responses: boolean;
  auto_mode_delay: number;
  auto_mode?: boolean;
  generation_mode_join_prefix: string;
  generation_mode_join_suffix: string;
  avatar_url: string;
  fav: boolean;
}

export interface ChatBindingsView {
  global_active_world_books: string[];
  active_world_books: string[];
  active_world_books_override: string[] | null;
  chat_lore: string | null;
  prompt_preset_id: string | null;
  effective_prompt_preset_id: string | null;
  effective_prompt_preset_name: string | null;
  persona_id: string | null;
  effective_persona_id: string | null;
  effective_persona_name: string | null;
  prompt_override: string | null;
}

export interface AuthorNoteSettings {
  enabled: boolean;
  content: string;
  role: string;
  depth: number;
}

export interface ContextTemplateSettings {
  enabled: boolean;
  max_messages: number | null;
  context_window: number | null;
}

export interface InstructModeSettings {
  enabled: boolean;
  system_sequence: string;
  user_sequence: string;
  assistant_sequence: string;
  system_suffix: string;
  user_suffix: string;
  assistant_suffix: string;
  system_name: string;
  user_name: string;
  assistant_name: string;
  stop_sequence: string;
}

export interface UtilityPrompts {
  continue_prompt: string;
  impersonate_prompt: string;
  nudge_prompt: string;
  summarize_prompt: string;
}

export interface SummarySettings {
  enabled: boolean;
  depth: number;
}

export interface LlmConfigInfo {
  provider: string;
  api_format: string;
  base_url: string;
  model: string;
  has_key: boolean;
  user_name: string;
  persona: string;
  temperature: number | null;
  max_tokens: number | null;
  top_p: number | null;
  frequency_penalty: number | null;
  presence_penalty: number | null;
  top_k: number | null;
  min_p: number | null;
  top_a: number | null;
  typical_p: number | null;
  repetition_penalty: number | null;
  seed: number | null;
  cfg_scale: number | null;
  logprobs: boolean | null;
  reasoning_effort: string | null;
  include_reasoning: boolean | null;
  custom_headers: CustomHeaderEntry[];
  extra_body: Record<string, unknown> | null;
  prompt_cache_ttl: string;
  active_world_books: string[];
  world_info: WorldInfoSettings;
  prompt_preset: PromptPreset | null;
  active_prompt_preset_id?: string | null;
  context_window?: number;
  personas?: Persona[];
  active_persona_id?: string | null;
  connection_profiles?: ConnectionProfile[];
  active_connection_profile_id?: string | null;
  author_note: AuthorNoteSettings;
  context_template: ContextTemplateSettings;
  instruct_mode: InstructModeSettings;
  utility_prompts: UtilityPrompts;
  stop_strings: string[];
  summary: SummarySettings;
  global_variables: Record<string, string>;
}

export interface ProviderSettingsCatalog {
  default_provider: string;
  default_api_format: string;
  default_prompt_cache_ttl: string;
  local_provider_ids: string[];
  custom_endpoint_provider_ids: string[];
  api_formats: string[];
  cache_ttls: string[];
  reasoning_efforts: string[];
}

export interface ProviderConfigPatch {
  provider?: string;
  api_format?: string;
  base_url?: string;
  model?: string;
  api_key?: string;
  user_name?: string;
  top_k?: number | string | null;
  min_p?: number | string | null;
  top_a?: number | string | null;
  typical_p?: number | string | null;
  repetition_penalty?: number | string | null;
  seed?: number | string | null;
  cfg_scale?: number | string | null;
  logprobs?: boolean | null;
  reasoning_effort?: string | null;
  include_reasoning?: boolean | null;
  custom_headers?: CustomHeaderEntry[];
  extra_body?: Record<string, unknown> | string | null;
  prompt_cache_ttl?: string;
}

export interface ModelSettingsPatch
  extends ProviderConfigPatch,
    AdvancedConfigPatch {}

export interface ProviderProbeRequest {
  provider: string;
  api_format: string;
  base_url: string;
  api_key: string;
  custom_headers?: CustomHeaderEntry[];
}

export interface ProviderModelList {
  models: string[];
  count: number;
  ok?: boolean;
}

export interface ProviderCatalogEntry {
  id: string;
  name: string;
  api_format: string;
  base_url: string;
  default_model: string;
  models: string[];
}

export interface ProviderCatalog {
  providers: ProviderCatalogEntry[];
}

export interface AdvancedConfigPatch {
  user_name?: string;
  persona?: string;
  context_window?: number | string | null;
  temperature?: number | string | null;
  max_tokens?: number | string | null;
  top_p?: number | string | null;
  frequency_penalty?: number | string | null;
  presence_penalty?: number | string | null;
  top_k?: number | string | null;
  min_p?: number | string | null;
  top_a?: number | string | null;
  typical_p?: number | string | null;
  repetition_penalty?: number | string | null;
  seed?: number | string | null;
  cfg_scale?: number | string | null;
  logprobs?: boolean | null;
  reasoning_effort?: string | null;
  include_reasoning?: boolean | null;
  prompt_cache_ttl?: string;
  active_world_books?: string[];
  author_note?: Partial<AuthorNoteSettings>;
  context_template?: Partial<ContextTemplateSettings>;
  instruct_mode?: Partial<InstructModeSettings>;
  utility_prompts?: Partial<UtilityPrompts>;
  stop_strings?: string[];
  summary?: Partial<SummarySettings>;
  global_variables?: Record<string, string>;
}

export interface GenerationEvent {
  kind: "block_start" | "block_delta" | "block_end" | "entry_add" | string;
  id?: string;
  entry_type?: string;
  name?: string;
  delta?: string;
  entry?: unknown;
}

export interface GenerationChunk {
  delta: string;
  offset: number;
  status: string;
  error: string | null;
  chat: string | null;
  tool_calls?: string | null;
  events?: GenerationEvent[];
  event_offset?: number;
  appended?: ChatMessage[] | null;
}

export interface ImportCharacterResult {
  character: CharacterItem;
}

export interface WorldBookItem {
  file_id: string;
  name: string;
  extensions: unknown;
}

export interface WorldEntryItem {
  id: string;
  comment: string;
  keys: string[];
  content: string;
  disabled: boolean;
  constant: boolean;
  order: number;
  position: number;
  depth: number;
  probability: number;
  secondary_keys: string[];
  selective: boolean;
  selective_logic: number;
  case_sensitive: boolean | null;
  match_whole_words: boolean | null;
  use_regex: boolean;
  exclude_recursion: boolean;
  prevent_recursion: boolean;
  delay_until_recursion: boolean;
  sticky: number;
  cooldown: number;
  delay: number;
  outlet: string;
  scan_depth: number | null;
  group: string;
  group_override: boolean;
  group_weight: number;
  role: string;
  ignore_budget: boolean;
  use_probability: boolean;
  position_explicit?: boolean;
}

export interface WorldEntryPatch {
  comment: string;
  keys: string[];
  content: string;
  disabled: boolean;
  constant: boolean;
  order: number;
  probability: number;
  depth: number;
  position: number;
  secondary_keys?: string[];
  selective?: boolean;
  selective_logic?: number;
  case_sensitive?: boolean | null;
  match_whole_words?: boolean | null;
  use_regex?: boolean;
  exclude_recursion?: boolean;
  prevent_recursion?: boolean;
  delay_until_recursion?: boolean;
  sticky?: number;
  cooldown?: number;
  delay?: number;
  outlet_name?: string;
  scan_depth?: number | null;
  group?: string;
  group_override?: boolean;
  group_weight?: number;
  role?: string;
  ignore_budget?: boolean;
  use_probability?: boolean;
}

export interface PromptPreviewMessage {
  role: string;
  content: string;
}

export interface PromptActivatedEntry {
  book: string;
  uid: string;
  comment: string;
  content: string;
  keys: string[];
  order: number;
  position: number;
  depth: number;
  role: string;
  reason: string;
  recursion_depth: number;
  probability: number;
  outlet?: string;
  legacy_tail?: boolean;
}

export interface PromptInactiveEntry {
  book: string;
  uid: string;
  comment: string;
  reason: string;
}

export interface WorldActivation {
  mode: string;
  static_entries: PromptActivatedEntry[];
  dynamic_entries: PromptActivatedEntry[];
  inactive_entries: PromptInactiveEntry[];
}

export interface PromptPreviewDetail {
  messages: PromptPreviewMessage[];
  prefix_len: number;
  prefix_hash: string;
  world_info: WorldActivation;
  world_info_settings: WorldInfoSettings;
  preset_name: string | null;
}

export interface ContextStats {
  token_estimate: number;
  prefix_tokens: number;
  history_tokens: number;
  tail_tokens: number;
  context_window: number;
  reserve_tokens: number;
  budget_tokens: number;
  context_ratio: number;
  over_budget: boolean;
  trimmed_messages: number;
  aligned_tokens: number;
  message_count: number;
}

export interface DeletedMessageSnapshot {
  character: CharacterItem;
  file: string;
  index: number;
  message: ChatMessage;
}

export interface UserPreferences {
  locale: "zh" | "en";
  chat_width: "standard" | "wide" | "full";
  show_timestamps: boolean;
  avatar_shape: "circle" | "rounded" | "square";
  avatar_size: "sm" | "md" | "lg";
  accent_preset: "default" | "ocean" | "forest" | "rose" | "amber" | "custom";
  custom_accent?: string | null;
  active_theme_package?: string | null;
  translation_target_language: string;
  tag_folders?: TagFolder[];
  hotkeys?: HotkeyBinding[];
  sound_effects?: boolean;
  assistant_emotion_tags?: boolean;
}

export interface TagFolder {
  id: string;
  name: string;
  tags: string[];
}

export interface HotkeyBinding {
  id: string;
  keys: string;
}

export interface CharacterTokenStats {
  total_tokens: number;
  fields: { field: string; tokens: number; chars: number }[];
}

export interface ImageMediaSettings {
  base_url: string;
  model: string;
  size: string;
  has_key: boolean;
}

export interface TtsMediaSettings {
  base_url: string;
  model: string;
  voice: string;
  format: string;
  has_key: boolean;
}

export interface SttMediaSettings {
  base_url: string;
  model: string;
  language: string;
  has_key: boolean;
}

export interface MediaSettings {
  image: ImageMediaSettings;
  tts: TtsMediaSettings;
  stt: SttMediaSettings;
}

export interface MediaSettingsPatch {
  image?: Partial<ImageMediaSettings> & { api_key?: string };
  tts?: Partial<TtsMediaSettings> & { api_key?: string };
  stt?: Partial<SttMediaSettings> & { api_key?: string };
}

export interface GeneratedImageResult {
  attachment: MessageAttachment;
  model: string;
  prompt: string;
}

export interface GeneratedSpeech {
  path: string;
  data_url: string;
  mime: string;
  size: number;
  format: string;
  voice: string;
  model: string;
  file_name?: string;
}

export interface CharacterSpriteAsset {
  emotion: string;
  file: string;
  name: string;
  mime: string;
  size: number;
  updated_at: number;
  data_url?: string | null;
}

export interface CharacterSpriteLibrary {
  character: string;
  default: CharacterSpriteAsset | null;
  emotions: Record<string, CharacterSpriteAsset>;
}

export interface ExtensionPackageCounts {
  quick_replies: number;
  regex_scripts: number;
  prompt_presets: number;
  world_books: number;
  has_theme: boolean;
}

export interface ExtensionPackage {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  enabled: boolean;
  counts: ExtensionPackageCounts;
}
