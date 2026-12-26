# LectureNote

[English](README.md) · **Português**

Gravador de aulas para desktop com transcrição em tempo real, resumos e chat com IA. Funciona no macOS (Apple Silicon) e no Windows, em português e em inglês.

Criei-o porque as apps deste género (Otter, Notta, etc.) limitam os minutos por mês ou cobram subscrição. No LectureNote a transcrição corre no teu computador, sem limites. A parte de IA usa os planos gratuitos de vários fornecedores e passa sozinha para o seguinte quando um deles falha.

---

## Funcionalidades

- **Transcrição em tempo real e offline** com [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (Metal no Mac). O texto aparece enquanto o professor fala.
- **Segunda passagem automática**: cada parágrafo é transcrito outra vez com um modelo maior quando fecha, o que torna o texto muito mais preciso.
- **Deteção do idioma da aula**, independente do idioma da app.
- **Distinguir vozes** (diarização) com sherpa-onnx, para separar quem está a falar.
- **Resumos, esquemas e chat sobre a aula**, com streaming da resposta.
- **Chat global** para fazer perguntas sobre todas as aulas ao mesmo tempo.
- **IA híbrida e gratuita**: Gemini, Groq, Cerebras, OpenRouter, NVIDIA NIM e Z.ai têm plano gratuito. A Mistral e a SambaNova também funcionam, com um método de pagamento. O Ollama e o LM Studio funcionam offline.
- **Durante a aula** podes destacar momentos, escrever notas, comentar e capturar slides do ecrã.
- **Pesquisa instantânea** (`⌘K`) em todas as transcrições (SQLite FTS5).
- **Importar áudio** já gravado e **exportar** para Markdown ou PDF.
- **Tema claro e escuro**, atalhos de teclado para as ações principais.

## Novidades da versão 1.1.0

- A app inteira funciona em português e em inglês.
- As gravações importadas usam o modelo mais preciso que tiveres instalado e o detetor de voz.
- A IA já não substitui os títulos das aulas que escreveste.
- O ffmpeg é encontrado no Windows, e no Mac podes anexar fotos HEIC.

## Idioma

A app segue o computador: português quando é essa a língua do sistema, inglês nos outros casos. Podes mudar em **Definições › Geral › Idioma da app**. Os menus, as exportações e as respostas da IA seguem a mesma escolha.

## Stack

| Camada | Tecnologia |
| --- | --- |
| App | Electron |
| Interface | React 18, Vite, Tailwind CSS, Zustand |
| Transcrição | whisper.cpp (`whisper-server`), ffmpeg |
| Vozes | sherpa-onnx |
| Dados | SQLite (`node:sqlite`) com FTS5 |
| IA | APIs compatíveis com OpenAI + Gemini + Ollama |

## Instalação

### macOS (Apple Silicon)

```bash
git clone https://github.com/Luziferri/LectureNote.git
cd LectureNote
chmod +x scripts/setup-mac.sh && ./scripts/setup-mac.sh
```

O script instala o `whisper-cpp` e o `ffmpeg` via Homebrew, descarrega os modelos do Whisper e corre o `npm install`. Os modelos também podem ser descarregados dentro da app em **Definições › Transcrição de voz**.

### Windows (x64)

O repositório não inclui os binários do whisper.cpp. Antes de correres `npm install` e `npm run build:win`, põe o `whisper-cli.exe`, o `whisper-server.exe` e os respetivos ficheiros `.dll`, das [releases do whisper.cpp](https://github.com/ggerganov/whisper.cpp/releases), em `vendor/win/bin`. O resultado é um `.zip` em `release/`.

Sem o ffmpeg podes importar `.wav`, `.mp3`, `.flac` e `.ogg`. Para outros formatos, corre `winget install ffmpeg`.

### Atualizar

Se já tens a app instalada no Mac, corre isto na pasta do projeto, fecha a LectureNote (`⌘Q`) e volta a abri-la:

```bash
git pull
npm install
npm run push-update
```

As tuas aulas e definições mantêm-se.

### Comandos

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Modo de desenvolvimento com hot reload |
| `npm start` | Compila a interface e abre a app |
| `npm test` | Corre os testes, incluindo a verificação de traduções em falta |
| `npm run build:mac` | Gera o `.dmg` e o `.zip` para Apple Silicon |
| `npm run build:win` | Gera a versão para Windows (x64) |
| `npm run push-update` | Atualiza a app instalada sem a reinstalar |

> A app não é assinada com um Developer ID. Na primeira abertura no Mac: botão direito na app › **Abrir**, ou `xattr -cr /Applications/LectureNote.app`.

## Configurar a IA

Em **Definições › Inteligência artificial** cola as keys dos fornecedores que quiseres usar e escolhe a ordem. Se um fornecedor falhar ou chegar ao limite, a app passa ao seguinte. Sem internet, usa o Ollama ou o LM Studio local.

As keys ficam encriptadas com o Keychain do sistema (`safeStorage`) e só são enviadas ao fornecedor a que pertencem. O áudio nunca sai do teu computador; quando usas uma IA na cloud, o texto da transcrição é enviado a esse fornecedor.

## Como funciona a transcrição

1. O microfone é capturado a 16 kHz mono num AudioWorklet e cortado em blocos de ~3 s, sempre no ponto mais silencioso.
2. Cada bloco vai para um `whisper-server` que mantém o modelo carregado em memória, por isso a latência é baixa.
3. Se o Whisper se atrasar, os blocos em espera são juntos numa só chamada.
4. Quando um parágrafo fecha, é transcrito outra vez por inteiro com o modelo mais preciso instalado para essa língua, e o texto provisório é substituído.
5. No modo automático, o idioma é detetado nos primeiros segundos de fala e depois fica fixo.

## Atalhos

No Windows, usa `Ctrl` em vez de `⌘`.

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
  prompts.cjs     instruções da IA em cada língua
  i18n.cjs        traduções dos menus, diálogos, exportações e erros
  exporter.cjs    exportação para Markdown e PDF
src/renderer/
  components/     interface (React)
  lib/            captura de áudio, formatação, markdown, traduções (en.js)
  store.js        estado global (Zustand)
test/             testes (node:test)
scripts/          setup, after-pack e atualização
```

### Traduções

O texto em português no código é a chave da tradução: `t('Nova aula')`. As versões inglesas estão em `src/renderer/lib/en.js` (interface) e em `electron/i18n.cjs` (processo principal). O `npm test` falha quando uma frase não tem tradução.

## Licença

[MIT](LICENSE)
