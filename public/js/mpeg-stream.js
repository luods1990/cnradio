// Append live Qingting MP3 as it arrives instead of waiting for the browser's
// native progressive-download buffer. Other formats keep their normal path.
const MIME = 'audio/mpeg';
const QINGTING_MP3 = /^https:\/\/lhttp(?:-hw)?\.(?:qtfm\.cn|qingting\.fm)\/live\/\d+\/\d+k\.mp3(?:\?.*)?$/i;

export function canStreamMpeg(url) {
  return QINGTING_MP3.test(url) && typeof MediaSource !== 'undefined' &&
    MediaSource.isTypeSupported(MIME);
}

function waitFor(target, event, signal) {
  return new Promise((resolve, reject) => {
    const finish = error => {
      target.removeEventListener(event, ready);
      target.removeEventListener('error', failed);
      signal.removeEventListener('abort', canceled);
      if (error) reject(error); else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error('MP3 buffer error'));
    const canceled = () => finish(signal.reason);
    if (signal.aborted) { canceled(); return; }
    target.addEventListener(event, ready, { once: true });
    target.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', canceled, { once: true });
  });
}

export function attachMpegStream(audio, url, onError) {
  const controller = new AbortController();
  const signal = controller.signal;
  const media = new MediaSource();
  const objectUrl = URL.createObjectURL(media);

  const opened = waitFor(media, 'sourceopen', signal);
  audio.src = objectUrl;

  async function feed() {
    await opened;
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok || !response.body) {
      response.body?.cancel().catch(() => {});
      throw Object.assign(new Error('MP3 HTTP ' + response.status), { status: response.status });
    }
    const buffer = media.addSourceBuffer(MIME);
    media.duration = Infinity;
    const reader = response.body.getReader();
    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.length) continue;
        while (buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) - audio.currentTime > 24) {
          await waitFor(audio, 'timeupdate', signal);
        }
        if (buffer.buffered.length && audio.currentTime - buffer.buffered.start(0) > 24) {
          buffer.remove(0, audio.currentTime - 10);
          await waitFor(buffer, 'updateend', signal);
        }
        buffer.appendBuffer(value);
        await waitFor(buffer, 'updateend', signal);
      }
      if (!signal.aborted && media.readyState === 'open') media.endOfStream();
    } finally {
      reader.cancel().catch(() => {});
    }
  }

  feed().catch(error => {
    if (!signal.aborted) onError(error);
  });
  return () => {
    controller.abort();
    URL.revokeObjectURL(objectUrl);
  };
}
