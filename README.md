# LectureNote

Gravador de aulas para desktop com transcrição em tempo real, resumos e chat com IA. Funciona no macOS (Apple Silicon) e no Windows.

Criei-o porque as apps deste género (Otter, Notta, etc.) limitam os minutos por mês ou cobram subscrição. No LectureNote a transcrição corre no teu computador, sem limites. A parte de IA usa os planos gratuitos de vários fornecedores e passa sozinha para o seguinte quando um deles falha.

---

## Funcionalidades

- **Transcrição em tempo real e offline** com [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (Metal no Mac). O texto aparece enquanto o professor fala.
- **Segunda passagem automática**: cada parágrafo é re-transcrito com um modelo maior quando fecha, o que melhora bastante a precisão em português.
- **Deteção de idioma**: Português, English e Nederlands.
- **Distinguir vozes** (diarização) com sherpa-onnx, para separar quem está a falar.
- **Resumos, esquemas e chat sobre a aula**, com streaming da resposta.
- **Chat global** para fazer perguntas sobre todas as aulas ao mesmo tempo.
- **IA híbrida e gratuita**: Gemini, Groq, Cerebras, OpenRouter, Mistral, NVIDIA NIM, SambaNova, Z.ai, e modo offline com Ollama ou LM Studio.
- **Durante a aula** podes destacar momentos, escrever notas, comentar e capturar slides do ecrã.
- **Pesquisa instantânea** (`⌘K`) em todas as transcrições (SQLite FTS5).
- **Importar áudio** já gravado e **exportar** para Markdown ou PDF.
- **Tema claro e escuro**, atalhos de teclado para tudo.

## Stack

| Camada | Tecnologia |
| --- | --- |
| App | Electron |
| Interface | React 18, Vite, Tailwind CSS, Zustand |
| Transcrição | whisper.cpp (`whisper-server`), ffmpeg |
| Vozes | sherpa-onnx |
| Dados | SQLite (better-sqlite3) com FTS5 |
| IA | APIs compatíveis com OpenAI + Gemini + Ollama |

## Instalação

### macOS (Apple Silicon)

```bash
git clone https://github.com/Luziferri/LectureNote.git
cd LectureNote
chmod +x scripts/setup-mac.sh && ./scripts/setup-mac.sh
```

O script instala o `whisper-cpp` e o `ffmpeg` via Homebrew, descarrega os modelos do Whisper e corre o `npm install`. Os modelos também podem ser descarregados dentro da app em **Definições › Transcrição**.

### Comandos

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Modo de desenvolvimento com hot reload |
| `npm start` | Compila a interface e abre a app |
| `npm run build:mac` | Gera o `.dmg` e o `.zip` para Apple Silicon |
| `npm run build:win` | Gera a versão para Windows (x64) |
| `npm run push-update` | Atualiza a app instalada sem a reinstalar |

> A app não é assinada com um Developer ID. Na primeira abertura no Mac: botão direito na app › **Abrir**, ou `xattr -cr /Applications/LectureNote.app`.

## Configurar a IA

Em **Definições › Inteligência artificial** colas as keys dos fornecedores que quiseres usar (todos têm plano gratuito) e escolhes a ordem. Se um fornecedor falhar ou chegar ao limite, a app passa ao seguinte. Sem internet, usa o Ollama ou o LM Studio local.

As keys ficam encriptadas com o Keychain do sistema (`safeStorage`) e nunca saem do teu computador, exceto para o fornecedor respetivo.

## Como funciona a transcrição

1. O microfone é capturado a 16 kHz mono num AudioWorklet e cortado em blocos de ~3 s, sempre no ponto mais silencioso.
2. Cada bloco vai para um `whisper-server` que mantém o modelo carregado em memória, por isso a latência é baixa.
3. Se o Whisper se atrasar, os blocos em espera são juntos numa só chamada.
4. Quando um parágrafo fecha (15–30 s), é re-transcrito inteiro com o modelo `small` e o texto provisório é substituído.
5. No modo automático, o idioma é detetado nos primeiros segundos de fala e depois fica fixo.

## Atalhos

| Durante a aula | | Geral | |
| --- | --- | --- | --- |
| `⇧⌘P` | Pausar | `⌘N` | Nova aula |
| `⇧⌘M` | Silenciar | `⌘K` | Pesquisar |
| `⇧⌘H` | Destacar | `⌘O` | Importar áudio |
| `⇧⌘C` | Nota | `⇧⌘L` | Mudar tema |
| `⇧⌘S` | Capturar slide | `⌘,` | Definições |
| `⇧⌘.` | Parar | | |

## Onde ficam os dados

Tudo é guardado localmente em `~/Library/Application Support/LectureNote/` (no Windows, em `%APPDATA%\LectureNote`):

- `lecturenote.db`: aulas, transcrições, destaques, notas, resumos e conversas
- `audio/`, `images/`, `models/`

## Estrutura do projeto

```
electron/
  main.cjs        janela, menu, IPC, gravação, captura de slides
  preload.cjs     API segura exposta à interface
  db.cjs          SQLite + pesquisa FTS5
  whisper.cjs     whisper-server, deteção de idioma, download de modelos
  diarize.cjs     distinção de vozes (sherpa-onnx)
  ai.cjs          fornecedores de IA, streaming e fallback
  exporter.cjs    exportação para Markdown e PDF
src/renderer/
  components/     interface (React)
  lib/            captura de áudio, formatação, markdown
  store.js        estado global (Zustand)
scripts/          setup, after-pack e atualização
```

## Licença

[MIT](LICENSE)
