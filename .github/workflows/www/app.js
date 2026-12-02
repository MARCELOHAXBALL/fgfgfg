const DEFAULT_API_KEY = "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";

const urlField = document.getElementById('urlField');
const keyField = document.getElementById('keyField');
const threadsField = document.getElementById('threadsField');
const onlyEnField = document.getElementById('onlyEnField');
const startBtn = document.getElementById('startBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const stepLabel = document.getElementById('stepLabel');
const speedBadge = document.getElementById('speedBadge');
const pctLabel = document.getElementById('pctLabel');
const progressBar = document.getElementById('progressBar');
const subDetail = document.getElementById('subDetail');
const emptyIllustration = document.getElementById('emptyIllustration');
const videoStage = document.getElementById('videoStage');
const videoPlayer = document.getElementById('videoPlayer');
const draggableSubtitleBox = document.getElementById('draggableSubtitleBox');
const subtitleTextContent = document.getElementById('subtitleTextContent');
const back10Btn = document.getElementById('back10Btn');
const forward10Btn = document.getElementById('forward10Btn');
const centerSubBtn = document.getElementById('centerSubBtn');
const subSizeSelect = document.getElementById('subSizeSelect');
const downloadSrtBtn = document.getElementById('downloadSrtBtn');
const downloadVideoBtn = document.getElementById('downloadVideoBtn');
const cueList = document.getElementById('cueList');
const cueCount = document.getElementById('cueCount');

let resolvedWhisperModel = 'whisper-large-v3-turbo';
let resolvedChatModel = null;
let generatedCues = [];
let videoBlobUrl = null;
let currentVideoBlob = null;
let currentFileId = 'video_drive';

// --- 1. SUBTÍTULOS ARRASTRABLES CON EL DEDO (TOUCH) Y MOUSE ---
let isDragging = false;
let dragOffsetX = 0;
let dragOffsetY = 0;

try {
  const savedSize = localStorage.getItem('subFontSize');
  if (savedSize) {
    subSizeSelect.value = savedSize;
    draggableSubtitleBox.style.fontSize = `${savedSize}px`;
  }
  const savedPos = JSON.parse(localStorage.getItem('subPos') || 'null');
  if (savedPos && typeof savedPos.leftPct === 'number') {
    draggableSubtitleBox.style.left = `${savedPos.leftPct}%`;
    draggableSubtitleBox.style.top = `${savedPos.topPct}%`;
    draggableSubtitleBox.style.bottom = 'auto';
    draggableSubtitleBox.style.transform = 'translate(-50%, -50%)';
  }
} catch (e) {}

function startDrag(clientX, clientY) {
  isDragging = true;
  const boxRect = draggableSubtitleBox.getBoundingClientRect();
  const boxCenterX = boxRect.left + boxRect.width / 2;
  const boxCenterY = boxRect.top + boxRect.height / 2;
  dragOffsetX = clientX - boxCenterX;
  dragOffsetY = clientY - boxCenterY;
}

function moveDrag(clientX, clientY) {
  if (!isDragging) return;
  const stageRect = videoStage.getBoundingClientRect();
  let centerX = clientX - dragOffsetX - stageRect.left;
  let centerY = clientY - dragOffsetY - stageRect.top;

  centerX = Math.max(36, Math.min(stageRect.width - 36, centerX));
  centerY = Math.max(24, Math.min(stageRect.height - 24, centerY));

  const leftPct = (centerX / stageRect.width) * 100;
  const topPct = (centerY / stageRect.height) * 100;

  draggableSubtitleBox.style.left = `${leftPct}%`;
  draggableSubtitleBox.style.top = `${topPct}%`;
  draggableSubtitleBox.style.bottom = 'auto';
  draggableSubtitleBox.style.transform = 'translate(-50%, -50%)';

  localStorage.setItem('subPos', JSON.stringify({ leftPct, topPct }));
}

// Eventos Mouse
draggableSubtitleBox.addEventListener('mousedown', (e) => {
  startDrag(e.clientX, e.clientY);
  e.preventDefault();
});
window.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
window.addEventListener('mouseup', () => { isDragging = false; });

// Eventos Táctiles Android (Touch)
draggableSubtitleBox.addEventListener('touchstart', (e) => {
  if (e.touches.length > 0) {
    startDrag(e.touches[0].clientX, e.touches[0].clientY);
  }
  e.preventDefault();
}, { passive: false });

window.addEventListener('touchmove', (e) => {
  if (!isDragging || e.touches.length === 0) return;
  moveDrag(e.touches[0].clientX, e.touches[0].clientY);
  e.preventDefault();
}, { passive: false });

window.addEventListener('touchend', () => { isDragging = false; });

centerSubBtn.addEventListener('click', () => {
  draggableSubtitleBox.style.left = '50%';
  draggableSubtitleBox.style.top = 'auto';
  draggableSubtitleBox.style.bottom = '54px';
  draggableSubtitleBox.style.transform = 'translateX(-50%)';
  localStorage.removeItem('subPos');
});

subSizeSelect.addEventListener('change', () => {
  const sz = subSizeSelect.value;
  draggableSubtitleBox.style.fontSize = `${sz}px`;
  localStorage.setItem('subFontSize', sz);
});

// --- 2. PANTALLA COMPLETA Y SALTO ±10 SEGUNDOS ---
fullscreenBtn.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await videoStage.requestFullscreen();
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else {
      await document.exitFullscreen();
    }
  } catch (e) {
    if (videoPlayer.webkitEnterFullscreen) videoPlayer.webkitEnterFullscreen();
  }
});

function skipSeconds(delta) {
  if (!videoPlayer.src) return;
  videoPlayer.currentTime = Math.max(0, Math.min(videoPlayer.duration || Infinity, videoPlayer.currentTime + delta));
}

back10Btn.addEventListener('click', () => skipSeconds(-10));
forward10Btn.addEventListener('click', () => skipSeconds(10));

// Cargar ajustes guardados
const savedKey = localStorage.getItem('groqApiKey');
if (savedKey) keyField.value = savedKey;
const savedUrl = localStorage.getItem('lastDriveUrl');
if (savedUrl) urlField.value = savedUrl;

startBtn.addEventListener('click', () => runFullStudioPipeline());

function setProgress(pct, title, detail, speedText) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  progressBar.style.width = `${clamped}%`;
  pctLabel.textContent = `${clamped}%`;
  if (title) stepLabel.textContent = title;
  if (detail) subDetail.textContent = detail;
  if (speedText) speedBadge.textContent = speedText;
}

function extractDriveFileId(url) {
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m && m[1]) return m[1];
  }
  return null;
}

async function detectActiveGroqModels(apiKey) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { 'Authorization': `Bearer ${apiKey}` }
    });
    if (!res.ok) return;
    const json = await res.json();
    const ids = (json.data || []).map(m => m.id);

    const whisperCandidates = ['whisper-large-v3-turbo', 'whisper-large-v3', 'distil-whisper-large-v3-en'];
    for (const w of whisperCandidates) {
      if (ids.includes(w)) {
        resolvedWhisperModel = w;
        break;
      }
    }

    const chatCandidates = [
      'llama-3.1-8b-instant',
      'openai/gpt-oss-20b',
      'gemma2-9b-it',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'qwen/qwen3-32b',
      'openai/gpt-oss-120b'
    ];
    for (const c of chatCandidates) {
      if (ids.includes(c)) {
        resolvedChatModel = c;
        break;
      }
    }
    if (!resolvedChatModel) {
      resolvedChatModel = ids.find(id =>
        !id.includes('whisper') && !id.includes('guard') && !id.includes('tts')
      ) || 'openai/gpt-oss-20b';
    }
  } catch (e) {
    resolvedChatModel = 'openai/gpt-oss-20b';
  }
}

async function resolveDirectDownloadUrl(fileId) {
  const primaryUrl = `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
  const probe = await fetch(primaryUrl, {
    method: 'GET',
    headers: { 'Range': 'bytes=0-1023' }
  });

  const ctype = probe.headers.get('content-type') || '';
  if (ctype.includes('text/html')) {
    const fullHtmlRes = await fetch(primaryUrl);
    const htmlText = await fullHtmlRes.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');
    const form = doc.querySelector('form#download-form');
    if (form) {
      const action = form.getAttribute('action') || 'https://drive.usercontent.google.com/download';
      const urlObj = new URL(action, 'https://drive.usercontent.google.com');
      form.querySelectorAll('input[type="hidden"]').forEach(inp => {
        if (inp.name) urlObj.searchParams.set(inp.name, inp.value);
      });
      return urlObj.toString();
    }
    throw new Error('Archivo privado. Ponlo en Drive como "Cualquier persona con el enlace".');
  }

  return probe.url || primaryUrl;
}

async function downloadDriveMultiThreaded(fileId, numThreads) {
  const directUrl = await resolveDirectDownloadUrl(fileId);

  const rangeProbe = await fetch(directUrl, {
    headers: { 'Range': 'bytes=0-0' }
  });

  const contentRange = rangeProbe.headers.get('content-range') || '';
  const totalMatch = contentRange.match(/\/(\d+)$/);
  const totalBytes = totalMatch ? parseInt(totalMatch[1], 10) : 0;
  const startTime = performance.now();

  if (rangeProbe.status === 206 && totalBytes > 1024 * 1024 && numThreads > 1) {
    const partSize = Math.ceil(totalBytes / numThreads);
    const partBuffers = new Array(numThreads);
    let totalDownloaded = 0;

    const workers = Array.from({ length: numThreads }, async (_, idx) => {
      const start = idx * partSize;
      const end = Math.min(totalBytes - 1, start + partSize - 1);
      if (start > end) {
        partBuffers[idx] = new Uint8Array(0);
        return;
      }

      const res = await fetch(directUrl, {
        headers: { 'Range': `bytes=${start}-${end}` }
      });
      if (!res.ok) throw new Error(`Fallo en hilo ${idx + 1} (HTTP ${res.status})`);

      const reader = res.body.getReader();
      const chunks = [];
      let partReceived = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        partReceived += value.length;
        totalDownloaded += value.length;

        const elapsedSec = Math.max(0.1, (performance.now() - startTime) / 1000);
        const mbps = ((totalDownloaded / (1024 * 1024)) / elapsedSec).toFixed(1);
        const dlPct = (totalDownloaded / totalBytes) * 35;
        const mbDone = (totalDownloaded / (1024 * 1024)).toFixed(1);
        const mbTotal = (totalBytes / (1024 * 1024)).toFixed(1);

        setProgress(
          dlPct,
          `1/3 Descargando (${numThreads} hilos)...`,
          `${mbDone} MB / ${mbTotal} MB`,
          `⚡ ${mbps} MB/s`
        );
      }

      const mergedPart = new Uint8Array(partReceived);
      let offset = 0;
      for (const c of chunks) {
        mergedPart.set(c, offset);
        offset += c.length;
      }
      partBuffers[idx] = mergedPart;
    });

    await Promise.all(workers);

    const finalBuffer = new Uint8Array(totalBytes);
    let writePos = 0;
    for (const pb of partBuffers) {
      finalBuffer.set(pb, writePos);
      writePos += pb.length;
    }
    return finalBuffer.buffer;
  }

  const res = await fetch(directUrl);
  if (!res.ok) throw new Error(`Error al descargar (HTTP ${res.status})`);
  const ab = await res.arrayBuffer();
  setProgress(35, '1/3 Video descargado', `${(ab.byteLength / (1024 * 1024)).toFixed(1)} MB`, '⚡ Listo');
  return ab;
}

function audioBufferToWav16k(audioBuffer, startSec, endSec) {
  const targetRate = 16000;
  const srcRate = audioBuffer.sampleRate;
  const startSample = Math.max(0, Math.floor(startSec * srcRate));
  const endSample = Math.min(audioBuffer.length, Math.floor(endSec * srcRate));
  const srcLength = endSample - startSample;
  if (srcLength <= 0) return null;

  const ratio = srcRate / targetRate;
  const outLength = Math.floor(srcLength / ratio);
  const numChannels = audioBuffer.numberOfChannels;

  const buffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(buffer);

  function writeStr(off, s) {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + outLength * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, outLength * 2, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : null;

  let offset = 44;
  for (let i = 0; i < outLength; i++, offset += 2) {
    const idx = startSample + Math.floor(i * ratio);
    const sample = ch1 ? ((ch0[idx] + ch1[idx]) * 0.5) : (ch0[idx] || 0);
    const s = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function translateChunkSegments(segments, timeOffsetSec, apiKey, onlyEnglish) {
  const validSegs = (segments || [])
    .map((s, idx) => ({
      id: idx,
      start: Number((timeOffsetSec + s.start).toFixed(2)),
      end: Number((timeOffsetSec + s.end).toFixed(2)),
      text: (s.text || '').trim()
    }))
    .filter(s => s.text.length > 1);

  if (validSegs.length === 0) return [];

  const numberedInput = validSegs.map(s => `[${s.id}] ${s.text}`).join('\n');
  const systemPrompt = onlyEnglish
    ? "Eres un traductor profesional de subtítulos. Recibirás líneas numeradas [id]. Traduce cada línea del INGLÉS al ESPAÑOL neutro, natural y completo sin omitir palabras. Si una línea NO está en inglés (ej. japonés o ruido), responde exactamente: NONE. Mantén el formato [id] traducción."
    : "Eres un traductor profesional de subtítulos. Recibirás líneas numeradas [id]. Traduce cada línea al ESPAÑOL neutro, natural y completo sin omitir palabras manteniendo el formato [id] traducción.";

  const chatRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: resolvedChatModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: numberedInput }
      ],
      temperature: 0.15,
      max_tokens: 2048
    })
  });

  if (!chatRes.ok) return [];

  const chatData = await chatRes.json();
  const outputText = chatData.choices?.[0]?.message?.content || '';
  const translatedMap = new Map();

  for (const line of outputText.split('\n')) {
    const match = line.match(/^\[(\d+)\]\s*(.+)$/);
    if (match) {
      const id = parseInt(match[1], 10);
      const val = match[2].trim();
      if (val && val !== 'NONE') {
        translatedMap.set(id, val);
      }
    }
  }

  return validSegs
    .filter(s => translatedMap.has(s.id))
    .map(s => ({
      start: s.start,
      end: s.end,
      text: translatedMap.get(s.id)
    }));
}

function formatTimestampSRT(sec) {
  const hrs = Math.floor(sec / 3600).toString().padStart(2, '0');
  const mins = Math.floor((sec % 3600) / 60).toString().padStart(2, '0');
  const secs = Math.floor(sec % 60).toString().padStart(2, '0');
  const ms = Math.floor((sec % 1) * 1000).toString().padStart(3, '0');
  return `${hrs}:${mins}:${secs},${ms}`;
}

function buildSRT(cues) {
  let srt = '';
  cues.forEach((c, i) => {
    srt += `${i + 1}\n${formatTimestampSRT(c.start)} --> ${formatTimestampSRT(c.end)}\n${c.text}\n\n`;
  });
  return srt;
}

function renderCueList(cues) {
  cueList.innerHTML = '';
  cueCount.textContent = `${cues.length} líneas`;

  cues.forEach((cue, idx) => {
    const div = document.createElement('div');
    div.className = 'cue-item';
    div.dataset.index = idx;

    const mins = Math.floor(cue.start / 60);
    const secs = Math.floor(cue.start % 60).toString().padStart(2, '0');

    div.innerHTML = `<div class="cue-time">⏱ ${mins}:${secs}</div><div>${cue.text}</div>`;
    div.addEventListener('click', () => {
      videoPlayer.currentTime = cue.start;
      videoPlayer.play();
    });
    cueList.appendChild(div);
  });
}

function syncOverlayLoop() {
  const now = videoPlayer.currentTime;
  const activeCue = generatedCues.find(c => now >= (c.start - 0.1) && now <= (c.end + 0.15));

  if (activeCue) {
    if (subtitleTextContent.textContent !== activeCue.text) {
      subtitleTextContent.textContent = activeCue.text;
    }
    draggableSubtitleBox.style.display = 'block';
  } else {
    draggableSubtitleBox.style.display = 'none';
  }
  requestAnimationFrame(syncOverlayLoop);
}
requestAnimationFrame(syncOverlayLoop);

videoPlayer.addEventListener('timeupdate', () => {
  const now = videoPlayer.currentTime;
  const items = cueList.querySelectorAll('.cue-item');
  generatedCues.forEach((cue, idx) => {
    const el = items[idx];
    if (!el) return;
    if (now >= cue.start && now <= cue.end) {
      if (!el.classList.contains('active')) {
        el.classList.add('active');
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    } else {
      el.classList.remove('active');
    }
  });
});

// Guardar archivo en Android (Capacitor Filesystem + Share o descarga WebView)
async function saveFileAndroidOrWeb(blob, filename, mimeType) {
  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) {
    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64Data = reader.result.split(',')[1];
        const saved = await window.Capacitor.Plugins.Filesystem.writeFile({
          path: filename,
          data: base64Data,
          directory: 'DOCUMENTS'
        });
        if (window.Capacitor.Plugins.Share) {
          await window.Capacitor.Plugins.Share.share({
            title: filename,
            url: saved.uri
          });
        } else {
          alert(`Guardado en Documentos: ${filename}`);
        }
      };
      return;
    } catch (e) {
      console.warn('Fallback descarga estándar:', e);
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

downloadSrtBtn.addEventListener('click', () => {
  if (generatedCues.length === 0) return;
  const srtBlob = new Blob([buildSRT(generatedCues)], { type: 'text/plain;charset=utf-8' });
  saveFileAndroidOrWeb(srtBlob, `subtitulos_${currentFileId}_ES.srt`, 'text/plain');
});

downloadVideoBtn.addEventListener('click', () => {
  if (!currentVideoBlob) return;
  saveFileAndroidOrWeb(currentVideoBlob, `video_${currentFileId}.mp4`, 'video/mp4');
});

async function runFullStudioPipeline() {
  const driveUrl = urlField.value.trim();
  const apiKey = keyField.value.trim() || DEFAULT_API_KEY;
  const onlyEnglish = onlyEnField.checked;
  const numThreads = parseInt(threadsField.value, 10) || 8;

  const fileId = extractDriveFileId(driveUrl);
  if (!fileId) {
    setProgress(0, '⚠️ Enlace inválido', 'Pega un enlace válido de Google Drive con /file/d/ID/view', '⚠️ Error');
    return;
  }

  currentFileId = fileId;
  startBtn.disabled = true;
  downloadSrtBtn.disabled = true;
  downloadVideoBtn.disabled = true;
  generatedCues = [];
  cueList.innerHTML = '';

  localStorage.setItem('groqApiKey', apiKey);
  localStorage.setItem('lastDriveUrl', driveUrl);

  try {
    setProgress(4, '1/3 Conectando con Google Drive...', `Iniciando descarga turbo con ${numThreads} hilos...`, '⚡ Conectando...');
    await detectActiveGroqModels(apiKey);

    const arrayBuffer = await downloadDriveMultiThreaded(fileId, numThreads);

    if (videoBlobUrl) URL.revokeObjectURL(videoBlobUrl);
    currentVideoBlob = new Blob([arrayBuffer], { type: 'video/mp4' });
    videoBlobUrl = URL.createObjectURL(currentVideoBlob);
    videoPlayer.src = videoBlobUrl;
    emptyIllustration.style.display = 'none';
    downloadVideoBtn.disabled = false;

    setProgress(40, '2/3 Extrayendo audio...', 'Decodificando pista de sonido completa...', '🎵 Audio listo');
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const decodeCtx = new AudioCtx();
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
    await decodeCtx.close();

    const totalSec = audioBuffer.duration;
    const chunkSec = 45;
    const totalChunks = Math.ceil(totalSec / chunkSec);

    for (let i = 0; i < totalChunks; i++) {
      const startSec = i * chunkSec;
      const endSec = Math.min(totalSec, startSec + chunkSec);
      const pct = 42 + ((i / totalChunks) * 56);

      setProgress(
        pct,
        `3/3 Subtitulando parte ${i + 1} de ${totalChunks}...`,
        `Minuto ${Math.floor(startSec / 60)}:${Math.floor(startSec % 60).toString().padStart(2, '0')} a ${Math.floor(endSec / 60)}:${Math.floor(endSec % 60).toString().padStart(2, '0')}`,
        '🤖 Groq IA Activa'
      );

      const wavBlob = audioBufferToWav16k(audioBuffer, startSec, endSec);
      if (!wavBlob) continue;

      const formData = new FormData();
      formData.append('file', wavBlob, `part_${i}.wav`);
      formData.append('model', resolvedWhisperModel);
      if (onlyEnglish) formData.append('language', 'en');
      formData.append('response_format', 'verbose_json');
      formData.append('temperature', '0');

      const whisperRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}` },
        body: formData
      });

      if (whisperRes.status === 429) {
        await new Promise(r => setTimeout(r, 4000));
        i--;
        continue;
      }

      if (!whisperRes.ok) {
        throw new Error(`Error Groq (HTTP ${whisperRes.status})`);
      }

      const wData = await whisperRes.json();
      const translatedCues = await translateChunkSegments(
        wData.segments || [],
        startSec,
        apiKey,
        onlyEnglish
      );

      generatedCues.push(...translatedCues);
      renderCueList(generatedCues);
    }

    setProgress(
      100,
      '✅ ¡Listo! Video 100% subtitulado',
      `${generatedCues.length} líneas generadas. Desliza el subtítulo con el dedo donde quieras.`,
      '✅ Completado'
    );
    downloadSrtBtn.disabled = generatedCues.length === 0;
  } catch (err) {
    console.error(err);
    setProgress(0, '❌ Error', err.message, '⚠️ Error');
  } finally {
    startBtn.disabled = false;
  }
}
