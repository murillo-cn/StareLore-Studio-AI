import { fileURLToPath } from 'node:url';

/** Nome do Estúdio na lista de MCPs do Claude e do GPT. */
export const MCP_NAME = 'starelore-studio';
export interface McpServerConfig { command: string; args: string[]; env: Record<string, string> }

/** Como outro programa abre o MCP deste Estúdio. No aplicativo, o próprio executável faz o papel do Node. */
export function mcpConfig(environment: NodeJS.ProcessEnv = process.env): McpServerConfig {
  const runtime = { ONUN_RUNTIME_URL: `http://127.0.0.1:${environment.ONUN_PORT || 4318}` };
  return environment.ESTUDIO_DESKTOP
    ? { command: process.execPath, args: [fileURLToPath(new URL('./mcp.js', import.meta.url))], env: { ELECTRON_RUN_AS_NODE: '1', ...runtime } }
    : { command: process.execPath, args: ['--import', import.meta.resolve('tsx'), fileURLToPath(new URL('./mcp.ts', import.meta.url))], env: runtime };
}
