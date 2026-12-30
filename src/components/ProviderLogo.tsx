import { ASSISTANT_NAMES, PROVIDER_NAMES, type AssistantId, type ModelProvider } from '../../shared/modelCatalog';
const files: Partial<Record<ModelProvider | AssistantId, string>> = { higgsfield: 'providers/higgsfield.svg', openrouter: 'openrouter.svg', claude: 'providers/anthropic.svg', gpt: 'providers/openai.svg' };
/** Magnific e VidLab não têm logo no pacote: ficam com a inicial. */
export function ProviderLogo({ provider }: { provider: ModelProvider | AssistantId }) {
  const name = { ...PROVIDER_NAMES, ...ASSISTANT_NAMES }[provider], file = files[provider];
  return file ? <img className="provider-logo" src={`/assets/${file}`} alt="" draggable={false}/> : <span className="provider-initial" aria-hidden="true">{name[0]}</span>;
}
