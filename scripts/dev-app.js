import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from '../config/env.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const api = spawn(process.execPath, ['server.js'], {
  cwd: root,
  stdio: ['inherit', 'pipe', 'inherit']
});
let frontend;
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of [frontend, api]) {
    if (child && child.exitCode === null) child.kill();
  }
}

api.on('error', (error) => {
  console.error('Could not start the API server:', error.message);
  stop(1);
});
api.on('exit', (code) => {
  if (!stopping) {
    console.error('The API server stopped; shutting down the application.');
    stop(code ?? 1);
  }
});

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

function waitForApi() {
  return new Promise((resolve, reject) => {
    let output = '';
    const readyMessage = `API listening on port ${config.port}`;
    const timeout = setTimeout(() => {
      reject(new Error(`The API server did not start listening on port ${config.port} within 30 seconds.`));
    }, 30_000);
    const cleanup = () => {
      clearTimeout(timeout);
      api.stdout.off('data', onData);
      api.off('error', onError);
      api.off('exit', onExit);
    };
    const onData = (chunk) => {
      const text = chunk.toString();
      process.stdout.write(text);
      output = (output + text).slice(-200);
      if (output.includes(readyMessage)) {
        cleanup();
        resolve();
      }
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const onExit = (code) => {
      cleanup();
      reject(new Error(`The API server exited before becoming ready (code ${code ?? 'unknown'}).`));
    };

    api.stdout.on('data', onData);
    api.once('error', onError);
    api.once('exit', onExit);
  });
}

try {
  await waitForApi();
  if (!stopping) {
    frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], {
      cwd: root,
      stdio: 'inherit'
    });
    frontend.on('error', (error) => {
      console.error('Could not start the frontend:', error.message);
      stop(1);
    });
    frontend.on('exit', (code) => {
      if (!stopping) stop(code ?? 1);
    });
  }
} catch (error) {
  if (!stopping) {
    console.error(error.message);
    stop(1);
  }
}
