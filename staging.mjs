process.argv.push('--staging');
await import('./cms/server.mjs');
