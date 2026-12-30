import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AssistantId } from '../shared/modelCatalog.js';
import { HttpError } from './errors.js';

export type SetupStep = 'instalar' | 'entrar';
// Instaladores oficiais: code.claude.com/docs/en/setup e github.com/openai/codex.
const INSTALL: Record<AssistantId, { unix: string; windows: string }> = {
  claude: { unix: 'curl -fsSL https://claude.ai/install.sh | bash', windows: 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://claude.ai/install.ps1 | iex"' },
  gpt: { unix: 'curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh', windows: 'set CODEX_NON_INTERACTIVE=1\r\npowershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://chatgpt.com/codex/install.ps1 | iex"' },
};
const LOGIN: Record<AssistantId, string> = { claude: 'auth login', gpt: 'login' };
const NAMES: Record<AssistantId, string> = { claude: 'Claude', gpt: 'GPT' };
const KEYS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'CLAUDECODE'];

/** Só comandos fixos: do pedido vêm apenas o programa e a etapa. `program` é o caminho achado neste computador. */
export function setupScript(platform: NodeJS.Platform, id: AssistantId, step: SetupStep, program = ''): string {
  const title = step === 'instalar' ? `Instalando o ${NAMES[id]}` : `Entrando no ${NAMES[id]}`, good = 'Pronto. Pode fechar esta janela e voltar ao Estudio.', bad = 'Nao deu certo. A mensagem acima diz o motivo.';
  if (platform === 'win32') return ['@echo off', 'chcp 65001 >nul', `title ${title}`, ...KEYS.map(name => `set "${name}="`), step === 'instalar' ? INSTALL[id].windows : `call "${program.replace(/%/g, '%%')}" ${LOGIN[id]}`, `if errorlevel 1 (echo. & echo ${bad}) else (echo. & echo ${good})`, ''].join('\r\n');
  const command = step === 'instalar' ? INSTALL[id].unix : `'${program.replace(/'/g, `'\\''`)}' ${LOGIN[id]}`;
  return ['#!/bin/bash', 'set -o pipefail', `unset ${KEYS.join(' ')}`, `echo '${title}'`, `if ${command}; then echo; echo '${good}'; else echo; echo '${bad}'; fi`, `read -r -p 'Enter para fechar. '`, ''].join('\n');
}

const run = (program: string, args: string[], verbatim = false) => new Promise<boolean>(resolve => {
  const child = spawn(program, args, { detached: process.platform !== 'win32', stdio: 'ignore', cwd: tmpdir(), windowsVerbatimArguments: verbatim });
  child.on('error', () => resolve(false)); child.on('spawn', () => { child.unref(); resolve(true); });
});
/** Abre uma janela visível: a pessoa vê o que roda e faz o login no programa oficial. */
export async function openTerminal(script: string): Promise<void> {
  const { platform } = process, path = join(await mkdtemp(join(tmpdir(), 'estudio-')), platform === 'win32' ? 'conectar.cmd' : 'conectar.command');
  await writeFile(path, script, { mode: 0o700 });
  let opened = false;
  if (platform === 'win32') opened = await run(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"start "" "${path}""`], true);
  else if (platform === 'darwin') opened = await run('open', ['-a', 'Terminal', path]);
  else for (const [program, ...args] of [['x-terminal-emulator', '-e', path], ['gnome-terminal', '--', path], ['konsole', '-e', path], ['xterm', '-e', path]]) if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) { opened = await run(program, args); if (opened) break; }
  if (!opened) throw new HttpError(503, 'Não consegui abrir o terminal deste computador. Use os comandos em "Fazer pelo terminal".', 'terminal_unavailable');
}
