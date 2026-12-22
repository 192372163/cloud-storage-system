import test from 'node:test';
import assert from 'node:assert/strict';
import { personalCommand } from '../src/utils/personalVoice.js';

test('personal voice accepts the first name and preserves the request', () => {
  assert.equal(personalCommand('Chandra, open recent files', 'Chandra Reddy'), 'Hey Drive open recent files');
  assert.equal(personalCommand('Hey Chandra, move this file to College', 'Chandra'), 'Hey Drive move this file to College');
  assert.equal(personalCommand('Chandra', 'Chandra'), 'Hey Drive ');
  assert.equal(personalCommand('Chandralal open files', 'Chandra'), null);
  assert.equal(personalCommand('Hey Drive open recent files', 'Chandra'), null);
});
