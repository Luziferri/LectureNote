// Language of the main process: native menu, dialogs, exports, errors and AI prompts.
// Same idea as src/renderer/lib/i18n.js: the Portuguese source text is the key.
const EN = {
  // Menu and dialogs
  'Acerca do LectureNote': 'About LectureNote',
  'Definições…': 'Settings…',
  'Ocultar LectureNote': 'Hide LectureNote',
  'Ocultar outros': 'Hide Others',
  'Mostrar tudo': 'Show All',
  'Sair do LectureNote': 'Quit LectureNote',
  'Ficheiro': 'File',
  'Nova aula': 'New Lecture',
  'Importar áudio…': 'Import Audio…',
  'Novo separador': 'New Tab',
  'Fechar separador': 'Close Tab',
  'Exportar Markdown…': 'Export Markdown…',
  'Exportar PDF…': 'Export PDF…',
  'Editar': 'Edit',
  'Desfazer': 'Undo',
  'Refazer': 'Redo',
  'Cortar': 'Cut',
  'Copiar': 'Copy',
  'Colar': 'Paste',
  'Selecionar tudo': 'Select All',
  'Pesquisar…': 'Search…',
  'Gravação': 'Recording',
  'Pausar / Retomar': 'Pause / Resume',
  'Silenciar microfone': 'Mute Microphone',
  'Parar gravação': 'Stop Recording',
  'Destacar este momento': 'Highlight This Moment',
  'Comentar este momento': 'Comment on This Moment',
  'Capturar slide': 'Capture Slide',
  'Ver': 'View',
  'Alternar tema claro/escuro': 'Toggle Light/Dark Theme',
  'Mostrar/ocultar barra lateral': 'Show/Hide Sidebar',
  'Mostrar/ocultar painel de IA': 'Show/Hide AI Panel',
  'Tamanho real': 'Actual Size',
  'Ampliar': 'Zoom In',
  'Reduzir': 'Zoom Out',
  'Ecrã inteiro': 'Toggle Full Screen',
  'Janela': 'Window',
  'Minimizar': 'Minimize',
  'Redimensionar': 'Zoom',
  'Trazer tudo para a frente': 'Bring All to Front',
  'Parar e fechar': 'Stop and Quit',
  'Continuar a gravar': 'Keep Recording',
  'Há uma gravação em curso.': 'A recording is in progress.',
  'A gravação será guardada antes de fechar.': 'The recording is saved before the app quits.',
  'Importar gravação de aula': 'Import a lecture recording',
  'Áudio': 'Audio',
  'Anexar imagem ou slide': 'Attach an image or slide',
  'Imagens': 'Images',

  // Lectures
  'português': 'Portuguese',
  'inglês': 'English',
  'neerlandês': 'Dutch',
  'francês': 'French',
  'alemão': 'German',
  'espanhol': 'Spanish',
  'italiano': 'Italian',
  'Orador {n}': 'Speaker {n}',
  '{name} foi desligado: passou a exigir um método de pagamento.': '{name} was turned off: it now requires a payment method.',
  'Para importar .{ext} instala o ffmpeg: brew install ffmpeg (ou converte para .mp3/.wav).': 'To import .{ext} files, install ffmpeg: brew install ffmpeg (or convert the file to .mp3/.wav).',
  'Para importar .{ext} instala o ffmpeg: winget install ffmpeg (ou converte para .mp3/.wav).': 'To import .{ext} files, install ffmpeg: winget install ffmpeg (or convert the file to .mp3/.wav).',
  'Pára a gravação antes de distinguir as vozes.': 'Stop the recording before telling the voices apart.',
  'Já está a distinguir as vozes desta aula.': 'The voices in this lecture are already being told apart.',
  'Esta aula não tem áudio WAV para analisar.': 'This lecture has no WAV audio to analyse.',
  'Não foi encontrada fala nesta gravação.': 'No speech was found in this recording.',
  'Não foi possível transcrever a fala encontrada.': 'The speech that was found could not be transcribed.',
  'Não há nada para desfazer.': 'There is nothing to undo.',
  'Aula não encontrada': 'Lecture not found',
  'Ainda há pouca transcrição para resumir.': 'There is not enough transcript to summarise yet.',
  'Não foi possível capturar esta janela.': 'This window could not be captured.',
  'Pára a gravação antes de apagar.': 'Stop the recording before deleting.',

  // Context sent to the AI
  '(a transcrição ainda está vazia)': '(the transcript is still empty)',
  'Resumo já gerado:': 'Summary generated so far:',
  'Últimos 5 minutos da aula': 'Last 5 minutes of the lecture',
  'Transcrição da aula': 'Lecture transcript',
  'Aula: «{title}» ({date})': 'Lecture: “{title}” ({date})',
  'sem resumo': 'no summary',
  'Aulas gravadas:': 'Recorded lectures:',
  '(nenhuma)': '(none)',
  'Excertos relevantes:': 'Relevant excerpts:',
  '(nenhum excerto encontrado)': '(no excerpts found)',
  '(o aluno destacou este momento)': '(the student highlighted this moment)',
  '(nota do aluno: {text})': '(student’s note: {text})',
  '[slide/imagem anexada]': '[slide/image attached]',
  '[… parte do meio omitida por limite de contexto …]': '[… middle part left out because of the context limit …]',
  'Secção': 'Section',

  // Whisper
  'Mais rápido, menos preciso': 'Fastest, least accurate',
  'Rápido · bom para o texto ao vivo': 'Fast · good for live text',
  'Recomendado ao vivo': 'Recommended for live text',
  'Recomendado para português': 'Recommended for Portuguese',
  'Meio-termo entre o small e os grandes': 'Between small and the large models',
  'Muito bom e o mais rápido dos grandes: boa escolha se quiseres rapidez': 'Very good and the fastest of the large models: a good choice if you want speed',
  '1,1 GB': '1.1 GB',
  'O mais preciso com voz baixa ou difícil; mais lento': 'The most accurate with quiet or difficult voices; slower',
  'Recomendado para inglês e outras línguas': 'Recommended for English and other languages',
  'O que mais escreve como em Portugal («estou a», «-lhe»)': 'The one that writes closest to European Portuguese',
  'Falta o «Microsoft Visual C++ Redistributable» no Windows. Instala-o em https://aka.ms/vs/17/release/vc_redist.x64.exe e volta a abrir a app.': 'The “Microsoft Visual C++ Redistributable” is missing on Windows. Install it from https://aka.ms/vs/17/release/vc_redist.x64.exe and reopen the app.',
  'O whisper falhou: {err}': 'Whisper failed: {err}',
  'O whisper-server não respondeu': 'whisper-server did not respond',
  'whisper-cli não encontrado. Corre: brew install whisper-cpp': 'whisper-cli was not found. Run: brew install whisper-cpp',
  'O Whisper não foi encontrado: volta a extrair o zip completo da LectureNote.': 'Whisper was not found: extract the full LectureNote zip again.',
  'Modelo Whisper em falta. Descarrega-o nas Definições.': 'The Whisper model is missing. Download it in Settings.',
  'código {code}: {err}': 'code {code}: {err}',
  'ffmpeg não conseguiu converter o ficheiro.': 'ffmpeg could not convert the file.',
  'Modelo desconhecido': 'Unknown model',
  'O download falhou ({status})': 'The download failed ({status})',
  'Não foi possível extrair o modelo de segmentação': 'The segmentation model could not be extracted',
  'A análise de vozes terminou com erro ({code}). {err}': 'The voice analysis ended with an error ({code}). {err}',

  // Exports
  'Ainda sem resumo.': 'No summary yet.',
  'Ainda sem resumo. Gera-o no separador Outline.': 'No summary yet. Generate it in the Outline tab.',
  'Conceitos-chave:': 'Key concepts:',
  'Tarefas e avisos': 'Tasks and notices',
  'Resumo': 'Summary',
  'Transcrição': 'Transcript',
  'Nota:': 'Note:',
  'Aula': 'Lecture',
  'Formato desconhecido': 'Unknown format',

  // AI errors
  'cancelado': 'cancelled',
  'Pedido cancelado': 'Request cancelled',
  'erro do fornecedor': 'provider error',
  'resposta vazia': 'empty answer',
  'Fornecedor desconhecido: {id}': 'Unknown provider: {id}',
  'o Ollama não está a correr (abre a app Ollama)': 'Ollama is not running (open the Ollama app)',
  'o Ollama não tem modelos de texto. Corre no Terminal: ollama pull {model}': 'Ollama has no text models. Run in the terminal: ollama pull {model}',
  'o LM Studio não está a correr (ativa o servidor local na app LM Studio)': 'LM Studio is not running (turn on the local server in the LM Studio app)',
  'o LM Studio não tem nenhum modelo carregado': 'LM Studio has no model loaded',
  'o modelo «{model}» é de imagem e não serve para texto. Escolhe outro modelo nas Definições.': 'the model “{model}” is for images and does not work for text. Choose another model in Settings.',
  'o modelo «{model}» foi retirado pelo fornecedor. Escolhe outro modelo.': 'the provider has retired the model “{model}”. Choose another model.',
  'o modelo «{model}» não está instalado (ollama pull {model}).': 'the model “{model}” is not installed (ollama pull {model}).',
  'este fornecedor exige um método de pagamento ou créditos na conta. Desliga-o ou usa outro.': 'this provider requires a payment method or account credit. Turn it off or use another one.',
  'a API key não é válida. Volta a colá-la nas Definições.': 'the API key is not valid. Paste it again in Settings.',
  'esta conta não tem plano grátis para este modelo (acontece em algumas regiões/contas). Usa o Groq ou a NVIDIA.': 'this account has no free plan for this model (it happens in some regions and accounts). Use Groq or NVIDIA.',
  'atingiste o limite gratuito por agora. Tenta daqui a um minuto (ou amanhã, se for o limite diário).': 'you have reached the free limit for now. Try again in a minute (or tomorrow, if it is the daily limit).',
  'a API key não é válida. Volta a copiá-la por inteiro.': 'the API key is not valid. Copy the whole key again.',
  'sem ligação à internet.': 'no internet connection.',
  'está sobrecarregado neste momento (é temporário, do lado do fornecedor). Tenta daqui a um minuto.': 'it is overloaded right now (temporary, on the provider’s side). Try again in a minute.',
  'não respondeu a tempo ({s} s). Modelos grandes podem estar sobrecarregados: tenta outra vez ou usa o Groq.': 'it did not answer in time ({s} s). Large models can be overloaded: try again or use Groq.',
  'Nenhum fornecedor de IA configurado. Abre as Definições e cola uma API key gratuita (ou ativa o Ollama).': 'No AI provider is set up. Open Settings and paste a free API key (or turn on Ollama).',
  '{name} (modelo mais leve)': '{name} (lighter model)',
  '{name}: sobrecarregado neste momento': '{name}: overloaded right now',
  '{name} interrompeu a resposta: {err}': '{name} interrupted the answer: {err}',
  'Nenhuma IA conseguiu responder.': 'No AI was able to answer.',
  'Responde apenas com a palavra: ok': 'Reply with only this word: ok',
  'A IA não devolveu JSON': 'The AI did not return JSON',

  // Provider descriptions
  'Muito rápido (1–2 s)': 'Very fast (1–2 s)',
  'Muito rápido (1–3 s)': 'Very fast (1–3 s)',
  'Rápido (2–4 s)': 'Fast (2–4 s)',
  'Médio (3–8 s)': 'Medium (3–8 s)',
  'Mais lento (5–10 s)': 'Slower (5–10 s)',
  'Variável (3–15 s)': 'Varies (3–15 s)',
  'Rápido': 'Fast',
  'Depende do computador (lento a carregar da 1.ª vez)': 'Depends on your computer (slow to load the first time)',
  'Depende do computador': 'Depends on your computer',
  'Grátis com limite diário generoso. Melhor escolha para o chat.': 'Free with a generous daily limit. The best choice for chat.',
  'Abre console.groq.com/keys e entra com Google ou email.': 'Open console.groq.com/keys and sign in with Google or email.',
  'Carrega em «Create API Key», dá um nome e confirma.': 'Click “Create API Key”, give it a name and confirm.',
  'Copia a key (começa por gsk_) e cola-a aqui.': 'Copy the key (it starts with gsk_) and paste it here.',
  'Grátis com limites por minuto. Aguenta aulas muito longas de uma vez.': 'Free with per-minute limits. Handles very long lectures in one go.',
  'Abre aistudio.google.com/apikey com a tua conta Google.': 'Open aistudio.google.com/apikey with your Google account.',
  'Carrega em «Create API key».': 'Click “Create API key”.',
  'Copia a key (começa por AIza) e cola-a aqui.': 'Copy the key (it starts with AIza) and paste it here.',
  'Grátis, cerca de 1 milhão de tokens por dia.': 'Free, about 1 million tokens a day.',
  'Abre cloud.cerebras.ai e cria conta.': 'Open cloud.cerebras.ai and create an account.',
  'No menu, abre «API Keys» e gera uma key.': 'In the menu, open “API Keys” and generate a key.',
  'Copia a key (começa por csk-) e cola-a aqui.': 'Copy the key (it starts with csk-) and paste it here.',
  'Exige um cartão associado à conta (erro 402 sem ele), mesmo para uso leve. Só vale a pena se já tiveres conta com pagamento.': 'Requires a card on the account (error 402 without one), even for light use. Only worth it if you already have a paid account.',
  'Abre cloud.sambanova.ai e cria conta.': 'Open cloud.sambanova.ai and create an account.',
  'Em «Plans & Billing», associa um método de pagamento.': 'Under “Plans & Billing”, add a payment method.',
  'Abre «APIs» › «Create API Key», copia-a e cola-a aqui.': 'Open “APIs” › “Create API Key”, copy it and paste it here.',
  'Só os modelos GLM «Flash» são grátis. A app nunca troca para um modelo pago.': 'Only the GLM “Flash” models are free. The app never switches to a paid model.',
  'Abre z.ai e cria conta.': 'Open z.ai and create an account.',
  'Abre a área de API Keys e carrega em «Create API Key».': 'Open the API Keys area and click “Create API Key”.',
  'Copia a key e cola-a aqui. Mantém um modelo «-flash» (ex.: glm-4.7-flash).': 'Copy the key and paste it here. Keep a “-flash” model (e.g. glm-4.7-flash).',
  'Grátis com limite de pedidos. Bons modelos grandes, mas demora mais.': 'Free with a request limit. Good large models, but slower.',
  'Abre build.nvidia.com e entra (conta NVIDIA grátis).': 'Open build.nvidia.com and sign in (free NVIDIA account).',
  'Avatar › «API Keys» › «Generate API Key». Copia logo: só é mostrada uma vez (começa por nvapi-).': 'Avatar › “API Keys” › “Generate API Key”. Copy it right away: it is shown only once (it starts with nvapi-).',
  'Para trocar de modelo, abre a página do modelo e copia o texto de "model" no exemplo de código.': 'To change the model, open the model’s page and copy the "model" text from the code example.',
  'Só os modelos terminados em :free são grátis, com ~50 pedidos por dia.': 'Only models ending in :free are free, with ~50 requests a day.',
  'Abre openrouter.ai/keys e cria conta.': 'Open openrouter.ai/keys and create an account.',
  'Carrega em «Create Key».': 'Click “Create Key”.',
  'Copia a key (começa por sk-or-) e cola-a aqui.': 'Copy the key (it starts with sk-or-) and paste it here.',
  'Pago: o plano grátis da Mistral não ativa API keys. Para os modelos da Mistral sem pagar, usa a NVIDIA NIM.': 'Paid: Mistral’s free plan does not enable API keys. To use Mistral models without paying, use NVIDIA NIM.',
  'Só funciona com um plano pago em console.mistral.ai.': 'Only works with a paid plan at console.mistral.ai.',
  'Corre no teu computador, sem internet e sem limites. Respostas mais fracas do que na cloud.': 'Runs on your computer, with no internet and no limits. Weaker answers than in the cloud.',
  'Instala a app em ollama.com/download.': 'Install the app from ollama.com/download.',
  'No Terminal: ollama pull qwen2.5:7b': 'In the terminal: ollama pull qwen2.5:7b',
  'Deixa a app Ollama aberta.': 'Keep the Ollama app open.',
  'Alternativa ao Ollama, com interface gráfica.': 'An alternative to Ollama, with a graphical interface.',
  'Instala o LM Studio (lmstudio.ai) e descarrega um modelo.': 'Install LM Studio (lmstudio.ai) and download a model.',
  'No separador «Developer», liga o servidor local.': 'In the “Developer” tab, turn on the local server.',
};

let current = 'pt';
let englishLocale = 'en-GB';

/** 'auto' follows the computer: Portuguese when it is the first system language, English otherwise. */
function resolveLang(setting, systemLanguages = []) {
  if (setting === 'pt' || setting === 'en') return setting;
  return /^pt\b/i.test(systemLanguages[0] || '') ? 'pt' : 'en';
}

function setLang(setting, systemLanguages = []) {
  current = resolveLang(setting, systemLanguages);
  englishLocale = systemLanguages.find((l) => /^en-[A-Z]{2}$/i.test(l)) || 'en-GB';
  return current;
}

const lang = () => current;
/** Locale for dates and numbers. */
const locale = () => (current === 'en' ? englishLocale : 'pt-PT');

function t(key, vars) {
  const text = current === 'en' ? (EN[key] ?? key) : key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : text;
}

/** Titles the app made up itself ("Aula de 26/12, 14:30"): only these may be replaced by the AI's title. */
const isDefaultTitle = (title) => /^(Nova aula|Aula sem título)$|^(Aula de \d|Lecture on ).*, \d{1,2}[:.]\d{2}(\s?[ap]\.?m\.?)?$/i.test(title);

module.exports = { isDefaultTitle, EN, t, lang, locale, setLang, resolveLang };
