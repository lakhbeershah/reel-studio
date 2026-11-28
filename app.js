const SAMPLE_PAPA_PROMPT = `Create a reel with reel-director:

1. SCRIPT (or raw idea):
   (calm, grounded) बाप और बेटे के रिश्ते में कभी 'आई लव यू' नहीं होता। (pause 0.6s)
   (soft, nostalgic) वहां प्यार बस इतना होता है... "गाड़ी धीरे चलाना"... "पैसे कम तो नहीं पड़े?" (pause 0.8s)
   (heavy, quiet realization) बचपन में जो सख़्ती लगती थी ना... जब खुद ज़िम्मेदारी उठाई, तब समझ आया... (pause 0.5s) (warm, slightly emotional) वो सख़्त नहीं थे, बस हमारे लिए ढाल थे। (pause 1s)
   (gentle, heartfelt) आज बिना किसी काम के कॉल करना... और बस इतना पूछ लेना... (whisper/soft) "पापा, आप ठीक हो ना?"
- Hook permission: Keep exact wording

2. VOICE:
- Male deep narrator (calm, warm, slightly raspy Hindi voice — unhurried, heartfelt delivery)

3. CHARACTERS & WORLD:
- A quiet middle-class Indian father (50s, graying hair, simple cotton shirt) and his grown-up son (mid-20s). Gate keys, silently checking son's wallet, childhood umbrella in the rain, ending on phone screen at night.
- Color & Lighting Mood: Cool Dusk Blue & Muted Slate -> Deep Warm Amber & Golden Nostalgia

4. STYLE:
- watercolor

5. MUSIC & SOUND VIBE:
- Soft slow felt piano + subtle warm cello swell on "ढाल थे" + faint evening rain hush + gentle silence before "पापा, आप ठीक हो ना?"

6. ENDING CTA & LENGTH:
- आज बिना काम के कॉल कर लेना 🤍`;

const isLocalHost = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port === '4310';

const state = {
  apiBase: isLocalHost ? '' : (localStorage.getItem('reelStudioApiBase') || ''),
  pin: localStorage.getItem('reelStudioPin') || '',
  view: 'studio',
  promptMode: 'raw',
  executionMode: 'auto',
  voiceMode: 'preloaded',
  selectedVoice: null,
  voices: [],
  styleCategories: [],
  history: [],
  queue: [],
  selectedVaultSlug: null,
  activeInfoTab: 'treatment',
  publishStatus: {},
  activeJobId: null,
  pollingJobId: null,
  lastGeneratedOutPath: null,
  lastGeneratedSlug: null,
};

const $ = id => document.getElementById(id);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function apiUrl(relPath) {
  if (/^https?:\/\//i.test(relPath)) return relPath;
  return `${state.apiBase}${relPath}`;
}

function mediaUrl(filePath) {
  let u = `${state.apiBase}/media?path=${encodeURIComponent(filePath)}`;
  if (!isLocalHost && state.pin) u += `&pin=${encodeURIComponent(state.pin)}`;
  return u;
}

function toast(msg, kind = 'info', ttl = 5500) {
  const stack = $('toastStack');
  const el = document.createElement('div');
  el.className = `toast is-${kind}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => { el.remove(); }, ttl);
}

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (state.pin) headers['X-Studio-Pin'] = state.pin;
  const r = await fetch(apiUrl(url), { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && data.error === 'PIN_REQUIRED') {
    showPinModal('Invalid or missing Studio PIN');
    throw new Error('Studio Access PIN required');
  }
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }
}

function formatBytes(bytes) {
  if (!bytes) return '—';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
}

function formatEta(sec) {
  if (sec == null || !Number.isFinite(sec)) return 'Estimating…';
  if (sec <= 0) return 'Done';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `~${m}m ${s}s left` : `~${s}s left`;
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso.slice(0, 16);
  }
}

// Remote GitHub Pages Discovery + PIN Modal
async function resolveRemoteBackendConfig() {
  const qp = new URLSearchParams(location.search);
  if (qp.get('api')) {
    state.apiBase = qp.get('api').replace(/\/+$/, '');
    localStorage.setItem('reelStudioApiBase', state.apiBase);
  }
  if (qp.get('pin')) {
    state.pin = qp.get('pin').trim();
    localStorage.setItem('reelStudioPin', state.pin);
  }
  if (isLocalHost) return;
  try {
    const r = await fetch(`./backend.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) {
      const cfg = await r.json();
      if (cfg.apiBase && /^https?:\/\//i.test(cfg.apiBase)) {
        state.apiBase = cfg.apiBase.replace(/\/+$/, '');
        localStorage.setItem('reelStudioApiBase', state.apiBase);
      }
    }
  } catch {}
  if (!state.apiBase && !/\.github\.io$/i.test(location.hostname) && /^https?:/i.test(location.protocol)) {
    state.apiBase = location.origin;
  }
}

function showPinModal(errMsg = '') {
  $('remoteBackendInput').value = state.apiBase || '';
  $('remotePinInput').value = state.pin || '';
  if (errMsg) {
    $('pinErrorNote').hidden = false;
    $('pinErrorNote').textContent = errMsg;
  } else {
    $('pinErrorNote').hidden = true;
  }
  $('pinModal').hidden = false;
}

// View switching
function switchView(viewName) {
  state.view = viewName;
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('is-active', b.dataset.view === viewName));
  $('viewStudio').classList.toggle('is-active', viewName === 'studio');
  $('viewVault').classList.toggle('is-active', viewName === 'vault');
}

function setPromptMode(mode) {
  state.promptMode = mode;
  $('modeRawBtn').classList.toggle('is-active', mode === 'raw');
  $('modeGuidedBtn').classList.toggle('is-active', mode === 'guided');
  $('rawPromptPane').hidden = mode !== 'raw';
  $('guidedPromptPane').hidden = mode !== 'guided';
}

function setExecutionMode(mode) {
  state.executionMode = mode;
  $('execAutoBtn').classList.toggle('is-active', mode === 'auto');
  $('execQueueBtn').classList.toggle('is-active', mode === 'queue_antigravity');
  $('generateReelBtn').textContent = mode === 'queue_antigravity'
    ? 'Queue for Antigravity (_queue)'
    : 'Generate Reel Video';
}

function parseRawPromptIntoFields(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return toast('Paste a prompt first before unpacking.', 'error');

  const section = (numPattern) => {
    const re = new RegExp(`(?:^|\\n)\\s*${numPattern}[^\\n]*\\n([\\s\\S]*?)(?=\\n\\s*\\d+\\.\\s*[A-Z]|$)`, 'i');
    const m = txt.match(re);
    return m ? m[1].trim() : '';
  };

  const s1 = section('1\\.\\s*SCRIPT');
  const s2 = section('2\\.\\s*VOICE');
  const s3 = section('3\\.\\s*CHARACTERS');
  const s4 = section('4\\.\\s*STYLE');
  const s5 = section('5\\.\\s*MUSIC');
  const s6 = section('6\\.\\s*ENDING');

  if (s1) {
    const cleanScript = s1
      .replace(/^[-*]\s*Hook permission:.*$/gim, '')
      .split(/\r?\n/).map(l => l.replace(/^\s{2,}/, '')).join('\n').trim();
    $('scriptInput').value = cleanScript;
    const hpMatch = s1.match(/Hook permission:\s*(.+)/i);
    if (hpMatch) $('hookPermissionInput').checked = /exact/i.test(hpMatch[1]);
  } else {
    $('scriptInput').value = txt;
  }

  if (s2) {
    const low = s2.toLowerCase();
    if (/charvi/i.test(low)) {
      setVoiceMode('preloaded');
      const v = state.voices.find(x => x.name.startsWith('charvi_'));
      if (v) selectVoice(v);
    } else if (/male|deep|baritone|father|papa|elder/i.test(low)) {
      const v = state.voices.find(x => x.name === 'v1_eld.wav') || state.voices.find(x => x.name.includes('cand'));
      if (v) { setVoiceMode('preloaded'); selectVoice(v); }
      else { setVoiceMode('auto'); $('autoPersonaHint').value = s2.replace(/^[-*]\s*/, ''); }
    } else {
      setVoiceMode('auto');
      $('autoPersonaHint').value = s2.replace(/^[-*]\s*/, '');
    }
  }

  if (s3) {
    const colorM = s3.match(/Color\s*(?:&|and)?\s*Lighting[^:]*:\s*(.+)/i);
    if (colorM) $('paletteMoodInput').value = colorM[1].trim();
    const cwClean = s3.replace(/^[-*]\s*Color\s*(?:&|and)?\s*Lighting.*$/gim, '').replace(/^[-*]\s*/gm, '').trim();
    if (cwClean) $('charactersWorldInput').value = cwClean;
  }

  if (s4) {
    const slugGuess = s4.replace(/^[-*\s`]+/, '').split(/[\s(]/)[0].toLowerCase().trim();
    const mapped = slugGuess === 'watercolor-brush' ? 'watercolor' : slugGuess;
    const opt = Array.from($('styleSelect').options).find(o => o.value === mapped || o.value.includes(mapped));
    if (opt) $('styleSelect').value = opt.value;
  }

  if (s5) $('musicVibeInput').value = s5.replace(/^[-*]\s*/gm, '').trim();

  if (s6) {
    const lineM = s6.match(/On-screen closing line:\s*"?([^"\n]+)"?/i);
    $('endingCtaInput').value = (lineM ? lineM[1] : s6.replace(/^[-*]\s*/, '')).replace(/"/g, '').trim();
    const durM = s6.match(/(\d{2})\s*[–-]\s*(\d{2})s/);
    if (durM) $('targetDurInput').value = Math.round((+durM[1] + +durM[2]) / 2);
  }

  if (!$('reelTitleInput').value.trim()) {
    const firstWords = ($('scriptInput').value || txt).replace(/\([^)]+\)/g, '').trim().split(/\s+/).slice(0, 4).join(' ');
    $('reelTitleInput').value = firstWords.slice(0, 32) || 'Untitled Reel';
  }

  setPromptMode('guided');
  toast('Prompt unpacked into Guided Director Brief.', 'success');
}

// Voice Mode & Bank Rendering
function setVoiceMode(mode) {
  state.voiceMode = mode;
  $('vModePreloadedBtn').classList.toggle('is-active', mode === 'preloaded');
  $('vModeAutoBtn').classList.toggle('is-active', mode === 'auto');
  $('vModeDesignBtn').classList.toggle('is-active', mode === 'design');
  $('voicePreloadedPane').hidden = mode !== 'preloaded';
  $('voiceAutoPane').hidden = mode !== 'auto';
  $('voiceDesignPane').hidden = mode !== 'design';
}

function selectVoice(voice) {
  state.selectedVoice = voice;
  renderVoiceBank();
}

function renderVoiceBank() {
  const box = $('voiceBankList');
  $('voiceCountHint').textContent = `${state.voices.length} voice references loaded from E:\\VoiceStudio\\voices`;
  if (!state.voices.length) {
    box.innerHTML = '<div class="empty-note">No .wav / .mp3 voices found. Upload one or switch to Auto Voice.</div>';
    return;
  }

  box.innerHTML = '';
  for (const v of state.voices) {
    const isSel = state.selectedVoice?.path === v.path;
    const card = document.createElement('div');
    card.className = `voice-card${isSel ? ' is-selected' : ''}`;
    card.innerHTML = `
      <div class="voice-card-top">
        <span class="voice-title">${esc(v.title)}</span>
        <span class="voice-group">${esc(v.group.split('(')[0].trim())}</span>
      </div>
      <div class="voice-transcript">${esc(v.transcript || v.mood || v.name)}</div>
      <div class="voice-foot">
        <span class="voice-dur">${v.duration ? `${v.duration}s` : 'audio'}</span>
        <button class="mini-play-btn" type="button">Play Sample</button>
      </div>
    `;
    card.addEventListener('click', () => selectVoice(v));
    card.querySelector('.mini-play-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      selectVoice(v);
      const player = $('auditionAudioPlayer');
      player.hidden = false;
      player.src = mediaUrl(v.path);
      player.play().catch(() => {});
    });
    box.appendChild(card);
  }
}

function populateStyles(categories, filter = '') {
  const sel = $('styleSelect');
  const prev = sel.value || 'auto';
  const q = filter.trim().toLowerCase();
  sel.innerHTML = '';

  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = 'Auto-Select Best Style (Director Choice)';
  sel.appendChild(autoOpt);

  const recOpt = document.createElement('option');
  recOpt.value = 'watercolor';
  recOpt.textContent = 'Watercolor Brush (Code-Rendered Nostalgic Ink)';
  sel.appendChild(recOpt);

  for (const cat of categories) {
    const matching = cat.styles.filter(s =>
      !q || s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q) || cat.categoryEn.toLowerCase().includes(q)
    );
    if (!matching.length) continue;
    const og = document.createElement('optgroup');
    og.label = `${cat.categoryEn}`;
    for (const st of matching) {
      const o = document.createElement('option');
      o.value = st.slug;
      o.textContent = `${st.name} [${st.slug}]${st.needsImageGen ? ' (Art Asset Recommended)' : ''}`;
      og.appendChild(o);
    }
    sel.appendChild(og);
  }

  if (Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  else if (q && sel.options.length > 2) sel.selectedIndex = 2;
}

function buildPayload() {
  const vdGender = $('vdGender').value;
  const vdAge = $('vdAge').value;
  const vdPitch = $('vdPitch').value;
  const vdStyle = $('vdStyle').value;

  let resolvedAutoDesign = { gender: 'male', age: 'middle-aged', pitch: 'low pitch', style: 'warm intimate' };
  const combinedText = `${$('rawPromptInput').value} ${$('autoPersonaHint').value} ${$('scriptInput').value}`.toLowerCase();
  if (/female|charvi|woman|she|her|girl|late night rj/.test(combinedText)) {
    resolvedAutoDesign = { gender: 'female', age: 'young adult', pitch: 'medium', style: 'warm intimate' };
  }

  return {
    title: $('reelTitleInput').value.trim() || 'Reel Studio Project',
    mode: state.promptMode,
    executionMode: state.executionMode,
    rawPrompt: $('rawPromptInput').value,
    script: $('scriptInput').value,
    hookPermission: $('hookPermissionInput').checked ? 'Keep exact wording' : 'Optimize hook if helpful',
    voiceMode: state.voiceMode,
    voicePath: state.selectedVoice?.path || '',
    voiceTitle: state.selectedVoice?.title || '',
    voiceDesign: state.voiceMode === 'design'
      ? { gender: vdGender, age: vdAge, pitch: vdPitch, style: vdStyle }
      : resolvedAutoDesign,
    styleSlug: $('styleSelect').value,
    charactersWorld: $('charactersWorldInput').value.trim() || 'Direct it yourself',
    paletteMood: $('paletteMoodInput').value.trim() || 'Cool dusk slate to warm amber glow',
    musicVibe: $('musicVibeInput').value.trim() || 'Felt piano & warm cello swell',
    endingCta: $('endingCtaInput').value.trim(),
    targetDur: `${$('targetDurInput').value || 22}s`,
    instagramPreset: $('igPresetCheckbox').checked,
  };
}

// Progress & Stage Tracker
function updateProgressUI(job) {
  const pct = Math.max(0, Math.min(100, Math.round(job.progress ?? (job.status === 'done' ? 100 : 0))));
  $('jobPercentText').textContent = `${pct}%`;
  $('jobProgressBar').style.width = `${pct}%`;
  $('jobEtaText').textContent = job.status === 'done'
    ? 'Completed'
    : job.status === 'error'
      ? 'Stopped'
      : formatEta(job.etaSeconds);

  const s = (job.stage || '').toLowerCase();
  let activeIdx = -1;
  if (job.status === 'done') activeIdx = 4;
  else if (/render|master|mux|1080x1920|poster|frames/.test(s)) activeIdx = 3;
  else if (/score|piano|cello|mix/.test(s)) activeIdx = 2;
  else if (/caption|align|srt/.test(s)) activeIdx = 1;
  else if (/voice|synthesiz|omnivoice|prepar/.test(s)) activeIdx = 0;

  document.querySelectorAll('#stageTrack .stage-step').forEach((el, idx) => {
    el.classList.toggle('is-done', idx < activeIdx);
    el.classList.toggle('is-active', idx === activeIdx && job.status === 'running');
  });

  if (job.log?.length) {
    const pre = $('jobLogOutput');
    pre.textContent = job.log.join('\n');
    pre.scrollTop = pre.scrollHeight;
  }
}

async function pollJob(jobId, { onUpdate, onDone, onError }) {
  if (state.pollingJobId === jobId) return;
  state.pollingJobId = jobId;
  try {
    while (true) {
      await new Promise(r => setTimeout(r, 1100));
      try {
        const job = await api(`/api/jobs?id=${encodeURIComponent(jobId)}`);
        onUpdate?.(job);
        if (job.status === 'done') { onDone?.(job); break; }
        if (job.status === 'error') { onError?.(job); break; }
      } catch (err) {
        onError?.({ error: err.message });
        break;
      }
    }
  } finally {
    if (state.pollingJobId === jobId) state.pollingJobId = null;
  }
}

function applyRenderRunningState(job) {
  const genBtn = $('generateReelBtn');
  genBtn.disabled = true;
  genBtn.textContent = 'Rendering on Laptop…';
  $('generatedResultBox').hidden = true;
  $('jobStatusPill').className = 'status-pill is-running';
  $('jobStatusPill').textContent = 'RUNNING';
  $('jobTitleHeading').textContent = job.stage || `Rendering: ${job.slug}`;
  updateProgressUI(job);
}

async function applyRenderDoneState(job) {
  $('generateReelBtn').disabled = false;
  setExecutionMode(state.executionMode);
  updateProgressUI({ ...job, progress: 100, status: 'done' });
  $('jobStatusPill').className = 'status-pill is-done';
  $('jobStatusPill').textContent = 'COMPLETE';
  $('jobTitleHeading').textContent = job.type === 'queue' ? `Queued: ${job.slug}` : `Ready: ${job.slug}`;

  if (job.outPath) {
    state.lastGeneratedOutPath = job.outPath;
    state.lastGeneratedSlug = job.slug;
    $('generatedResultBox').hidden = false;
    $('generatedResultName').textContent = job.slug;
    $('generatedResultSpecs').textContent = '1080x1920 · Rec.709 IG Master';
    $('generatedVideoPlayer').src = mediaUrl(job.outPath);
  }
  await loadHistory(job.slug);
}

async function restoreActiveJob() {
  try {
    const res = await api('/api/jobs/active');
    const job = res.active;
    if (!job) return;
    state.activeJobId = job.id;
    if (job.status === 'running') {
      applyRenderRunningState(job);
      pollJob(job.id, {
        onUpdate: (j) => {
          $('jobTitleHeading').textContent = j.stage || j.slug;
          updateProgressUI(j);
        },
        onDone: async (j) => {
          await applyRenderDoneState(j);
          toast(`Reel "${j.slug}" finished rendering!`, 'success');
        },
        onError: (j) => {
          $('generateReelBtn').disabled = false;
          setExecutionMode(state.executionMode);
          $('jobStatusPill').className = 'status-pill is-error';
          $('jobStatusPill').textContent = 'FAILED';
          $('jobTitleHeading').textContent = 'Pipeline Error';
          updateProgressUI({ ...j, status: 'error' });
        },
      });
    } else if (job.status === 'done' && job.outPath) {
      await applyRenderDoneState(job);
    }
  } catch {}
}

async function auditionVoice() {
  const text = $('auditionLineInput').value.trim();
  if (!text) return toast('Enter a test line to audition.', 'error');

  const btn = $('auditionVoiceBtn');
  btn.disabled = true;
  btn.textContent = 'Synthesizing…';

  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const autoLang = $('autoLanguageSelect').value;
  const lang = autoLang === 'auto' ? (hasDevanagari ? 'hi' : 'en') : autoLang;

  const payload = {
    text,
    lang,
    steps: 24,
    voiceMode: state.voiceMode,
    refWav: state.selectedVoice?.path || '',
    refTextPath: state.selectedVoice?.txtPath || '',
    gender: $('vdGender').value,
    age: $('vdAge').value,
    pitch: $('vdPitch').value,
    style: $('vdStyle').value,
  };

  if (state.voiceMode === 'auto') {
    const autoP = buildPayload().voiceDesign;
    payload.gender = autoP.gender;
    payload.age = autoP.age;
    payload.pitch = autoP.pitch;
  }

  try {
    const { jobId } = await api('/api/voice-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    await pollJob(jobId, {
      onDone: (job) => {
        const player = $('auditionAudioPlayer');
        player.hidden = false;
        player.src = `${mediaUrl(job.wavPath)}&t=${Date.now()}`;
        player.play().catch(() => {});
        toast(`Audition ready (${job.probe?.duration ?? ''}s)`, 'success');
      },
      onError: (job) => toast(`Voice audition failed: ${job.error}`, 'error'),
    });
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Audition Voice';
  }
}

async function generateReel() {
  const payload = buildPayload();
  const textCheck = payload.mode === 'raw' ? payload.rawPrompt : payload.script;
  if (!textCheck.trim()) return toast('Paste a prompt or enter a narration script first.', 'error');

  const genBtn = $('generateReelBtn');
  genBtn.disabled = true;
  genBtn.textContent = 'Starting…';
  $('generatedResultBox').hidden = true;
  $('jobStatusPill').className = 'status-pill is-running';
  $('jobStatusPill').textContent = 'RUNNING';
  $('jobTitleHeading').textContent = `Sending to laptop: ${payload.title}`;
  updateProgressUI({ progress: 1, etaSeconds: 120, status: 'running', log: ['Dispatching render job to laptop...'] });

  try {
    const res = await api('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    state.activeJobId = res.jobId;
    state.lastGeneratedSlug = res.slug;

    if (res.queued) {
      await applyRenderDoneState({
        slug: res.slug, type: 'queue', status: 'done', progress: 100, etaSeconds: 0,
        log: [`Saved brief to ${res.briefPath}`, res.agentCommand],
      });
      await copyText(res.agentCommand);
      toast(`Queued "${res.slug}" in _queue for Antigravity custom direction!`, 'success');
      return;
    }

    await pollJob(res.jobId, {
      onUpdate: (job) => {
        $('jobTitleHeading').textContent = job.stage || res.slug;
        updateProgressUI(job);
      },
      onDone: async (job) => {
        await applyRenderDoneState(job);
        toast(`Reel "${res.slug}" ready in Video Vault!`, 'success');
      },
      onError: (job) => {
        genBtn.disabled = false;
        setExecutionMode(state.executionMode);
        $('jobStatusPill').className = 'status-pill is-error';
        $('jobStatusPill').textContent = 'FAILED';
        $('jobTitleHeading').textContent = 'Pipeline Error';
        updateProgressUI({ ...job, status: 'error' });
        toast(`Render failed: ${job.error}`, 'error');
      },
    });
  } catch (err) {
    genBtn.disabled = false;
    setExecutionMode(state.executionMode);
    $('jobStatusPill').className = 'status-pill is-error';
    $('jobStatusPill').textContent = 'ERROR';
    toast(err.message, 'error');
  }
}

async function saveQueueBrief() {
  const payload = buildPayload();
  const textCheck = payload.mode === 'raw' ? payload.rawPrompt : payload.script;
  if (!textCheck.trim()) return toast('Enter a prompt or script before saving to queue.', 'error');
  try {
    const res = await api('/api/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await copyText(res.agentCommand);
    toast(`Saved to _queue (${res.slug}) & copied director command!`, 'success');
    await loadHistory();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// Download or Native Mobile Share Sheet for Phone Camera Roll
async function shareOrDownloadVideo(videoPath, title, caption) {
  if (!videoPath) return toast('No MP4 selected.', 'error');
  await copyText(caption || title || '');
  const src = mediaUrl(videoPath);
  const fileName = `${videoPath.split(/[/\\]/).pop() || 'reel.mp4'}`;

  if (navigator.share && navigator.canShare) {
    try {
      toast('Preparing video for Share Sheet…', 'info', 3000);
      const resp = await fetch(src);
      const blob = await resp.blob();
      const file = new File([blob], fileName, { type: 'video/mp4' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: title || 'Reel', text: caption || '' });
        toast('Opened mobile share sheet (caption copied too)!', 'success');
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  const a = document.createElement('a');
  a.href = src;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('Downloading MP4 + copied caption to clipboard!', 'success');
}

// One-Click Publish Handler (Post Insta / Post YT -> Direct API -> Zapier -> Assisted/Share)
async function publishVideo({ platform, videoPath, title, caption, btn }) {
  if (!videoPath) return toast('No MP4 file selected to publish.', 'error');
  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = platform === 'instagram' ? 'Posting IG…' : 'Posting YT…';
  }

  try {
    const res = await api('/api/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform, videoPath, title, caption, privacyStatus: 'private' }),
    });

    if (res.mode === 'api' && res.ok) {
      toast(`Published via ${platform.toUpperCase()} API! ${res.url || res.id || ''}`, 'success', 7000);
      if (res.url) window.open(res.url, '_blank');
    } else if (res.mode === 'zapier' && res.ok) {
      toast(`Sent to Zapier → ${platform.toUpperCase()}! Your laptop served the signed .mp4 cleanly.`, 'success', 7500);
    } else if (res.mode === 'assisted') {
      const copied = await copyText(`${res.copyCaption || caption || title}`);
      window.open(res.openUrl, '_blank');
      const label = platform === 'instagram' ? 'Instagram' : 'YouTube Studio';
      toast(`${label} opened & MP4 highlighted in Explorer.${copied ? ' Caption copied!' : ''}`, 'success', 7000);
    } else if (res.mode === 'phone_assisted') {
      await shareOrDownloadVideo(videoPath, title, caption);
    }
  } catch (err) {
    toast(`Publish error: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

// Queue Rendering
function renderQueue() {
  const list = $('queueList');
  $('queueCountHint').textContent = `${state.queue.length} saved`;
  if (!state.queue.length) {
    list.innerHTML = '<div class="empty-note">No saved agent briefs yet.</div>';
    return;
  }
  list.innerHTML = '';
  for (const q of state.queue) {
    const el = document.createElement('div');
    el.className = 'queue-item';
    el.innerHTML = `
      <div>
        <div class="queue-item-title">${esc(q.title || q.slug)}</div>
        <div class="queue-item-meta">${esc(q.styleSlug || 'auto')} · ${esc(formatDate(q.createdAt))}</div>
      </div>
      <button class="btn btn-ghost btn-xs" type="button">Copy Cmd</button>
    `;
    el.querySelector('button').addEventListener('click', async () => {
      await copyText(`Execute the reel brief in "${q.briefPath}" using reel-director.`);
      toast('Copied director command for Antigravity agent.', 'success');
    });
    list.appendChild(el);
  }
}

// Vault / History Rendering
function getFilteredHistory() {
  const q = ($('vaultSearchInput')?.value || '').trim().toLowerCase();
  if (!q) return state.history;
  return state.history.filter(h =>
    h.slug.toLowerCase().includes(q) ||
    (h.style || '').toLowerCase().includes(q) ||
    (h.socialCopy?.title || '').toLowerCase().includes(q)
  );
}

function renderVaultList() {
  const container = $('vaultVideoList');
  const items = getFilteredHistory();
  $('vaultCountBadge').textContent = String(state.history.length);

  if (!items.length) {
    container.innerHTML = '<div class="empty-note">No rendered MP4 reels found matching filter.</div>';
    return;
  }

  container.innerHTML = '';
  for (const item of items) {
    const primaryObj = item.videos.find(v => v.path === item.primaryMp4) || item.videos[0];
    const pr = primaryObj?.probe;
    const isSel = state.selectedVaultSlug === item.slug;

    const specs = [
      pr?.video ? `${pr.video.width}x${pr.video.height}` : null,
      pr?.duration ? `${pr.duration}s` : null,
      pr?.video?.isIgBt709 ? 'Rec.709 IG' : 'MP4',
      pr?.size ? formatBytes(pr.size) : null,
    ].filter(Boolean).join(' · ');

    const card = document.createElement('article');
    card.className = `vault-card${isSel ? ' is-selected' : ''}`;
    card.innerHTML = `
      <div class="vault-thumb">
        ${item.poster
          ? `<img src="${mediaUrl(item.poster)}" alt="${esc(item.slug)} poster" loading="lazy" />`
          : '<span class="vault-thumb-fallback">9:16</span>'}
      </div>
      <div class="vault-card-body">
        <div class="vault-card-title">${esc(item.slug)}</div>
        <div class="vault-card-meta">${esc(item.style)} · ${esc(specs)}</div>
        <div class="vault-card-actions">
          <button class="btn btn-insta btn-xs act-insta" type="button">Post Insta</button>
          <button class="btn btn-yt btn-xs act-yt" type="button">Post YT</button>
          <button class="btn btn-ghost btn-xs act-share" type="button">Save/Share</button>
        </div>
      </div>
    `;

    card.addEventListener('click', () => selectVaultItem(item.slug));

    card.querySelector('.act-insta').addEventListener('click', (e) => {
      e.stopPropagation();
      selectVaultItem(item.slug);
      publishVideo({
        platform: 'instagram',
        videoPath: item.primaryMp4,
        title: item.socialCopy?.title || item.slug,
        caption: item.socialCopy?.caption || item.slug,
        btn: e.currentTarget,
      });
    });

    card.querySelector('.act-yt').addEventListener('click', (e) => {
      e.stopPropagation();
      selectVaultItem(item.slug);
      publishVideo({
        platform: 'youtube',
        videoPath: item.primaryMp4,
        title: item.socialCopy?.title || item.slug,
        caption: item.socialCopy?.caption || item.slug,
        btn: e.currentTarget,
      });
    });

    card.querySelector('.act-share').addEventListener('click', (e) => {
      e.stopPropagation();
      shareOrDownloadVideo(item.primaryMp4, item.socialCopy?.title || item.slug, item.socialCopy?.caption || '');
    });

    container.appendChild(card);
  }
}

function getSelectedVaultItem() {
  return state.history.find(h => h.slug === state.selectedVaultSlug) || null;
}

function renderInspectorDoc() {
  const item = getSelectedVaultItem();
  if (!item) return;
  const tab = state.activeInfoTab;
  let text = '';
  if (tab === 'treatment') text = item.treatment || 'No TREATMENT.md found for this project.';
  else if (tab === 'srt') text = item.srt?.content || 'No .srt subtitle file found for this project.';
  else if (tab === 'credits') text = item.credits || 'No CREDITS file found for this project.';
  else if (tab === 'brief') text = item.brief ? JSON.stringify(item.brief, null, 2) : 'No brief.json saved (created outside Atelier composer).';
  $('inspDocContent').textContent = text;
}

function renderTelemetry(probe) {
  const grid = $('inspTelemetryGrid');
  if (!probe) {
    grid.innerHTML = '<div class="tele-cell"><span class="tele-key">Status</span><span class="tele-val">No ffprobe data</span></div>';
    return;
  }
  const cells = [
    ['Resolution', probe.video ? `${probe.video.width}x${probe.video.height} @ ${probe.video.fps || '?'}fps` : '—'],
    ['Duration', `${probe.duration}s`],
    ['File Size', `${formatBytes(probe.size)} (${probe.bitrateMbps || '?'} Mbps)`],
    ['Video Codec', probe.video ? `${probe.video.codec} (${probe.video.profile || ''})` : '—'],
    ['Color Space', probe.video ? `${probe.video.colorSpace || '?'} / ${probe.video.colorRange || '?'}` : '—'],
    ['Audio', probe.audio ? `${probe.audio.codec} ${Math.round((probe.audio.sampleRate || 48000) / 1000)}kHz` : '—'],
  ];
  grid.innerHTML = cells.map(([k, v]) =>
    `<div class="tele-cell"><span class="tele-key">${esc(k)}</span><span class="tele-val">${esc(v)}</span></div>`
  ).join('');
}

function selectVaultItem(slug) {
  state.selectedVaultSlug = slug;
  renderVaultList();
  const item = getSelectedVaultItem();
  if (!item) {
    $('inspectorEmpty').hidden = false;
    $('inspectorContent').hidden = true;
    return;
  }

  $('inspectorEmpty').hidden = true;
  $('inspectorContent').hidden = false;
  $('inspStyleTag').textContent = (item.style || 'CUSTOM REEL').toUpperCase();
  $('inspTitle').textContent = item.slug;

  const varSel = $('inspVariantSelect');
  varSel.innerHTML = '';
  for (const v of item.videos) {
    const o = document.createElement('option');
    o.value = v.path;
    o.textContent = `${v.name} (${formatBytes(v.probe?.size)})`;
    varSel.appendChild(o);
  }
  varSel.value = item.primaryMp4;

  const activeVid = item.videos.find(v => v.path === varSel.value) || item.videos[0];
  $('inspectorVideoPlayer').src = mediaUrl(activeVid.path);
  renderTelemetry(activeVid.probe);

  $('inspSocialTitle').value = item.socialCopy?.title || item.slug;
  $('inspSocialCaption').value = item.socialCopy?.caption || '';
  $('inspRemasterBtn').disabled = !item.canRemasterIg;

  renderInspectorDoc();
}

async function remasterSelectedItem() {
  const item = getSelectedVaultItem();
  if (!item) return;
  const btn = $('inspRemasterBtn');
  btn.disabled = true;
  btn.textContent = 'Remastering…';
  try {
    const { jobId } = await api('/api/remaster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: item.dir }),
    });
    await pollJob(jobId, {
      onDone: async () => {
        await loadHistory(item.slug);
        toast(`Re-mastered ${item.slug}_ig.mp4 (Rec.709 IG Ready)!`, 'success');
      },
      onError: (job) => toast(`Remaster failed: ${job.error}`, 'error'),
    });
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Remaster IG';
  }
}

// Initial Data Loaders
async function loadHealth() {
  try {
    const h = await api('/api/health');
    const pill = $('engineStatusPill');
    const ready = h.hasVulkanVoiceBin && h.hasGgufWeights;
    pill.classList.toggle('is-ready', ready);
    const modeTag = h.tunnelUrl ? 'Tunnel Live' : 'Vulkan Ready';
    $('engineStatusText').textContent = ready ? `${h.isLocalDirect ? 'Laptop' : 'Phone → Laptop'} · ${modeTag}` : 'TTS Bin Missing';
  } catch {
    $('engineStatusText').textContent = 'Laptop Offline';
  }
}

async function loadStyles() {
  const res = await api('/api/styles');
  state.styleCategories = res.categories || [];
  populateStyles(state.styleCategories);
}

async function loadVoices() {
  const res = await api('/api/voices');
  state.voices = res.voices || [];
  if (!state.selectedVoice && state.voices.length) {
    state.selectedVoice = state.voices.find(v => v.name === 'v1_eld.wav') || state.voices[0];
  }
  renderVoiceBank();
}

async function loadHistory(preferSlug = null) {
  const res = await api('/api/history');
  state.history = res.items || [];
  state.queue = res.queue || [];
  if (preferSlug && state.history.some(h => h.slug === preferSlug)) {
    state.selectedVaultSlug = preferSlug;
  } else if (!state.selectedVaultSlug && state.history.length) {
    state.selectedVaultSlug = state.history[0].slug;
  }
  renderQueue();
  renderVaultList();
  selectVaultItem(state.selectedVaultSlug);
}

async function loadPublishStatus() {
  const st = await api('/api/publish/status');
  state.publishStatus = st;
  $('ytClientIdInput').value = st.ytClientId || '';
  $('igUserIdInput').value = st.igUserId || '';
  $('zapSharedInput').value = st.zapierWebhookShared || '';
  $('zapInstaInput').value = st.zapierWebhookInsta || '';
  $('zapYtInput').value = st.zapierWebhookYt || '';
  $('modalTunnelUrlInput').value = st.tunnelUrl || 'Local only (launch Remote .bat for phone URL)';
  if (st.studioPin) $('studioPinSettingInput').value = st.studioPin;

  const tBadge = $('tunnelStatusBadge');
  tBadge.textContent = st.tunnelUrl ? 'HTTPS Live' : 'Local Only';
  tBadge.classList.toggle('is-connected', Boolean(st.tunnelUrl));

  const zActive = st.zapierInstaConfigured || st.zapierYtConfigured;
  const zBadge = $('zapierCredBadge');
  zBadge.textContent = zActive ? 'Zapier Connected' : 'Not Set';
  zBadge.classList.toggle('is-connected', zActive);

  const ytBadge = $('ytCredBadge');
  ytBadge.textContent = st.youtubeConfigured ? 'OAuth Connected' : (st.zapierYtConfigured ? 'Using Zapier' : 'Fallback');
  ytBadge.classList.toggle('is-connected', st.youtubeConfigured || st.zapierYtConfigured);

  const igBadge = $('igCredBadge');
  igBadge.textContent = st.instagramConfigured ? 'Graph Connected' : (st.zapierInstaConfigured ? 'Using Zapier' : 'Fallback');
  igBadge.classList.toggle('is-connected', st.instagramConfigured || st.zapierInstaConfigured);

  $('socialStatusDot').classList.toggle('is-ready', st.youtubeConfigured || st.instagramConfigured || zActive);
}

async function bootstrapAppData() {
  await Promise.allSettled([loadHealth(), loadStyles(), loadVoices(), loadHistory(), loadPublishStatus()]);
  await restoreActiveJob();
}

function bindEvents() {
  $('navStudioBtn').addEventListener('click', () => switchView('studio'));
  $('navVaultBtn').addEventListener('click', () => switchView('vault'));

  $('modeRawBtn').addEventListener('click', () => setPromptMode('raw'));
  $('modeGuidedBtn').addEventListener('click', () => setPromptMode('guided'));
  $('execAutoBtn').addEventListener('click', () => setExecutionMode('auto'));
  $('execQueueBtn').addEventListener('click', () => setExecutionMode('queue_antigravity'));

  $('loadSamplePromptBtn').addEventListener('click', () => {
    $('rawPromptInput').value = SAMPLE_PAPA_PROMPT;
    if (!$('reelTitleInput').value.trim()) $('reelTitleInput').value = 'Papa Call';
    toast('Loaded sample 6-part prompt.', 'info');
  });
  $('parsePromptBtn').addEventListener('click', () => parseRawPromptIntoFields($('rawPromptInput').value));

  document.querySelectorAll('#emotionChips .cue-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const ta = $('scriptInput');
      const pos = ta.selectionStart ?? ta.value.length;
      const cue = btn.dataset.cue;
      ta.value = ta.value.slice(0, pos) + cue + ta.value.slice(pos);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = pos + cue.length;
    });
  });

  $('vModePreloadedBtn').addEventListener('click', () => setVoiceMode('preloaded'));
  $('vModeAutoBtn').addEventListener('click', () => setVoiceMode('auto'));
  $('vModeDesignBtn').addEventListener('click', () => setVoiceMode('design'));

  $('voiceUploadInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const transcript = window.prompt('Optional transcript spoken in this voice clip (improves Hindi cloning quality):', '') || '';
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api('/api/voices/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, base64: reader.result, transcript }),
        });
        state.voices = res.voices || [];
        const uploaded = state.voices.find(v => v.path === res.path);
        if (uploaded) state.selectedVoice = uploaded;
        setVoiceMode('preloaded');
        renderVoiceBank();
        toast(`Saved custom voice "${file.name}" to E:\\VoiceStudio\\voices\\custom`, 'success');
      } catch (err) {
        toast(`Upload failed: ${err.message}`, 'error');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  $('styleFilterInput').addEventListener('input', (e) => populateStyles(state.styleCategories, e.target.value));
  $('auditionVoiceBtn').addEventListener('click', auditionVoice);
  $('generateReelBtn').addEventListener('click', generateReel);
  $('saveQueueBriefBtn').addEventListener('click', saveQueueBrief);

  // Instant result publish buttons
  $('genPostInstaBtn').addEventListener('click', (e) => publishVideo({
    platform: 'instagram',
    videoPath: state.lastGeneratedOutPath,
    title: state.lastGeneratedSlug,
    caption: state.lastGeneratedSlug,
    btn: e.currentTarget,
  }));
  $('genPostYtBtn').addEventListener('click', (e) => publishVideo({
    platform: 'youtube',
    videoPath: state.lastGeneratedOutPath,
    title: state.lastGeneratedSlug,
    caption: state.lastGeneratedSlug,
    btn: e.currentTarget,
  }));
  $('genSharePhoneBtn').addEventListener('click', () => shareOrDownloadVideo(state.lastGeneratedOutPath, state.lastGeneratedSlug, state.lastGeneratedSlug));
  $('genOpenFolderBtn').addEventListener('click', () => api('/api/open-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: state.lastGeneratedOutPath }),
  }));

  // Vault controls
  $('vaultSearchInput').addEventListener('input', renderVaultList);
  $('refreshVaultBtn').addEventListener('click', () => loadHistory(state.selectedVaultSlug));

  $('inspVariantSelect').addEventListener('change', (e) => {
    const item = getSelectedVaultItem();
    if (!item) return;
    const vidObj = item.videos.find(v => v.path === e.target.value);
    if (!vidObj) return;
    $('inspectorVideoPlayer').src = mediaUrl(vidObj.path);
    renderTelemetry(vidObj.probe);
  });

  document.querySelectorAll('[data-infotab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeInfoTab = btn.dataset.infotab;
      document.querySelectorAll('[data-infotab]').forEach(b => b.classList.toggle('is-active', b === btn));
      renderInspectorDoc();
    });
  });

  $('inspPostInstaBtn').addEventListener('click', (e) => publishVideo({
    platform: 'instagram',
    videoPath: $('inspVariantSelect').value,
    title: $('inspSocialTitle').value,
    caption: $('inspSocialCaption').value,
    btn: e.currentTarget,
  }));
  $('inspPostYtBtn').addEventListener('click', (e) => publishVideo({
    platform: 'youtube',
    videoPath: $('inspVariantSelect').value,
    title: $('inspSocialTitle').value,
    caption: $('inspSocialCaption').value,
    btn: e.currentTarget,
  }));
  $('inspSharePhoneBtn').addEventListener('click', () => shareOrDownloadVideo(
    $('inspVariantSelect').value,
    $('inspSocialTitle').value,
    $('inspSocialCaption').value
  ));
  $('inspRemasterBtn').addEventListener('click', remasterSelectedItem);
  $('inspOpenFolderBtn').addEventListener('click', () => api('/api/open-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: $('inspVariantSelect').value }),
  }));
  $('inspCopyCaptionBtn').addEventListener('click', async () => {
    await copyText($('inspSocialCaption').value);
    toast('Copied Reel/Shorts caption to clipboard.', 'success');
  });

  $('inspLoadStudioBtn').addEventListener('click', () => {
    const item = getSelectedVaultItem();
    if (!item) return;
    $('reelTitleInput').value = `${item.slug} remix`;
    if (item.brief) {
      if (item.brief.script) $('scriptInput').value = item.brief.script;
      if (item.brief.rawPrompt) $('rawPromptInput').value = item.brief.rawPrompt;
      if (item.brief.endingCta) $('endingCtaInput').value = item.brief.endingCta;
      if (item.brief.musicVibe) $('musicVibeInput').value = item.brief.musicVibe;
      if (item.brief.paletteMood) $('paletteMoodInput').value = item.brief.paletteMood;
      setPromptMode(item.brief.mode === 'raw' ? 'raw' : 'guided');
    } else if (item.treatment) {
      $('rawPromptInput').value = item.treatment;
      setPromptMode('raw');
    }
    switchView('studio');
    toast(`Loaded "${item.slug}" into Studio Composer.`, 'info');
  });

  // Social / Zapier / PIN Modal
  const toggleModal = (open) => { $('socialModal').hidden = !open; };
  $('openSocialModalBtn').addEventListener('click', () => toggleModal(true));
  $('closeSocialModalBtn').addEventListener('click', () => toggleModal(false));
  $('cancelSocialModalBtn').addEventListener('click', () => toggleModal(false));

  $('saveSocialCredsBtn').addEventListener('click', async () => {
    try {
      await api('/api/publish/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ytClientId: $('ytClientIdInput').value,
          ytClientSecret: $('ytClientSecretInput').value,
          ytRefreshToken: $('ytRefreshTokenInput').value,
          igUserId: $('igUserIdInput').value,
          igAccessToken: $('igAccessTokenInput').value,
          zapierWebhookShared: $('zapSharedInput').value,
          zapierWebhookInsta: $('zapInstaInput').value,
          zapierWebhookYt: $('zapYtInput').value,
          studioPin: $('studioPinSettingInput').value,
        }),
      });
      await loadPublishStatus();
      toggleModal(false);
      toast('Saved Zapier, Social API & PIN settings.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('connectYoutubeOAuthBtn').addEventListener('click', async () => {
    try {
      if ($('ytClientIdInput').value.trim() && $('ytClientSecretInput').value.trim()) {
        await api('/api/publish/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ytClientId: $('ytClientIdInput').value,
            ytClientSecret: $('ytClientSecretInput').value,
          }),
        });
      }
      const { url } = await api('/auth/youtube/start');
      window.open(url, '_blank');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Phone Remote Unlock Button
  $('connectPinBtn').addEventListener('click', async () => {
    const base = $('remoteBackendInput').value.trim().replace(/\/+$/, '');
    const pin = $('remotePinInput').value.trim();
    if (!base) {
      $('pinErrorNote').hidden = false;
      $('pinErrorNote').textContent = 'Enter the active laptop tunnel URL (or launch Remote.bat on laptop).';
      return;
    }
    state.apiBase = base;
    state.pin = pin;
    localStorage.setItem('reelStudioApiBase', base);
    localStorage.setItem('reelStudioPin', pin);
    try {
      const p = await fetch(`${base}/api/ping?pin=${encodeURIComponent(pin)}`).then(r => r.json());
      if (!p.authorized) {
        $('pinErrorNote').hidden = false;
        $('pinErrorNote').textContent = 'Wrong Studio PIN. Check PIN on laptop screen.';
        return;
      }
      $('pinModal').hidden = true;
      await bootstrapAppData();
      toast('Connected to home laptop studio!', 'success');
    } catch (err) {
      $('pinErrorNote').hidden = false;
      $('pinErrorNote').textContent = 'Cannot reach laptop right now — make sure laptop is awake and Remote Studio is running.';
    }
  });
}

(async function init() {
  bindEvents();
  await resolveRemoteBackendConfig();

  if (!isLocalHost && !state.apiBase) {
    showPinModal('Enter your laptop tunnel URL (or wait for GitHub Pages backend.json sync).');
    $('engineStatusText').textContent = 'Needs Laptop Link';
    return;
  }

  try {
    const ping = await fetch(apiUrl(`/api/ping?pin=${encodeURIComponent(state.pin || '')}`)).then(r => r.json());
    if (ping.requiresPin && !ping.authorized) {
      showPinModal();
      $('engineStatusText').textContent = 'Locked (Enter PIN)';
      return;
    }
  } catch {
    if (!isLocalHost) {
      showPinModal('Laptop tunnel offline. Start Launch Reel Studio (Remote + Phone).bat on laptop.');
      $('engineStatusText').textContent = 'Laptop Offline';
      return;
    }
  }

  await bootstrapAppData();
})();
