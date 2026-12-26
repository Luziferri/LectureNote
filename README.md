# LectureNote

**English** · [Português](README.pt.md)

A desktop lecture recorder with real-time transcription, summaries and AI chat. Runs on macOS (Apple Silicon) and Windows, in English and Portuguese.

I built it because apps like Otter and Notta cap your monthly minutes or charge a subscription. In LectureNote the transcription runs on your own computer, with no limit. The AI features use the free plans of several providers and move on to the next one when a provider fails.

---

## Features

- **Real-time offline transcription** with [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (Metal on the Mac). The text appears while the lecturer is speaking.
- **Automatic second pass**: when a paragraph closes, it is transcribed again with a larger model, which makes the text much more accurate.
- **Lecture language detection**, separate from the language of the app.
- **Telling voices apart** (diarization) with sherpa-onnx, to separate who is speaking.
- **Summaries, outlines and chat about a lecture**, with streamed answers.
- **Global chat** to ask questions about all your lectures at once.
- **Free hybrid AI**: Gemini, Groq, Cerebras, OpenRouter, NVIDIA NIM and Z.ai have free plans. Mistral and SambaNova also work, with a payment method. Ollama and LM Studio work offline.
- **During the lecture** you can highlight moments, write notes, comment and capture slides from the screen.
- **Instant search** (`⌘K`) across all transcripts (SQLite FTS5).
- **Import** existing recordings and **export** to Markdown or PDF.
- **Light and dark themes**, and keyboard shortcuts for the main actions.

## What's new in 1.1.0

- The whole app works in English and Portuguese.
- Imported recordings use the most accurate model you have installed, and the voice detector.
- The AI no longer replaces lecture titles you wrote yourself.
- ffmpeg is found on Windows, and HEIC photos can be attached on the Mac.

## Language

The app follows your computer: Portuguese when that is the system language, English otherwise. You can change it in **Settings › General › App language**. Menus, exports and AI answers follow the same choice.

## Installation

### macOS (Apple Silicon)

```bash
git clone https://github.com/Luziferri/LectureNote.git
cd LectureNote
chmod +x scripts/setup-mac.sh && ./scripts/setup-mac.sh
```

The script installs `whisper-cpp` and `ffmpeg` with Homebrew, downloads the Whisper models and runs `npm install`. You can also download models inside the app, in **Settings › Transcription**.

### Windows (x64)

The repository does not include the whisper.cpp binaries. Before you run `npm install` and `npm run build:win`, put `whisper-cli.exe`, `whisper-server.exe` and their `.dll` files, from the [whisper.cpp releases](https://github.com/ggerganov/whisper.cpp/releases), in `vendor/win/bin`. The build creates a `.zip` in `release/`.

Without ffmpeg you can import `.wav`, `.mp3`, `.flac` and `.ogg`. For other formats, run `winget install ffmpeg`.

### Updating

If the app is already installed on your Mac, run this in the project folder, then quit LectureNote (`⌘Q`) and open it again:

```bash
git pull
npm install
npm run push-update
```

Your lectures and settings are kept.

### Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Development mode with hot reload |
| `npm start` | Builds the interface and opens the app |
| `npm test` | Runs the tests, including a check for missing translations |
| `npm run build:mac` | Creates the `.dmg` and `.zip` for Apple Silicon |
| `npm run build:win` | Creates the Windows version (x64) |
| `npm run push-update` | Updates the installed app without reinstalling it |

> The app is not signed with a Developer ID. The first time you open it on a Mac, right-click the app › **Open**, or run `xattr -cr /Applications/LectureNote.app`.

## Setting up the AI

In **Settings › Artificial intelligence**, paste the keys of the providers you want to use and choose their order. If a provider fails or reaches its limit, the app moves to the next one. Without internet, it uses your local Ollama or LM Studio.

Keys are encrypted with the system keychain (`safeStorage`) and are only ever sent to the provider they belong to. Audio never leaves your computer; when you use a cloud AI, the transcript text is sent to that provider.

## How transcription works

1. The microphone is captured at 16 kHz mono in an AudioWorklet and cut into blocks of about 3 s, always at the quietest point.
2. Each block goes to a `whisper-server` that keeps the model in memory, so latency stays low.
3. If Whisper falls behind, the waiting blocks are joined into one call.
4. When a paragraph closes, all of it is transcribed again with the most accurate model installed for that language, and the provisional text is replaced.
5. In automatic mode, the language is detected in the first seconds of speech and then stays fixed.

## Shortcuts

On Windows, use `Ctrl` instead of `⌘`.

| During a lecture | | General | |
| --- | --- | --- | --- |
| `⇧⌘P` | Pause | `⌘N` | New lecture |
| `⇧⌘M` | Mute | `⌘K` | Search |
| `⇧⌘H` | Highlight | `⌘O` | Import audio |
| `⇧⌘C` | Note | `⇧⌘L` | Change theme |
| `⇧⌘S` | Capture slide | `⌘,` | Settings |
| `⇧⌘.` | Stop | | |

## Where your data lives

Everything is stored locally in `~/Library/Application Support/LectureNote/` (on Windows, `%APPDATA%\LectureNote`):

- `lecturenote.db`: lectures, transcripts, highlights, notes, summaries and chats
- `audio/`, `images/`, `models/`

## Stack

| Layer | Technology |
| --- | --- |
| App | Electron |
| Interface | React 18, Vite, Tailwind CSS, Zustand |
| Transcription | whisper.cpp (`whisper-server`), ffmpeg |
| Voices | sherpa-onnx |
| Data | SQLite (`node:sqlite`) with FTS5 |
| AI | OpenAI-compatible APIs, Gemini, Ollama |

## Project structure

```
electron/
  main.cjs        window, menu, IPC, recording, slide capture
  preload.cjs     safe API exposed to the interface
  db.cjs          SQLite and FTS5 search
  whisper.cjs     whisper-server, language detection, model downloads
  diarize.cjs     telling voices apart (sherpa-onnx)
  ai.cjs          AI providers, streaming and fallback
  prompts.cjs     AI instructions in each language
  i18n.cjs        translations for menus, dialogs, exports and errors
  exporter.cjs    Markdown and PDF export
src/renderer/
  components/     interface (React)
  lib/            audio capture, formatting, markdown, translations (en.js)
  store.js        global state (Zustand)
test/             tests (node:test)
scripts/          setup, after-pack and update
```

### Translations

The Portuguese text in the code is the translation key: `t('Nova aula')`. The English versions are in `src/renderer/lib/en.js` (interface) and `electron/i18n.cjs` (main process). `npm test` fails when a phrase has no translation.

## License

[MIT](LICENSE)
