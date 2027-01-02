/** Áudios que servem de referência, no seletor de arquivos e no endereço. */
export const AUDIO_ACCEPT = 'audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/aac,audio/flac,.mp3,.wav,.m4a,.ogg,.aac,.flac';
export const isAudioUrl = (url: string) => /\.(mp3|wav|m4a|ogg|aac|flac)(?:$|[?#])/i.test(url);
export const isVideoUrl = (url: string) => /\.(mp4|mov|webm)(?:$|[?#])/i.test(url);
const known = new Map<string, number>();
/** Duração em segundos. Sem resposta, `undefined`: formato que o navegador não abre ou arquivo fora do ar. */
function mediaLength(url: string) {
  const saved = known.get(url);
  if (saved) return Promise.resolve<number | undefined>(saved);
  return new Promise<number | undefined>(resolve => {
    const video = document.createElement(isAudioUrl(url) ? 'audio' : 'video'), timer = setTimeout(() => finish(), 15000);
    const finish = (seconds?: number) => { clearTimeout(timer); video.removeAttribute('src'); if (seconds) known.set(url, seconds); resolve(seconds); };
    video.preload = 'metadata'; video.muted = true;
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined);
    video.onerror = () => finish(); video.src = url;
  });
}
export const mediaLengths = (urls: string[]) => Promise.all(urls.map(mediaLength));
/** Parte do pedido de geração. A soma vai junto porque alguns provedores cobram pela duração da referência. */
export async function mediaInput(urls: string[], sounds: string[]) {
  const audios = sounds.length ? { audios: sounds } : {};
  if (!urls.length) return audios;
  const lengths = await mediaLengths(urls), total = lengths.reduce<number>((sum, seconds) => sum + (seconds ?? 0), 0);
  return { ...audios, videos: urls, ...(total && !lengths.includes(undefined) ? { videoSeconds: total } : {}) };
}
