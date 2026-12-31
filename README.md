<img src="build/icon.svg" width="72" alt="">

# DevSmash

**Your team of AI devs.**

A desktop app where each dev in a 3D cartoon studio is an AI coding agent. Run them on Claude Code, Codex, Antigravity, OpenCode and others, or on your own API keys. Use it for websites, apps, games or anything else that lives in a folder.

## Install

You need at least one AI tool installed and signed in, such as [Claude Code](https://code.claude.com). If you have none, **AI setup**, at the top of the window, can fetch OpenCode for you.

- **Windows:** download `DevSmash-Setup.exe` from [Releases](https://github.com/BN2323/devsmash/releases/latest) and run it. It adds a desktop icon. The installer is not signed, so Windows may show a "protected your PC" notice.
- **Any system, from source:** with [Node.js](https://nodejs.org) 22.12 or newer, run `npm install`, then `npm start`. To build an installer for the computer you are on, run `npm run installer`.

## Use

- **New project** makes a folder for you, with Git history if you want it. **Open a folder** adds one you already have. Say whether it is a website, mobile app, desktop app, game or something else, and choose who works on it:
  - **Small team (default):** a builder does the work, with a researcher and a reviewer to help. Uses less, and the parts fit together.
  - **Full studio:** a producer splits the work between specialists. Good for big projects with separate parts.
- **Choose which AI** the team uses when you set a project up, or set up a new one right there. The app offers your last choice next time.
- **Switch projects** from the menu at the top left. Devs keep working in the project you left.
- **Click any dev** to talk to them. Start with Vanna, the builder, or with Sokha, the producer, in a full studio.
- **Attach** pictures and files, drop them on the chat, or paste a screenshot with Ctrl+V. Nothing needs saving first.
- **Choose the AI tool** beside a dev's name, or set their usual one under **Edit**. Each tool keeps its own chat with that dev.
- **API keys** go in **AI setup**. **Use it** then lets you choose a model and which devs use it, and the company is listed beside each dev's name. Keys are encrypted on your computer and used only through OpenCode. You pay the provider for what you use.
- **Speak instead of typing** with the microphone button. Words appear as you talk, and nothing is sent until you press send. The first use downloads about 70 MB, then it works offline. **More > Voice** sets the language and can read replies aloud. Voice typing is set up for Windows.
- **Model and effort** sit under the message box. They apply to that dev from the next message on.
- **Send while a dev is working** to add to the job. They read it at the next step.
- **Type `@`** to mention a project file, or `/` for a skill or command.
- **Code blocks** have a Copy button, and commands have Run. Click a grey step to see its command, output or edit.
- **Old chats**, under the three dots, brings back earlier chats, and can continue the current one in a terminal.
- **Code** swaps the studio for a full editor with files, a terminal and extensions, beside the chat. Nothing else needs installing: the first click fetches it, about 100 MB. **More > Use my VS Code extensions**, shown in the Code view, copies over the ones you already use.
- **More > Project map** shows your folders as a diagram. **How it works** has Claude draw the main parts and how they connect, and can copy the result as Mermaid.
- **Changes** is Git and GitHub on one page. Tick files and commit, look through the history, undo or revert a commit, discard edits, and switch, make or update branches. Push, pull, publish a project, and open, check, comment on and merge pull requests.
- **GitHub sign-in** is the one Git already uses on your computer. If there is none, your browser opens. The app never saves or shows the token.
- **Open in VS Code** shows in the Code tab when VS Code is installed. It opens the same project at the same file.
- **Extension tips**: the Code tab offers free extensions for the languages a project uses. For Unity it points to VS Code.
- **Get from GitHub**, on the start page, clones one of your repositories.
- **Review and Undo** appear after each job in a project that uses Git. Undo puts back only the files that job changed, and can itself be undone. Files Git ignores are not covered.
- **More > How it works** explains who does what. **Drag the edge of the chat**, or use the three dots beside a dev's name, to make it bigger. Diagrams have zoom and full screen.
- **Drag** to turn the studio, **scroll** to zoom.
- **Edit**, under the three dots, changes a dev's instructions, model, tools and skills. **Empty desk** adds a ready-made dev or one you write.
- **What devs can do** is set for each project:
  - **Smart (default):** normal commands run by themselves. The AI tool's own safety check stops risky ones or asks you. A tool without such a check asks as in Ask first.
  - **Ask first:** edits files in the project freely, and shows you a command before running it unless it only reads. **Stop asking** on a question switches the project to Run all.
  - **Run all:** never asks before a command, and can run any command on your computer. Devs can still ask you real questions.
  - **Edit only:** has no command tools at all.
  - **Look only:** reads and suggests a plan.

Every dev uses the plan or key of the tool it runs on. A big request runs several at once.

## AI tools

| Tool | State |
| --- | --- |
| Claude Code, Codex, Antigravity, OpenCode | Tested with the real tools |
| Gemini CLI, GitHub Copilot, Cursor, Qwen Code, Grok Build | Built on the same protocol, not tested yet |
| Anything else that speaks the [Agent Client Protocol](https://agentclientprotocol.com) | Add it by its command |

When a dev hands work to a teammate, the teammate runs on the first dev's tool. **How it works** diagrams need Claude Code.

## Where things are

The `.claude` folder stays out of Git: the app lists it in `.git/info/exclude`, which never leaves your computer. If a project already shares its `.claude` files, the app leaves that alone and shows a button in **Changes** to stop. Commits and pull requests made by devs carry no Claude name or co-author line.

| In each project folder | What it is |
| --- | --- |
| `.claude/agents/*.md` | The devs. They also work in Claude Code without this app |
| `.claude/skills/` | Skills installed for this project |
| `.claude/studio.json` | Names, looks and project type |
| `.claude/studio-diagram.json` | The "How it works" diagram |

Attached files are copied to the app's own data folder and cleared after 30 days. The Code view keeps its editor, settings and extensions there too, apart from any VS Code you have. The editor is [VSCodium](https://github.com/VSCodium/vscodium) (MIT), the open-source build of VS Code, downloaded from its release page and checked before use. Its extensions come from [Open VSX](https://open-vsx.org), which does not carry Microsoft's own, such as Pylance and C#.

A dev is the chosen AI tool with its usual instructions plus the dev's own. With Claude Code, it is a session that stays open for 10 minutes between messages.

Restore points are private Git commits under `refs/studio`. The newest 40 are kept, and they never touch your branches.

The 3D code is in `scene/`. After changing it, run `npm run build:3d`. Computers without 3D support get a flat 2D studio instead.

## Skill credits

Copied on 24 December 2026, with licence files added to some folders. Licences are in `licenses/` and in the skill folders.

- [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) at `2edd54a`, Apache 2.0: all game skills
- [flutter/skills](https://github.com/flutter/skills) at `4525385`, BSD 3-Clause: `flutter-*`, `dart-*`
- [expo/skills](https://github.com/expo/skills) at `759923e`, MIT: `expo-*`
- [antfu/skills](https://github.com/antfu/skills) at `33347c7`, MIT: nuxt, vue, nitro, pinia, vite, vitest
- [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) at `18e8440`, MIT: react-best-practices, composition-patterns
- [obra/superpowers](https://github.com/obra/superpowers) at `522986d`, MIT: systematic-debugging, test-driven-development, verification-before-completion
- [anthropics/skills](https://github.com/anthropics/skills) at `719bc4d`, Apache 2.0: frontend-design, webapp-testing
- Written for this app: web-copy-seo, web-security

Voice typing uses [whisper.cpp](https://github.com/ggml-org/whisper.cpp), MIT, and OpenAI's Whisper models, MIT. [OpenCode](https://github.com/anomalyco/opencode) is MIT. Both are downloaded when first needed and checked before use.

3D uses [Three.js](https://threejs.org), MIT. Fonts: Grandstander and Atkinson Hyperlegible, SIL Open Font License.

## License

DevSmash is under the [MIT License](LICENSE). The skills and fonts keep their own licences, listed above.
