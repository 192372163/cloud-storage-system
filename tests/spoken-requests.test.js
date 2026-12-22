import test from 'node:test';
import assert from 'node:assert/strict';
import { spokenRequest } from '../src/utils/spokenRequests.js';
import { parseCommand } from '../src/utils/driveCommands.js';

test('spoken variations resolve to the intended Drive actions', () => {
  const parse = input => parseCommand('Hey Drive ' + spokenRequest(input));
  assert.deepEqual(parse('create folder College'), { action: 'folder', name: 'College' });
  assert.deepEqual(parse('creat folda Research'), { action: 'folder', name: 'Research' });
  assert.deepEqual(parse('where is the file named Physics?'), { action: 'search', query: 'Physics' });
  assert.deepEqual(parse('find my file Notes'), { action: 'search', query: 'Notes' });
  assert.deepEqual(parse('saerch for Biology'), { action: 'search', query: 'Biology' });
  assert.deepEqual(parse('start scren share'), { action: 'navigate', path: '/screen-share' });
  assert.deepEqual(parse('start sharing my screen'), { action: 'navigate', path: '/screen-share' });
});
