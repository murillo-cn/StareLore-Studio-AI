export const isVideoUrl = (url: string) => /\.(mp4|mov|webm)(?:$|[?#])/i.test(url);
const known = new Map<string, number>();
/** Duração em segundos. Sem resposta, `undefined`: formato que o navegador não abre ou arquivo fora do ar. */
function videoLength(url: string) {
  const saved = known.get(url);
  if (saved) return Promise.resolve<number | undefined>(saved);
  return new Promise<number | undefined>(resolve => {
    const video = document.createElement('video'), timer = setTimeout(() => finish(), 15000);
    const finish = (seconds?: number) => { clearTimeout(timer); video.removeAttribute('src'); if (seconds) known.set(url, seconds); resolve(seconds); };
    video.preload = 'metadata'; video.muted = true;
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined);
    video.onerror = () => finish(); video.src = url;
  });
}
export const videoLengths = (urls: string[]) => Promise.all(urls.map(videoLength));
/** Parte do pedido de geração. A soma vai junto porque alguns provedores cobram pela duração da referência. */
export async function videoInput(urls: string[]) {
  if (!urls.length) return {};
  const lengths = await videoLengths(urls), total = lengths.reduce<number>((sum, seconds) => sum + (seconds ?? 0), 0);
  return { videos: urls, ...(total && !lengths.includes(undefined) ? { videoSeconds: total } : {}) };
}
