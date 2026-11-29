const WHISPER_URL = process.env.WHISPER_URL || 'http://whisper:9000';

async function checkWhisperReady() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${WHISPER_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data.ready);
  } catch {
    return false;
  }
}

async function transcribeAudio(buffer, filename = 'audio.webm', mimetype = 'audio/webm') {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimetype });
  form.append('audio', blob, filename);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${WHISPER_URL}/transcribe`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Whisper service error (${res.status})`);
    const data = await res.json();
    return data.text || '';
  } catch {
    clearTimeout(timer);
    throw new Error('Offline speech model unavailable.');
  }
}

module.exports = { checkWhisperReady, transcribeAudio };
