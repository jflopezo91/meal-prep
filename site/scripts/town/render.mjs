// Renders the town's pictures into src/assets/town/. Development only; nothing here is part of the app.
//   node scripts/town/render.mjs        then open the address it prints in a browser and wait for "Done"
// Add ?only=wide to the address for one picture, or ?samples=24 for a quick rough one.
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(site, 'src/assets/town');

const saver = {
  name: 'save-pictures',
  configureServer(server) {
    server.middlewares.use('/save/', async (request, response) => {
      const name = request.url.replace(/^\//, '');
      if (request.method === 'POST' && /^[a-z]+(@2x)?\.webp$/.test(name)) {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const data = Buffer.concat(chunks);
        await fs.mkdir(out, { recursive: true });
        await fs.writeFile(path.join(out, name), data);
        console.log(`${name}  ${(data.length / 1000).toFixed(1)} kB`);
      }
      response.end();
      if (name === 'done') { await server.close(); process.exit(0); }
    });
  },
};
// The pictures are watched by nobody here, and node_modules may be a link to another folder.
const server = await createServer({ configFile: false, root: site, publicDir: false, plugins: [saver], logLevel: 'warn', server: { host: '127.0.0.1', port: 5199, hmr: false, watch: null, fs: { strict: false } } });
await server.listen();
console.log(`Open ${server.resolvedUrls.local[0]}scripts/town/bake.html`);
