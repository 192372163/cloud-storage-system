import test from 'node:test';
import assert from 'node:assert/strict';
import { folderPaths, matchItems, parseCommand, whatsappUrl } from '../src/utils/driveCommands.js';

test('browser commands keep Drive searches separate and restrict external destinations', () => {
  const ask = text => parseCommand('Hey Drive, ' + text);
  assert.equal(ask('go to Chrome').action, 'browser');
  assert.equal(ask('open Google Chrome and open Gmail').url, 'https://mail.google.com/');
  assert.equal(ask('open You Tube').url, 'https://www.youtube.com/');
  assert.equal(ask('go to Chrome, search for C++ & Java').url, 'https://www.google.com/search?q=C%2B%2B%20%26%20Java');
  assert.equal(ask('search for piano on YouTube').url, 'https://www.youtube.com/results?search_query=piano');
  assert.equal(ask('search Google Maps for Delhi').url, 'https://www.google.com/maps/search/?api=1&query=Delhi');
  assert.equal(ask('search for reports').action, 'search');
  assert.equal(ask('open folder Chrome').action, 'open');
  assert.equal(ask('open here').action, 'openHere');
  assert.equal(ask('open https://untrusted.example').url, undefined);
  assert.equal(parseCommand('open Chrome'), null);
});

test('move and WhatsApp commands identify the item and destination', () => {
  const parse = text => parseCommand('Hey Drive, ' + text);
  assert.deepEqual(parse('move this file to folder College'), {
    action: 'move', name: 'this', type: 'file', selected: true, destination: 'college'
  });
  assert.equal(parse('move folder Exams to My Drive').destination, 'my drive');
  assert.equal(parse('confirm move').action, 'confirmMove');
  assert.equal(parse('share this folder on WhatsApp').selected, true);
  assert.equal(parse('share this file with Ravi on WhatsApp').recipient, 'Ravi');
  assert.equal(parse('send folder College via WhatsApp').name, 'college');
});

test('wake phrase and MCP questions stay local', () => {
  assert.equal(parseCommand('Hey, Drive!').action, 'wake');
  assert.equal(parseCommand('Hey Drive, are you listening?').action, 'wake');
  assert.equal(parseCommand('Hey Drive, how does MCP work?').action, 'explainTools');
  assert.equal(parseCommand('confirm request'), null);
  assert.equal(parseCommand('open folder Research'), null);
});

test('persistent voice controls recognize mute, close preview and numbered choices', () => {
  assert.equal(parseCommand('Hey Drive mute').action, 'stop');
  assert.equal(parseCommand('Hey Drive close preview').action, 'closePreview');
  assert.equal(parseCommand('Hey Drive choose two').index, 1);
  assert.equal(parseCommand('Hey Drive select option 3').index, 2);
  assert.equal(parseCommand('Hey Drive please go to the folder named Reports').name, 'reports');
});

test('folder navigation resolves nested paths and skips missing parents and cycles', () => {
  const tree = [
    { id: 'a', name: 'School' }, { id: 'b', name: 'Work' },
    { id: 'c', name: 'Reports', parentId: 'a' }, { id: 'd', name: 'Reports', parentId: 'b' },
    { id: 'e', name: 'Reports', parentId: 'missing' },
    { id: 'f', name: 'Reports', parentId: 'f' }
  ];
  assert.equal(folderPaths(tree, 'reports').length, 2);
  assert.deepEqual(folderPaths(tree, 'reports inside work')[0].map(x => x.id), ['b', 'd']);
  assert.deepEqual(folderPaths(tree, 'reports in unknown'), []);
});

const items = [
  { type: 'file', id: '1', name: 'Report.pdf' },
  { type: 'file', id: '2', name: 'Report.txt' },
  { type: 'folder', id: '3', name: 'My Projects' }
];

test('voice input requires the wake phrase and only handles supported commands', () => {
  assert.equal(parseCommand('open recent'), null);
  assert.equal(parseCommand('somebody said hey drive open recent'), null);
  assert.equal(parseCommand('Hey Drive delete everything').action, 'help');
  assert.equal(parseCommand('Hey, Drive, open recent files.').path, '/recent');
  assert.equal(parseCommand('hey drive search for July Report').query, 'July Report');
  assert.equal(parseCommand('Hey Drive stop listening').action, 'stop');
});

test('voice selection requires an exact name or an existing selection', () => {
  const match = (command, selected = []) => matchItems(parseCommand('Hey Drive ' + command), items, selected);
  assert.deepEqual(match('open My Projects folder'), [items[2]]);
  assert.deepEqual(match('open folder projects'), []);
  assert.deepEqual(match('open that folder', [items[2]]), [items[2]]);
  assert.equal(match('open report').length, 2);
  assert.deepEqual(match('open file Report PDF'), [items[0]]);
  assert.deepEqual(match('open this', [{ type: 'file', id: 'stale' }]), []);
});

test('sharing has independent request, confirmation and WhatsApp steps', () => {
  const command = parseCommand('Hey Drive, share this file with Alex on WhatsApp.');
  assert.equal(command.action, 'share');
  assert.equal(command.recipient, 'Alex');
  assert.deepEqual(matchItems(command, items, [items[0]]), [items[0]]);
  assert.equal(parseCommand('Hey Drive share folder My Projects via WhatsApp').name, 'my projects');
  assert.equal(parseCommand('Hey Drive confirm share').action, 'confirm');
  assert.equal(parseCommand('Hey Drive cancel').action, 'cancel');
  assert.equal(parseCommand('Hey Drive open WhatsApp').action, 'whatsapp');
  const url = new URL(whatsappUrl('A & B', 'https://example.com/s/test?x=1&y=2'));
  assert.equal(url.hostname, 'wa.me');
  assert.equal(url.pathname, '/');
  assert.match(url.searchParams.get('text'), /A & B/);
  assert.ok(url.searchParams.get('text').endsWith('https://example.com/s/test?x=1&y=2'));
});
