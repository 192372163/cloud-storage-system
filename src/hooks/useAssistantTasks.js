import { useRef, useState, useLayoutEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { callTool } from '../api/assistant';
import { getErrorMessage } from '../api/client';
import { searchFiles } from '../api/files';
import { folderPaths, matchItems } from '../utils/driveCommands';

const providerNames = { wikipedia: 'Wikipedia', openai: 'OpenAI', claude: 'Claude' };
const actions = ['topic', 'document', 'note', 'save', 'folder', 'contents', 'confirmRequest'];

export function useAssistantTasks({ drive, setMessage, setVisible, speak }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { folderId } = useParams();
  const [draft, setDraft] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [working, setWorking] = useState(false);
  const generation = useRef(0);
  const running = useRef(false);

  function cancel() {
    generation.current++;
    setDraft(null);
  }

  useLayoutEffect(() => {
    setDraft(null);
    return () => { generation.current++; };
  }, [location.key]);

  async function destination(name) {
    if (!name) return folderId;
    if (/^my drive$/i.test(name)) return undefined;
    const { folders } = await callTool('list_folders', {});
    const paths = folderPaths(folders, name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
    if (paths.length !== 1) throw new Error('Choose a unique destination folder or open it first.');
    return paths[0].at(-1).id;
  }

  async function resolveDocument(target) {
    const name = target.toLowerCase().replace(/^(?:pdf|file|document)\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const selected = /^(this|that|selected|it)( file| pdf| document)?$/.test(name);
    const command = { name, selected, type: 'file' };
    const view = drive.current;
    let matches = view ? matchItems(command, view.items, view.selected) : [];
    if (!matches.length && !selected) {
      const result = await searchFiles({ name: name.split(' ')[0], limit: 50 });
      if (result.hasMore) throw new Error('Too many matches. Select the document and say “Summarize this file”.');
      matches = matchItems(command, result.items.map(item => ({ ...item, type: 'file' })), []);
    }
    if (matches.length !== 1) throw new Error('Select one PDF or text file, or use its exact name.');
    return matches[0];
  }

  async function execute(task) {
    if (running.current) return;
    const id = ++generation.current;
    running.current = true;
    setWorking(true);
    setMessage('');
    setDraft(null);
    try {
      if (task.action === 'folder') {
        const folder = await callTool('create_folder', { name: task.name, parentId: folderId });
        queryClient.invalidateQueries({ queryKey: ['drive'] });
        if (generation.current !== id) return;
        const breadcrumbs = [...(location.state?.breadcrumbs || []), { id: folder.id, name: folder.name }];
        setVisible(false);
        speak('Folder created.');
        navigate('/drive/folder/' + folder.id, { state: { breadcrumbs } });
        return;
      }
      let result = answer;
      if (task.action === 'contents') {
        const target = /^(this folder|current folder|here)$/i.test(task.target) ? folderId : await destination(task.target);
        if (generation.current !== id) return;
        const { files, folders } = await callTool('folder_contents', { folderId: target });
        const names = [...folders.map(name => 'Folder: ' + name), ...files.map(name => 'File: ' + name)];
        result = { title: task.target, label: 'Folder contents', text:
          (folders.length + ' folders, ' + files.length + ' files\n' + names.join('\n')).slice(0, 11000) };
      }
      if (task.action === 'topic') {
        const response = await callTool('ask_topic', { provider: task.provider, question: task.question });
        result = { ...response, label: providerNames[task.provider] };
      }
      if (task.action === 'document') {
        const file = await resolveDocument(task.target);
        if (generation.current !== id) return;
        const response = await callTool('read_document', { fileId: file.id, question: task.question });
        result = { ...response, label: task.question ? 'Matching passages' : 'Document summary' };
      }
      if (task.action === 'note') {
        result = { title: 'Note ' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-'), text: task.text, label: 'Dictation' };
      }
      if (generation.current !== id) return;
      if (!result) throw new Error('Ask a question or summarize a document before saving.');
      setAnswer(result);
      const format = task.action === 'note' ? 'txt' : task.format;
      if (!format) {
        speak(result.text.slice(0, 280));
        return;
      }
      const targetFolder = await destination(task.destination);
      if (generation.current !== id) return;
      const saved = await callTool('save_document', {
        title: result.title, text: result.text, format, folderId: targetFolder
      });
      queryClient.invalidateQueries({ queryKey: ['drive'] });
      if (generation.current !== id) return;
      setMessage('Saved ' + saved.name + ' in ' + (task.destination || (folderId ? 'this folder' : 'My Drive')) + '.');
    } catch (error) {
      if (generation.current === id) setMessage(getErrorMessage(error));
    } finally {
      running.current = false;
      setWorking(false);
    }
  }

  function handleTask(command) {
    if (!actions.includes(command.action)) return false;
    setVisible(true);
    if (command.action === 'confirmRequest') {
      if (draft) execute(draft);
      else setMessage('There is no pending request.');
    } else if (command.action === 'topic') {
      setAnswer(null);
      setDraft({ ...command, label: providerNames[command.provider] });
      speak('Send your question to ' + providerNames[command.provider] + '? Say Hey Drive, confirm request, or Hey Drive, cancel.');
    } else {
      if (command.action !== 'save') setAnswer(null);
      execute(command);
    }
    return true;
  }

  function clear() {
    cancel();
    setAnswer(null);
  }
  return { handleTask, draft, answer, working, clear };
}
