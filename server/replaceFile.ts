import { renameSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

/** No Windows, antivírus, Google Drive ou outra leitura seguram o arquivo por instantes e a operação falha. */
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']), PAUSES = [10, 20, 40, 80, 160, 320, 640];
const busy = (error: unknown) => process.platform === 'win32' && BUSY.has((error as NodeJS.ErrnoException).code ?? '');

export async function whenFree<T>(action: () => Promise<T>): Promise<T> {
  for (const pause of PAUSES) try { return await action(); } catch (error) { if (!busy(error)) throw error; await wait(pause); }
  return action();
}
/** Troca `path` pelo temporário já gravado, insistindo por até 1,3 s. */
export const replaceFile = (temporary: string, path: string) => whenFree(() => rename(temporary, path));
export function replaceFileSync(temporary: string, path: string) {
  for (const pause of PAUSES) try { return renameSync(temporary, path); } catch (error) { if (!busy(error)) throw error; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, pause); }
  renameSync(temporary, path);
}
