# SillyTavern 文档目录对照

来源：https://docs.sillytavern.app/sitemap.xml（110 条 URL，正文抓取时 102 页可读；2026-12-26 抓取）。
这里只记录文档路径、页面标题和 h1–h4 大标题，用于检查 `FEATURE_MATRIX.md` 是否有遗漏；具体状态随矩阵更新。

| 文档路径 | 页面 | 大标题（节选） | 当前对照 |
| --- | --- | --- | --- |
| `/usage/` | Usage | Usage / Getting Started / Fundamentals / Building on SillyTavern / Control Panels | 目录 |
| `/usage/characters/` | Characters | Characters / Character Management Panel | 🟢 基础 |
| `/usage/core-concepts/characterdesign/` | Character Design | Character Design / Character Description / Character tokens / 'Context'? / First message / Alternate Greetings / Favorite Character / Advanced Definitions | 🟡 部分 |
| `/usage/core-concepts/tags/` | Tags | Tags / Tagging / Managing / Importing tags when importing character cards / Filtering character cards / Tags as Folders | 🟡 部分 |
| `/usage/chatting/` | Chatting | Chatting / Message actions panel / Edit message content / Chat options panel / Token Probabilities Panel | 🟢 基础 |
| `/usage/core-concepts/chatfilemanagement/` | Chat File Management | Chat File Management / Solo Chats vs Group Chats / Chat import / Export as .jsonl / Export as .txt / Checkpoints / Rename Chat | 🟢 基础 |
| `/usage/core-concepts/groupchats/` | Group Chats | Group Chats / Reply order strategies / Group generation handling mode / Other Group Chat menu options | ⬜ 未实现 |
| `/usage/core-concepts/worldinfo/` | World Info | World Info / Pro Tips / Further reading / Context-Specific Sources / World Info Entry / Vector Storage Matching / Timed Effects / Activation Settings | 🟡 部分 |
| `/usage/core-concepts/personas/` | Personas | Personas / What is a Persona? / How to Create a Persona? / Persona Description / Persona Title / Persona Connections / Locking / Global Persona Settings / Slash Commands for Personas / Pro Tips | 🟡 部分 |
| `/usage/core-concepts/macros/` | Macros | Macros / Finding Available Macros / Basic Syntax / Arguments / Whitespace in Macro Definitions / Nested Macros / Scoped Macros / Conditional Macros / Macro Flags / Comments | 🟢 内核支持，前端未全暴露 |
| `/usage/prompts/prompt-manager/` | Prompt Manager | Prompt Manager / Quick Prompts Edit / Utility Prompts / Character Names Behavior / Continue Postfix / Additional Settings / Reasoning Settings / "Prompts" / Editing a Prompt / Building Your Prompt: Tips and Tricks | 🟡 后端部分，UI 未做 |
| `/usage/prompts/context-template/` | Context Template | Context Template / Story String / Example Separator / Chat Start / Separators as Stop Strings / Names as Stop Strings / Always add character's name to prompt | 🟡 部分 |
| `/usage/prompts/tokenizer/` | Tokenizer | Tokenizer | ⬜ 未实现 |
| `/usage/prompts/cfg/` | CFG | CFG / What is it? / Configuration / Concepts | ⬜ 未实现 |
| `/usage/prompts/reasoning/` | Reasoning | Reasoning / Common issues / Configuration / Adding Reasoning / Prompting with Reasoning / Regex Scripts / Reasoning Effort | 🟡 只有采样参数，解析/显示未做 |
| `/usage/core-concepts/advancedformatting/` | Advanced Formatting | Advanced Formatting / Resetting Templates / Backend-defined templates / System Prompt / Context Template / Tokenizer / Custom Stopping Strings / Start Reply With | 🟡 部分 |
| `/usage/core-concepts/authors-note/` | Author's Note | Author's Note / What is it? / Usage / Configuring Author's Notes / Common Use Cases | ⬜ 未实现 |
| `/usage/core-concepts/instructmode/` | Instruct Mode | Instruct Mode / API support / Instruct Mode Settings | ⬜ 未实现 |
| `/usage/core-concepts/connection-profiles/` | Connection Profiles | Connection Profiles / Accessing Connection Profiles / What is Saved / Managing Connection Profiles / Slash Commands | ⬜ 未实现 |
| `/usage/common-settings/` | Common Settings | Common Settings / Context Settings / Sampler Parameters | 🟡 部分 |
| `/usage/api-connections/` | API Connections | API Connections / ELI5: Chat Completions vs Text Completions / Local APIs / Cloud LLM APIs | 🟡 仅自定义 OpenAI 兼容 |
| `/usage/api-connections/openai/` | Chat Completions | Chat Completions / Source-specific instructions / Electron Hub / Custom OpenAI-compatible endpoint / Prompt Post-Processing / Additional Parameters | 🟡 仅自定义兼容 |
| `/usage/api-connections/openrouter/` | OpenRouter | OpenRouter / Slash Command | 🟡 仅通用兼容，无专属模板 |
| `/usage/core-concepts/slashcommands/` | Slash commands | Slash commands | ⬜ 未实现 |
| `/usage/st-script/` | STscript Language Reference | STscript Language Reference / What is STscript? / Hello, World! / User input / Variables / Flow control - conditionals / Escape Sequences / Pipe Breakers / Closures / Comments | ⬜ 未实现 |
| `/usage/core-concepts/uicustomization/` | UI Customization | UI Customization / UI Theme / Message Sound / Formulas Rendering | 🟡 部分 |
| `/usage/user-settings/` | User Settings | User Settings / General Settings / UI Theme / Character Handling / Miscellaneous / Chat/Message Handling / STscript Settings / Clean-Up Menu / Debug menu | 🟡 部分 |
| `/usage/hotkeys/` | HotKeys | HotKeys / Chat Hotkeys / Markdown Hotkeys | ⬜ 未实现 |
| `/usage/welcome-assistants/` | Welcome Page Assistants | Welcome Page Assistants / The Welcome Screen / Temporary Chat / What is a Welcome Page Assistant? / Default Assistant | ⬜ 未实现 |
| `/usage/core-concepts/data-bank/` | Data Bank (RAG) | Data Bank (RAG) / Accessing the Data Bank / About Documents / Data Sources / Vector Storage / Vector Providers / Vectorization Settings / Conclusion | ⏸️ 不计划 |
| `/usage/remoteconnections/` | Remote connections | Remote connections / Allowing remote connections / Access control configuration / Connecting to your SillyTavern instance / HTTPS | ⏸️ 不计划 |
| `/usage/st-reverse-proxy-guide/` | Reverse proxying | Reverse proxying / Fair Warning / Installation / Updating your Cloudflare DNS | ⏸️ 不计划 |
| `/extensions/` | Extensions | Extensions / Extensions panel / Built-in extensions / Installable extensions / Third-party extensions | 目录 |
| `/extensions/tts/` | TTS | TTS / Configuring TTS / Using TTS | ⏸️ 不计划 |
| `/extensions/stable-diffusion/` | Image Generation | Image Generation / Supported sources / Generation modes / How to generate an image / Options / Common prompt prefix / Negative prompt / Character-specific prompt prefix / Styles / Chat Message Visibility | ⏸️ 不计划 |
| `/extensions/chat-vectorization/` | Chat Vectorization | Chat Vectorization / Setting up / Preparing chat messages for search (vector storage) / Finding relevant messages to shuffle (vector retrieval) / Shuffling messages (augmented generation) / Vector summarization | ⏸️ 不计划 |
| `/extensions/summarize/` | Summarize | Summarize / What is it? / Common configuration / Supported summary sources | ⏸️ 不计划（内核有部分能力） |
| `/extensions/websearch/` | Web Search | Web Search / Available sources / How to use / Settings / More info | ⏸️ 不计划 |
| `/extensions/translation/` | Chat Translation | Chat Translation / Overview / Usage / Configuration / Translation providers / Slash Commands / Technical Notes | ⏸️ 不计划 |
| `/extensions/captioning/` | Image Captioning | Image Captioning / Quick start / Panel controls / Captioning images / Auto-Captioning / Slash Command: /caption / Local source / Multimodal source | ⏸️ 不计划 |
| `/extensions/expression-images/` | Character Expressions | Character Expressions / What is it? / Adding Character Expression Images / Change Expressions Manually / Change Expressions Automatically / Custom Expressions / What image formats are supported for Expressions? / Using Default Expressions / Using Multiple Images per Expression / Sprite Folder Override | ⏸️ 不计划 |
| `/extensions/speech-recognition/` | Speech Recognition | Speech Recognition / Prerequisites / Speech Recognition Setup (Browser) / Speech Recognition Setup (API Sources) / Speech Recognition Setup (Extras) - Deprecated / Speech Recognition Setup (Streaming) - Deprecated | ⏸️ 不计划 |
| `/extensions/dynamic-audio/` | Dynamic Audio | Dynamic Audio / Prerequisites / Dynamic Audio Setup (Browser) / Importing Music for Characters / Changing Default BGM Music / Changing Ambient Sounds | ⏸️ 不计划 |
| `/extensions/rvc/` | Retrieval-based Voice Conversion (RVC) | Retrieval-based Voice Conversion (RVC) / RVC Setup / Train Your Own RVC Model | ⏸️ 不计划 |
| `/extensions/objective/` | Objective | Objective | ⏸️ 不计划 |
| `/extensions/blip/` | Blip | Blip / Prerequisites / Blip global settings / Character animation/voice profile | ⏸️ 不计划 |
| `/extensions/talkinghead/` | talkinghead | talkinghead | ⏸️ 不计划 |
| `/extensions/emulatorjs/` | EmulatorJS | EmulatorJS / Installation / Usage / Comments mode / Credits | ⏸️ 不计划 |
| `/extensions/extras/` | Extras | Extras | ⏸️ 不计划 |

说明：这份表只做文档结构核对，不是源码级逐功能审计；`/usage/api-connections/*` 的其他 Provider 页面、`/extensions/*` 的非核心页面以及安装类页面未逐条展开，但均已纳入抓取结果。
