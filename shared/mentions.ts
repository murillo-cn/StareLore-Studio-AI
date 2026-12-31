/**
 * Citar uma referência no texto: @imagem1, @video1. O número é a ordem em que ela foi anexada.
 * O texto guardado fica como a pessoa escreveu; cada modelo recebe a forma que entende.
 */
const MENTION = /(?<![\p{L}\p{N}_.])@(imagem|image|img|v[ií]deo)_?(\d{1,2})(?![\p{L}\p{N}])/giu;
export type MentionKind = 'image' | 'video';
export interface Mention { kind: MentionKind; number: number }
const kindOf = (word: string): MentionKind => /^v/i.test(word) ? 'video' : 'image';
export const mentionLabel = (kind: MentionKind, number: number) => `@${kind === 'video' ? 'video' : 'imagem'}${number}`;
export const mentionsIn = (text: string): Mention[] => [...text.matchAll(MENTION)].map(match => ({ kind: kindOf(match[1]), number: Number(match[2]) }));

/** Citação sem o arquivo correspondente; vazio quando está tudo certo. */
export function missingMention(text: string, images: number, videos: number): string {
  const lost = mentionsIn(text).find(item => item.number < 1 || item.number > (item.kind === 'video' ? videos : images));
  return lost ? `Você citou ${mentionLabel(lost.kind, lost.number)}, mas essa referência não está anexada.` : '';
}

/** Seedance e Muse documentam @Image1; o Kling 4.0, @image_1 no Higgsfield. Para os outros vale o nome por extenso. */
export function writeMentions(text: string, provider: string, model: string): string {
  const name = /seedance|muse/i.test(model) ? (kind: MentionKind, number: string) => `@${kind === 'video' ? 'Video' : 'Image'}${number}`
    : provider === 'higgsfield' && /kling-(?:video|image)\/v4\.0/.test(model) ? (kind: MentionKind, number: string) => `@${kind}_${number}`
    : (kind: MentionKind, number: string) => `reference ${kind} ${number}`;
  return text.replace(MENTION, (_, word: string, number: string) => name(kindOf(word), String(Number(number))));
}

/** Tirou uma referência: some a citação dela e as seguintes descem um número. */
export function dropMention(text: string, kind: MentionKind, removed: number): string {
  return text.replace(MENTION, (all, word: string, number: string) => kindOf(word) !== kind || Number(number) < removed ? all : Number(number) === removed ? '' : mentionLabel(kind, Number(number) - 1)).replace(/ {2,}/g, ' ');
}
