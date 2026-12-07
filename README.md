# LectureNote

Gravador de aulas para macOS (Apple Silicon), inspirado no layout do Otter, mas **gratuito e sem limite de minutos**:
a transcrição corre no teu Mac com o whisper.cpp (Metal), e os resumos e o chat usam APIs de IA gratuitas,
com fallback automático para o Ollama local.

## Instalação (uma vez)

```bash
chmod +x scripts/setup-mac.sh && ./scripts/setup-mac.sh
```

Isto faz:

```bash
brew install whisper-cpp ffmpeg
# modelos em ~/Library/Application Support/LectureNote/models
curl -L -o ~/Library/Application\ Support/LectureNote/models/ggml-base.bin  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin
curl -L -o ~/Library/Application\ Support/LectureNote/models/ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
npm install
```

Os modelos também se descarregam dentro da app (Definições › Transcrição).

## Usar

| Comando | O quê |
| --- | --- |
| `npm run dev` | Vite + Electron com hot reload |
| `npm start` | compila a interface e abre a app |
| `npm run build:mac` | gera `release/LectureNote-1.0.0-arm64.dmg` e `.zip` (Apple Silicon) |

A app gerada não é assinada com um Developer ID (é assinada ad-hoc). Na primeira abertura: botão direito na app › **Abrir**,
ou `xattr -cr /Applications/LectureNote.app`.

## Como funciona a transcrição

1. O renderer captura o microfone a 16 kHz mono (AudioWorklet) e corta blocos de ~3 s no ponto mais silencioso.
2. O processo principal grava tudo num `.pcm` (que vira `.wav` no fim, com seek) e envia cada bloco ao
   **`whisper-server`**, que fica com o modelo carregado: o texto aparece quase em tempo real.
3. Se o Whisper se atrasar, os blocos em espera são juntos numa só chamada (o custo por chamada é quase fixo).
4. **Segunda passagem:** quando um parágrafo fecha (~15–30 s), é re-transcrito inteiro com o modelo `small`
   e o texto provisório é substituído. Fica muito mais preciso em português.
5. Em modo **Automático**, o idioma é detetado uma vez (≈8 s de fala) e depois fixado. Idiomas no menu: Português, English, Nederlands.

Atalhos durante a aula: `⇧⌘P` pausa, `⇧⌘M` silenciar, `⇧⌘H` destacar, `⇧⌘C` nota, `⇧⌘S` capturar slide, `⇧⌘.` parar.
Global: `⌘N` nova aula, `⌘K` pesquisa, `⌘O` importar áudio, `⇧⌘L` tema, `⌘,` definições.

## IA híbrida (grátis)

Definições › Inteligência artificial. Ordem por defeito (podes mudá-la):

1. **Google AI Studio**, `gemini-2.5-flash`: key em https://aistudio.google.com/apikey
2. **Groq**, `llama-3.3-70b-versatile`: key em https://console.groq.com/keys
3. **OpenRouter**, `meta-llama/llama-3.3-70b-instruct:free`: key em https://openrouter.ai/keys
4. **Ollama** em `http://localhost:11434`, offline (`ollama pull llama3.2`). Se o modelo configurado não existir, usa o primeiro modelo de texto instalado.

Se um fornecedor falhar ou atingir o limite, passa ao seguinte. As keys ficam encriptadas com o Keychain (safeStorage).

## Dados

Tudo em `~/Library/Application Support/LectureNote/`: `lecturenote.db` (SQLite: aulas, transcrições com FTS5,
destaques, notas, resumos, conversas), `audio/`, `images/`, `models/`.

## Estrutura

```
electron/
  main.cjs       janela hiddenInset, menu nativo, IPC, pipeline de gravação, captura de slides, protocolo lnmedia://
  preload.cjs    API segura window.ln (contextIsolation + sandbox)
  db.cjs         SQLite (better-sqlite3) + pesquisa FTS5
  whisper.cjs    whisper-server/whisper-cli, deteção de idioma, download de modelos
  ai.cjs         Gemini / Groq / OpenRouter / Ollama com streaming e fallback; prompts
  exporter.cjs   Markdown, PDF (printToPDF) e cópia
src/renderer/
  App.jsx, store.js (zustand), lib/audio.js (captura 16 kHz), lib/markdown.jsx
  components/    TitleBar, Sidebar, TopBar, Home, NoteView, Transcript, ControlBar (gravador + leitor),
                 RightPanel (AI Chat / Outline / Comments), ChatThread, GlobalChat, SearchPalette (⌘K),
                 Settings, SourcePicker (desktopCapturer), CommentDialog
build/entitlements.mac.plist, scripts/after-pack.cjs (assinatura ad-hoc), scripts/setup-mac.sh
```
