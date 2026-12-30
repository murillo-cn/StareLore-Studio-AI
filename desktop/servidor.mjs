// Roda o mesmo servidor do navegador dentro do aplicativo.
process.parentPort?.on('message', ({ data }) => { if (data === 'fechar') { process.emit('SIGTERM'); setTimeout(() => process.exit(0), 1500); } });
await import('./programa/server/index.js');
