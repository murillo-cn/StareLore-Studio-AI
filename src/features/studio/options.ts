import { missingInput, type CatalogModel } from '../../../shared/modelCatalog';
import type { StudioMode } from '../../../shared/studio';
// Direções de cinema adaptadas do OpenStudio (MIT, © 2026 Antonio Erdeljac).
export type Choice = { id: string; name: string; direction: string };
export type ControlId = 'genre' | 'camera' | 'lens' | 'focal' | 'aperture' | 'movement' | 'light';
export const CINEMA: { id: ControlId; label: string; videoOnly?: boolean; choices: Choice[] }[] = [
  { id: 'genre', label: 'Gênero', choices: [
    { id: 'general', name: 'Livre', direction: '' },
    { id: 'action', name: 'Ação', direction: 'Action: kinetic and urgent, with hard momentum and impact.' },
    { id: 'epic', name: 'Épico', direction: 'Epic: vast scale, slow grandeur and awe.' },
    { id: 'drama', name: 'Drama', direction: 'Drama: restrained and intimate, performance first.' },
    { id: 'comedy', name: 'Comédia', direction: 'Comedy: bright, light on its feet, with clean comic timing.' },
    { id: 'horror', name: 'Terror', direction: 'Horror: dread and unease, deep shadow and negative space.' },
    { id: 'noir', name: 'Noir', direction: 'Film noir: hard contrast, pools of light, smoke and moral weight.' },
  ] },
  { id: 'camera', label: 'Câmera', choices: [
    { id: 'digital', name: 'Cinema digital', direction: 'Shot on a modern digital cinema camera: clean, wide dynamic range.' },
    { id: '35mm', name: 'Filme 35mm', direction: 'Shot on 35mm film: fine grain and rich, organic colour.' },
    { id: '16mm', name: 'Filme 16mm', direction: 'Shot on 16mm film: heavy grain, soft edges, raw texture.' },
    { id: '8mm', name: 'Filme 8mm', direction: 'Shot on 8mm film: coarse grain, light leaks, a home-movie feel.' },
    { id: 'dv', name: 'Câmera DV', direction: 'Shot on a DV camcorder: interlaced, blown highlights, a 2000s video look.' },
  ] },
  { id: 'lens', label: 'Lente', choices: [
    { id: 'auto', name: 'Auto', direction: '' },
    { id: 'spherical', name: 'Esférica limpa', direction: 'Clean spherical lens: sharp and neutral, with no distortion.' },
    { id: 'anamorphic', name: 'Anamórfica', direction: 'Anamorphic lens: oval bokeh and horizontal flares.' },
    { id: 'vintage', name: 'Vintage', direction: 'Vintage lens: soft halation, low contrast and gentle haze.' },
    { id: 'macro', name: 'Macro', direction: 'Macro lens: extreme close focus on small detail.' },
  ] },
  { id: 'focal', label: 'Distância focal', choices: [
    { id: 'auto', name: 'Auto', direction: '' },
    { id: '14', name: '14mm', direction: '14mm ultra-wide focal length.' },
    { id: '24', name: '24mm', direction: '24mm wide focal length.' },
    { id: '35', name: '35mm', direction: '35mm focal length.' },
    { id: '50', name: '50mm', direction: '50mm focal length.' },
    { id: '85', name: '85mm', direction: '85mm portrait focal length.' },
  ] },
  { id: 'aperture', label: 'Abertura', choices: [
    { id: 'auto', name: 'Auto', direction: '' },
    { id: 'wide', name: 'f/1.4 bem aberto', direction: 'f/1.4: very shallow depth of field, the background melts away.' },
    { id: 'moderate', name: 'f/4 moderado', direction: 'f/4: moderate depth of field.' },
    { id: 'deep', name: 'f/11 foco profundo', direction: 'f/11: deep focus, sharp from foreground to background.' },
  ] },
  { id: 'movement', label: 'Movimento', videoOnly: true, choices: [
    { id: 'auto', name: 'Auto', direction: '' },
    { id: 'static', name: 'Câmera fixa', direction: 'The camera is locked off on a tripod and does not move.' },
    { id: 'push-in', name: 'Aproximação lenta', direction: 'The camera pushes in slowly and steadily on the subject.' },
    { id: 'steadicam', name: 'Steadicam', direction: 'A smooth Steadicam glide that follows the subject.' },
    { id: 'handheld', name: 'Câmera na mão', direction: 'Handheld documentary camera: natural shake and quick reframes.' },
    { id: 'crane', name: 'Grua subindo', direction: 'A crane shot that rises to reveal the scale of the scene.' },
    { id: 'one-take', name: 'Plano-sequência', direction: 'One continuous take with no cuts, the camera moving through the scene.' },
  ] },
  { id: 'light', label: 'Luz', choices: [
    { id: 'auto', name: 'Auto', direction: '' },
    { id: 'soft', name: 'Luz suave', direction: 'Soft, flattering key light with gentle fill.' },
    { id: 'top', name: 'Luz de cima', direction: 'A hard top light that falls off into darkness.' },
    { id: 'backlit', name: 'Contraluz', direction: 'Strong backlight that rims the subject against the source.' },
    { id: 'window', name: 'Luz de janela', direction: 'Natural light from a window on one side of the frame.' },
    { id: 'practicals', name: 'Luzes de cena', direction: 'Lit only by practical sources in the scene: lamps, screens, neon.' },
    { id: 'silhouette', name: 'Silhueta', direction: 'The subject is a silhouette against a bright background.' },
  ] },
];
export const PRESETS: Choice[] = [
  { id: 'general', name: 'Livre', direction: '' },
  { id: 'dolly-zoom', name: 'Dolly zoom', direction: 'Dolly zoom: the camera pulls back while zooming in, so the subject holds its size and the background stretches away.' },
  { id: 'crash-zoom', name: 'Crash zoom', direction: "Crash zoom: a sudden, very fast zoom into the subject's face, ending on a tight close-up." },
  { id: 'fpv-drone', name: 'Drone FPV', direction: 'FPV drone shot: a fast, low, banking flight through the scene with a wide lens.' },
  { id: '360-orbit', name: 'Órbita 360', direction: '360 orbit: the camera circles the subject in one smooth, complete rotation.' },
  { id: 'bullet-time', name: 'Bullet time', direction: 'Bullet time: the action freezes while the camera sweeps around it in slow motion.' },
  { id: 'handheld', name: 'Câmera na mão', direction: 'Handheld camera: natural shake and small reframes, following the subject closely.' },
  { id: 'whip-pan', name: 'Chicote', direction: 'Whip pan: the camera snaps sideways with heavy motion blur to land on the subject.' },
  { id: 'low-angle', name: 'Ângulo baixo', direction: 'Low angle: the camera sits near the ground looking up, slowly pushing in.' },
  { id: 'timelapse', name: 'Timelapse', direction: 'Timelapse: hours pass in seconds from a locked-off camera, with light and clouds racing.' },
  { id: 'macro', name: 'Macro', direction: 'Macro shot: an extreme close-up with very shallow depth of field and a slow focus pull.' },
  { id: 'tracking', name: 'Travelling', direction: 'Tracking shot: the camera travels alongside the subject at the same speed.' },
];

/** Junta o texto da pessoa com a direção escolhida. O texto dela sempre vem primeiro e intacto. */
export function composePrompt(text: string, mode: StudioMode, kind: 'image' | 'video', choices: Record<string, string>) {
  const lines = mode === 'cinema'
    ? CINEMA.filter(control => kind === 'video' || !control.videoOnly).map(control => control.choices.find(choice => choice.id === choices[control.id])?.direction)
    : mode === 'video' ? [PRESETS.find(preset => preset.id === choices.preset)?.direction] : [];
  return [text.trim(), lines.filter(Boolean).join(' ')].filter(Boolean).join('\n\n');
}
export function choiceLabels(choices: Record<string, string>) {
  const labels = CINEMA.map(control => { const choice = control.choices.find(item => item.id === choices[control.id]); return choice?.direction ? `${control.label}: ${choice.name}` : ''; });
  const preset = PRESETS.find(item => item.id === choices.preset);
  return [...labels, preset?.direction ? `Câmera: ${preset.name}` : ''].filter(Boolean);
}
export const DEFAULT_MODELS = {
  imagem: { image: 'xai/grok-imagine-image-2.0', video: '' },
  video: { image: '', video: 'bytedance/seedance-2.5/text-to-video' },
  cinema: { image: 'higgsfield-ai/soul/cinema', video: 'higgsfield/cinema-studio/4.0' },
};
/** Seedance, Kling, Wan… têm uma rota por tipo de entrada; a certa depende de quantas referências há. */
export function routeFor<T extends Pick<CatalogModel, 'id' | 'canonicalId' | 'supported' | 'capabilities'>>(models: T[], id: string, references: number, videos = 0, cited = false, audios = 0): T | undefined {
  const current = models.find(model => model.id === id);
  const fits = (model: T) => model.supported !== false && (!references || model.capabilities?.referenceFields?.length !== 0) && (!videos || (model.capabilities?.videoReferences?.max ?? 0) >= videos) && (!audios || (model.capabilities?.audioReferences?.max ?? 0) >= audios) && !missingInput(model, references, videos, audios);
  // Outra rota do mesmo modelo que aceite estas entradas: "Editar imagens", "Image to image"…
  const sibling = () => current?.canonicalId ? models.find(model => model.canonicalId === current.canonicalId && fits(model)) : undefined;
  const match = /^(.*\/)(text-to|image-to|reference-to)-(video|image)(.*)$/.exec(id);
  if (!match) return current && !fits(current) ? sibling() ?? current : current;
  const routed = (input: string, suits: (model: T) => boolean) => models.find(item => item.id === `${match[1]}${input}-${match[3]}${match[4]}` && item.supported !== false && suits(item));
  if (audios) {
    // Som entra pela rota que o aceita; alguns modelos já o leem na própria rota de texto ou de imagem.
    if (current && fits(current)) return current;
    const routes = ['reference-to', 'image-to', 'text-to'], pick = (suits: (model: T) => boolean) => routes.map(input => routed(input, suits)).find(Boolean);
    return pick(fits) ?? sibling() ?? pick(model => !!model.capabilities?.audioReferences) ?? current;
  }
  const wanted = videos ? ['reference-to'] : references === 0 ? ['text-to'] : references === 1 && !cited ? ['image-to', 'reference-to'] : ['reference-to', 'image-to'];
  for (const input of wanted) { const model = routed(input, () => true); if (model) return model; }
  return current && !fits(current) ? sibling() ?? current : current;
}
export const STATUS = { none: { label: 'Sem status', color: '#6e7076' }, review: { label: 'Para revisar', color: '#FACC15' }, progress: { label: 'Em andamento', color: '#60A5FA' }, approved: { label: 'Aprovado', color: '#4ADE80' }, rejected: { label: 'Reprovado', color: '#f87171' } } as const;
const number = (value: number, digits: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
export function money(cost?: { credits?: number; usd?: number } | null, times = 1) {
  if (!cost) return '';
  return [cost.credits ? `${number(cost.credits * times, 2)}\u00a0créditos` : '', cost.usd ? `US$\u00a0${(cost.usd * times).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''].filter(Boolean).join(' · ');
}
