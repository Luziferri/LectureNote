import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic, MicOff, Pause, Play, Square, Highlighter, MessageSquarePlus, ImagePlus, ChevronDown,
  RotateCcw, RotateCw, Monitor, ImageUp, Languages, Loader2, Circle, Volume2, Volume1, VolumeX,
} from 'lucide-react';
import { useStore } from '../store.js';
import { IconButton, Menu, cx } from './ui.jsx';
import { fmtTime, mediaUrl, sc } from '../lib/format.js';
import { listMics } from '../lib/audio.js';
import { AUDIO_PRESETS, currentPreset } from '../lib/audioPresets.js';
import { t } from '../lib/i18n.js';

export const SOURCES = [
  { id: 'mic', label: 'Microfone', hint: 'aula na sala' },
  { id: 'system', label: 'Áudio do computador', hint: 'Teams, Zoom, Meet' },
  { id: 'both', label: 'Microfone + computador', hint: 'reunião em que falas' },
];

/** Where the sound comes from. Used before and during a recording. */
function SourceMenu({ during }) {
  const settings = useStore((s) => s.settings);
  const s = useStore.getState();
  const cur = SOURCES.find((x) => x.id === (settings.audioSource || 'mic')) || SOURCES[0];
  return (
    <Menu
      placement="top"
      width={300}
      trigger={() => (
        <button type="button" className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-small text-muted hover:bg-hover hover:text-ink" title={t('Fonte de áudio')}>
          {cur.id === 'mic' ? <Mic size={14} /> : <Monitor size={14} />}{t(cur.label)}<ChevronDown size={12} />
        </button>
      )}
      items={[
        { header: t('O que gravar') },
        ...SOURCES.map((x) => ({ label: t(x.label), hint: t(x.hint), checked: x.id === cur.id, onClick: () => (during ? s.switchSource(x.id) : s.saveSettings({ audioSource: x.id })) })),
      ]}
    />
  );
}

/** Quick A/B: switch the audio profile right before recording. */
function ProfileMenu() {
  const settings = useStore((s) => s.settings);
  const cur = currentPreset(settings);
  return (
    <Menu
      placement="top"
      width={320}
      trigger={() => (
        <button type="button" className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-small text-muted hover:bg-hover hover:text-ink" title={t('Perfil de áudio')}>
          {cur === 'custom' ? t('Áudio: personalizado') : t('Áudio: {name}', { name: t(AUDIO_PRESETS[cur].label) })}<ChevronDown size={12} />
        </button>
      )}
      items={[
        { header: t('Perfil de áudio') },
        ...Object.entries(AUDIO_PRESETS).map(([id, p]) => ({ label: t(p.label), checked: id === cur, onClick: () => useStore.getState().saveSettings(p.values) })),
      ]}
    />
  );
}

const LANG_LABEL = { auto: 'Auto', pt: 'Português (PT)', 'pt-BR': 'Português (BR)', en: 'English', nl: 'Nederlands' };

/** Live waveform: vertical bars driven by the mic analyser, in the highlighter hue. */
function Waveform({ active }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W = 132;
    const H = 32;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    const BARS = 22;
    const smooth = new Array(BARS).fill(0);
    let raf;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c6f24e';
    const idle = getComputedStyle(document.documentElement).getPropertyValue('--control').trim() || '#444';
    const draw = () => {
      const lv = useStore.getState().readLevels(BARS);
      ctx.clearRect(0, 0, W, H);
      const bw = 3;
      const gap = (W - BARS * bw) / (BARS - 1);
      for (let i = 0; i < BARS; i++) {
        smooth[i] += ((active ? lv[i] : 0) - smooth[i]) * 0.35;
        const h = Math.max(3, Math.min(H, 3 + smooth[i] * (H - 3) * 1.25));
        ctx.fillStyle = active && smooth[i] > 0.04 ? color : idle;
        const x = i * (bw + gap);
        const y = (H - h) / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, h, 1.5);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return <canvas ref={ref} style={{ width: 132, height: 32 }} aria-label={t('Nível do microfone')} role="img" />;
}

function QuickActions({ noteId }) {
  const s = useStore.getState();
  const now = () => s.currentMoment(noteId);
  return (
    <div className="flex items-center gap-0.5">
      <IconButton label={sc(t('Destacar este momento (⇧⌘H)'))} onClick={() => s.addAnnotation(noteId, 'highlight')}><Highlighter size={17} /></IconButton>
      <IconButton label={sc(t('Comentar este momento (⇧⌘C)'))} onClick={() => useStore.setState({ commentDraft: { noteId, tMs: now() } })}><MessageSquarePlus size={17} /></IconButton>
      <Menu
        align="right"
        placement="top"
        width={240}
        trigger={() => <IconButton label={t('Anexar imagem ou slide')}><ImagePlus size={17} /></IconButton>}
        items={[
          { label: t('Capturar janela ou ecrã'), icon: Monitor, hint: sc('⇧⌘S'), onClick: () => useStore.setState({ picker: { noteId, tMs: now() } }) },
          { label: t('Escolher imagem…'), icon: ImageUp, onClick: () => s.pickImage(noteId) },
        ]}
      />
    </div>
  );
}

function Shell({ children }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-7 pb-1">
      <div className="pointer-events-auto flex w-full max-w-[820px] items-center gap-2 rounded-card bg-raised px-4 py-3 shadow-[0_16px_48px_rgba(0,0,0,0.45)]">
        {children}
      </div>
    </div>
  );
}

function RecorderBar({ noteId, note }) {
  const r = useStore((s) => s.recording);
  const settings = useStore((s) => s.settings);
  const s = useStore.getState();
  const [mics, setMics] = useState([]);
  useEffect(() => { listMics().then(setMics).catch(() => {}); }, [r.micLabel]);
  const lang = note.language || settings.language || 'auto';
  const setLang = (id) => { s.updateNote(noteId, { language: id }); window.ln.rec.setLanguage(noteId, id); };
  const paused = r.state === 'paused';
  const finishing = r.state === 'finishing' || r.state === 'starting';
  const hint = useStore((st) => (st.languageHint?.noteId === noteId ? st.languageHint : null));
  const sig = r.signal?.quality;
  const SIG = {
    good: { dot: 'bg-accent', text: t('Voz boa') },
    weak: { dot: 'bg-warn', text: t('Voz fraca · aproxima o portátil') },
    none: { dot: 'bg-danger', text: t('Sem voz') },
  }[paused ? '' : sig];
  const dismiss = () => { useStore.setState({ languageHint: null }); window.ln.rec.dismissLanguageHint(noteId); };

  return (
    <>
    {hint && (
      <div className="pointer-events-none absolute inset-x-0 bottom-[92px] z-10 flex justify-center px-7">
        <div className="rise pointer-events-auto flex items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-body text-ground shadow-[0_10px_30px_rgba(0,0,0,0.4)]">
          <Languages size={15} />
          <span>{t('Parece que estão a falar')} <b>{hint.name}</b>{t(', mas a aula está em')} {t(LANG_LABEL[lang] || lang)}.</span>
          <button type="button" className="rounded-full bg-ground px-3 py-1 text-small font-medium text-ink" onClick={() => { setLang(hint.lang === 'pt' ? 'pt' : hint.lang); useStore.setState({ languageHint: null }); }}>{t('Mudar')}</button>
          <button type="button" className="text-small opacity-70 hover:opacity-100" onClick={dismiss}>{t('Ignorar')}</button>
        </div>
      </div>
    )}
    <Shell>
      <div className="flex flex-col items-start gap-1">
        <Waveform active={r.state === 'recording' && !r.muted} />
        {r.liveModel && (
          <span className="text-[11px] leading-3 text-faint" title={t('Modelos Whisper em uso agora')}>
            {t('Ao vivo:')} <span className="text-muted">{r.liveModel}</span>
            {r.refineModel && <> · {r.refining ? <span className="text-accent-ink">{t('a corrigir com')} {r.refineModel}…</span> : <>{t('Correção:')} <span className="text-muted">{r.refineModel}</span></>}</>}
          </span>
        )}
        {SIG && (
          <span className="flex items-center gap-1.5 text-[11px] leading-3 text-faint" title={r.signal?.rumbly ? t('Há ruído grave na sala: o filtro foi reforçado automaticamente') : undefined}>
            <span className={cx('h-1.5 w-1.5 rounded-full', SIG.dot)} />{SIG.text}{r.signal?.rumbly && t(' · filtro de ruído ativo')}
          </span>
        )}
      </div>
      <div className="flex items-center">
        <Menu
          placement="top"
          width={280}
          trigger={() => (
            <button type="button" className="flex h-8 items-center gap-0.5 rounded-full px-2 text-muted hover:bg-hover hover:text-ink" title={t('A gravar: {name}', { name: r.micLabel || t('microfone') })} aria-label={t('Escolher fonte de áudio e microfone')}>
              {(settings.audioSource || 'mic') === 'mic' ? <Mic size={16} /> : <Monitor size={16} />}<ChevronDown size={12} className="shrink-0" />
            </button>
          )}
          items={[
            { header: t('O que gravar') },
            ...SOURCES.map((x) => ({ label: t(x.label), hint: t(x.hint), checked: x.id === (settings.audioSource || 'mic'), onClick: () => s.switchSource(x.id) })),
            'sep',
            { header: t('Microfone') },
            ...mics.map((m) => ({ label: m.label, checked: (settings.micDeviceId || 'default') === m.id || r.micLabel?.startsWith(m.label), onClick: () => s.switchMic(m.id) })),
          ]}
        />
        <IconButton label={r.muted ? sc(t('Ativar microfone (⇧⌘M)')) : sc(t('Silenciar microfone (⇧⌘M)'))} active={r.muted} onClick={s.toggleMute}>
          <MicOff size={17} className={r.muted ? 'text-danger' : ''} />
        </IconButton>
        <Menu
          placement="top"
          width={200}
          trigger={() => (
            <button type="button" className="flex h-8 items-center gap-1 rounded-full px-2.5 text-small text-muted hover:bg-hover hover:text-ink" title={t('Idioma')}>
              <Languages size={14} />{t(LANG_LABEL[lang])}
            </button>
          )}
          items={[{ header: t('Idioma falado') }, ...Object.entries(LANG_LABEL).map(([id, label]) => ({ label: id === 'auto' ? t('Automático') : t(label), checked: id === lang, onClick: () => setLang(id) }))]}
        />
      </div>

      <div className="flex flex-1 items-center justify-center gap-3">
        <IconButton size="lg" label={paused ? sc(t('Retomar (⇧⌘P)')) : sc(t('Pausar (⇧⌘P)'))} className="bg-raised2" onClick={s.pauseRecording} disabled={finishing}>
          {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
        </IconButton>
        <div className="min-w-[72px] text-center">
          <div className="tnum text-section font-semibold text-ink">{fmtTime(r.elapsedMs)}</div>
          <div className="text-[11px] leading-3 text-faint">
            {r.state === 'starting' ? t('a iniciar') : finishing ? t('a terminar') : paused ? t('em pausa') : r.pending > 1 ? t('{n} na fila', { n: r.pending }) : t('a gravar')}
          </div>
        </div>
        <button
          type="button"
          onClick={s.stopRecording}
          disabled={finishing}
          aria-label={t('Parar gravação')}
          title={sc(t('Parar gravação (⇧⌘.)'))}
          className="flex h-10 items-center gap-2 rounded-full bg-danger px-4 text-body font-medium text-white transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:opacity-50"
        >
          {finishing ? <Loader2 size={14} className="animate-spin" /> : <Square size={12} fill="currentColor" />}{t('Parar')}
        </button>
      </div>

      <QuickActions noteId={noteId} />
    </Shell>
    </>
  );
}

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];

function PlayerBar({ noteId, data }) {
  const audio = useRef(null);
  const bar = useRef(null);
  const jump = useStore((s) => s.jump);
  const recording = useStore((s) => s.recording);
  const s = useStore.getState();
  const [pos, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const [volume, setVolume] = useState(() => read('ln.volume', 1));
  const [muted, setMuted] = useState(() => read('ln.muted', false));
  useEffect(() => {
    const a = audio.current;
    if (a) { a.volume = volume; a.muted = muted || volume === 0; }
    try { localStorage.setItem('ln.volume', JSON.stringify(volume)); localStorage.setItem('ln.muted', JSON.stringify(muted)); } catch { /* private storage */ }
  }, [volume, muted]);
  const toggleMute = () => { if (muted || volume === 0) { setMuted(false); if (volume === 0) setVolume(0.6); } else setMuted(true); };
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const [hover, setHover] = useState(null);
  const duration = Math.max(data.note.duration_ms, 1);
  const chapters = useMemo(() => {
    const secs = data.note.summary?.sections?.filter((x) => x.start_ms < duration) || [];
    if (!secs.length) return [{ title: data.note.title, start_ms: 0, end_ms: duration }];
    return secs.map((sec, i) => ({ ...sec, start_ms: i === 0 ? 0 : sec.start_ms, end_ms: secs[i + 1]?.start_ms ?? duration }));
  }, [data.note.summary, duration, data.note.title]);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    let last = 0;
    const onTime = () => {
      const ms = a.currentTime * 1000;
      setT(ms);
      if (Math.abs(ms - last) > 240) { last = ms; useStore.setState({ playback: { noteId, tMs: ms, playing: !a.paused } }); }
    };
    const onPlay = () => { setPlaying(true); useStore.setState({ playback: { noteId, tMs: a.currentTime * 1000, playing: true } }); };
    const onPause = () => { setPlaying(false); useStore.setState({ playback: { noteId, tMs: a.currentTime * 1000, playing: false } }); };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onPause);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onPause);
      a.pause();
      useStore.setState({ playback: { noteId: null, tMs: 0, playing: false } });
    };
  }, [noteId]);

  useEffect(() => {
    if (!jump || jump.noteId !== noteId || !audio.current) return;
    // Seek only. If it was already playing it keeps playing from the new point; if paused it stays paused.
    audio.current.currentTime = jump.tMs / 1000;
    setT(jump.tMs);
    useStore.setState({ playback: { noteId, tMs: jump.tMs, playing: !audio.current.paused } });
    if (jump.play) audio.current.play().catch(() => {});
  }, [jump, noteId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, [contenteditable="true"]')) return;
      if (e.code === 'Space') { e.preventDefault(); toggle(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggle = () => { const a = audio.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); };
  const skip = (d) => { const a = audio.current; if (a) a.currentTime = Math.max(0, a.currentTime + d); };
  const cycleSpeed = () => { const i = SPEEDS.indexOf(speed); const n = SPEEDS[(i + 1) % SPEEDS.length]; setSpeed(n); if (audio.current) audio.current.playbackRate = n; };
  const posToMs = (clientX) => { const r = bar.current.getBoundingClientRect(); return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration; };
  const seek = (e) => { const ms = posToMs(e.clientX); audio.current.currentTime = ms / 1000; setT(ms); };
  const hoverChapter = hover != null ? chapters.find((c) => hover >= c.start_ms && hover < c.end_ms) : null;

  return (
    <Shell>
      <audio ref={audio} src={mediaUrl(data.note.audio_path)} preload="metadata" />
      <div className="flex w-full flex-col gap-2">
        <div className="relative">
          <div
            ref={bar}
            className="relative flex h-4 cursor-pointer items-center gap-[3px]"
            onClick={seek}
            onMouseMove={(e) => setHover(posToMs(e.clientX))}
            onMouseLeave={() => setHover(null)}
            role="slider"
            aria-label={t('Posição na gravação')}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration / 1000)}
            aria-valuenow={Math.round(pos / 1000)}
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'ArrowRight') skip(5); if (e.key === 'ArrowLeft') skip(-5); }}
          >
            {chapters.map((c, i) => {
              const w = ((c.end_ms - c.start_ms) / duration) * 100;
              const fill = Math.max(0, Math.min(1, (pos - c.start_ms) / (c.end_ms - c.start_ms)));
              return (
                <div key={i} className="relative h-[3px] overflow-hidden rounded-full bg-control/60" style={{ width: `${w}%` }}>
                  <div className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${fill * 100}%` }} />
                </div>
              );
            })}
            <span className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink" style={{ left: `${(pos / duration) * 100}%` }} />
          </div>
          {hover != null && (
            <div className="pointer-events-none absolute bottom-6 z-10 -translate-x-1/2 whitespace-nowrap rounded-xl bg-ink px-3 py-1.5 text-center text-small text-ground" style={{ left: `${(hover / duration) * 100}%` }}>
              {chapters.length > 1 && hoverChapter && <div className="max-w-[260px] truncate font-medium">{hoverChapter.title}</div>}
              <div className="tnum">{fmtTime(hover)}</div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1">
          <span className="tnum w-14 text-small text-faint">{fmtTime(pos)}</span>
          <div className="group/vol flex items-center">
            <IconButton label={muted || volume === 0 ? t('Ativar som') : t('Silenciar')} active={muted || volume === 0} onClick={toggleMute}><VolIcon size={17} /></IconButton>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => { const v = Number(e.target.value); setVolume(v); setMuted(v === 0); }}
              aria-label={t('Volume')}
              title={t('Volume {pct}%', { pct: Math.round((muted ? 0 : volume) * 100) })}
              className="h-1 w-20 cursor-pointer"
              style={{ accentColor: 'var(--text)' }}
            />
          </div>
          <div className="flex flex-1 items-center justify-center gap-1">
            <IconButton label={t('Recuar 5 s')} onClick={() => skip(-5)}><RotateCcw size={17} /></IconButton>
            <IconButton size="lg" label={playing ? t('Pausa (espaço)') : t('Reproduzir (espaço)')} className="bg-ink text-ground hover:bg-ink hover:text-ground hover:opacity-90" onClick={toggle}>
              {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
            </IconButton>
            <IconButton label={t('Avançar 5 s')} onClick={() => skip(5)}><RotateCw size={17} /></IconButton>
            <button type="button" onClick={cycleSpeed} className="tnum ml-1 h-8 w-12 rounded-full text-small font-medium text-muted hover:bg-hover hover:text-ink" title={t('Velocidade')}>{speed}×</button>
          </div>
          <IconButton label={t('Continuar a gravar nesta aula')} disabled={!!recording} onClick={() => s.startRecording(noteId)}><Circle size={15} className="text-danger" fill="currentColor" /></IconButton>
          <QuickActions noteId={noteId} />
          <span className="tnum w-14 text-right text-small text-faint">{fmtTime(duration)}</span>
        </div>
      </div>
    </Shell>
  );
}

function IdleBar({ noteId }) {
  const recording = useStore((s) => s.recording);
  const importing = useStore((s) => s.importing[noteId]);
  const s = useStore.getState();
  if (importing) return null;
  return (
    <Shell>
      <Waveform active={false} />
      <SourceMenu />
      <ProfileMenu />
      <div className="flex-1 text-body text-muted">{recording ? t('Há outra aula a gravar.') : t('Pronto para gravar.')}</div>
      <button
        type="button"
        onClick={() => s.startRecording(noteId)}
        disabled={!!recording}
        className="flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-body font-medium text-ground transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:opacity-40"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-danger" />{t('Gravar')}
      </button>
    </Shell>
  );
}

export default function ControlBar({ noteId, data }) {
  const recording = useStore((s) => s.recording);
  if (recording?.noteId === noteId) return <RecorderBar noteId={noteId} note={data.note} />;
  if (data.note.audio_path && data.note.duration_ms > 0) return <PlayerBar noteId={noteId} data={data} />;
  return <IdleBar noteId={noteId} />;
}

export { cx };
