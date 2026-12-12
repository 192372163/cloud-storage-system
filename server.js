import app from './app.js';
import { initializeFirebase } from './config/firebase.js';
import { config } from './config/env.js';

initializeFirebase();

const server = app.listen(config.port, () => {
  console.log(`API listening on port ${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      process.exit(0);
    });
  });
}
