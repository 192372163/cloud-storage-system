import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AudioLines, Mic, MicOff, Send, Volume2, X } from 'lucide-react';
import { createPublicLink } from '../api/shares';
import { getErrorMessage } from '../api/client';
import useDriveVoice from '../hooks/useDriveVoice';
import { useAssistantTasks } from '../hooks/useAssistantTasks';
import { navigationFolders } from '../api/folders';
import { moveFolder } from '../api/folders';
import { moveFile } from '../api/files';
import { folderPaths, matchItems, parseCommand, whatsappUrl } from '../utils/driveCommands';
import { personalCommand } from '../utils/personalVoice';
import { spokenRequest } from '../utils/spokenRequests';
import { useVoiceLock } from '../context/VoiceLockContext';


export default function DriveAssistant({ drive, name, ready, userId }) {
  const { voiceVerified, verify } = useVoiceLock();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const lookup = useRef(0);
  const [choices, setChoices] = useState([]);
  const handle = useRef(null);
  const greeted = useRef(false);
  const sending = useRef(false);
  const shareSequence = useRef(0);
  const [visible, setVisible] = useState(false);

  const [input, setInput] = useState('');
  const [message, displayMessage] = useState('');
  const followUp = useRef(0);
  const webUntil = useRef(0);
  const [destination, setDestination] = useState('');
  const [pending, setPending] = useState(null);
  const [movePlan, setMovePlan] = useState(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [welcome, setWelcome] = useState(() => {
    try { return localStorage.getItem('drive-welcome') !== 'off'; } catch { return true; }
  });

  const { enabled, listening, toggle, speak: speakRaw, silence, speaking, supported, heard, local, changeEngine, canSwitch } = useDriveVoice(userId, handle, error => {
    setMessage(error);
    setVisible(true);
  });
  function speak(text, ...args) {
    return speakRaw(text.replaceAll('Hey Drive', name.split(' ')[0]), ...args);
  }
  function setMessage(text) {
    displayMessage(text.replaceAll('Hey Drive', name.split(' ')[0]));
    if (text) speak(text.slice(0, 280));
  }
  const tasks = useAssistantTasks({ drive, setVisible, setMessage, speak });

  function mute() {
    webUntil.current = 0;
    lookup.current++;
    followUp.current = 0;
    greeted.current = true;
    toggle(false);
  }

  function unmute() {
    setVisible(true);
    setMessage('');
    toggle(true);
  }

  useEffect(() => {
    if (!ready || !welcome || greeted.current) return undefined;
    const greet = () => {
      if (greeted.current || document.hidden) return;
      speak('Welcome, ' + name + '!' + (enabled ? ' Say ' + name.split(' ')[0] + ' when you need me.' : ''), true,
        () => { greeted.current = true; });
    };
    // Some browsers block audible playback until the first interaction.
    const timer = window.setTimeout(greet, 150);
    document.addEventListener('visibilitychange', greet);
    window.addEventListener('pointerdown', greet);
    window.addEventListener('keydown', greet);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', greet);
      window.removeEventListener('pointerdown', greet);
      window.removeEventListener('keydown', greet);
    };
  }, [ready, name, welcome, enabled]);

  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        webUntil.current = 0;
        lookup.current++;
        followUp.current = 0;
        silence();
      }
    };
    const escape = event => {
      if (event.key === 'Escape') {
        webUntil.current = 0;
        setDestination('');
        tasks.clear();
        shareSequence.current++;
        lookup.current++;
        setChoices([]);
        setVisible(false);
        setPending(null);
        setLink('');
        setMessage('');
      }
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('keydown', escape);
    return () => {
      shareSequence.current++;
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('keydown', escape);
      lookup.current++;
      window.speechSynthesis?.cancel();
    };
  }, []);

  useLayoutEffect(() => {
    webUntil.current = 0;
    setDestination('');
    setMovePlan(null);
    lookup.current++;
    setChoices([]);
    shareSequence.current++;
    setPending(null);
    setLink('');
    setMessage('');
  }, [location.key]);

  function enterFolder(path) {
    speak('Opening ' + path.at(-1).name);
    setChoices([]);
    setVisible(false);
    navigate('/drive/folder/' + path.at(-1).id, { state: { breadcrumbs: path } });
  }

  async function findFolder(name, request) {
    try {
      const folders = await queryClient.fetchQuery({
        queryKey: ['drive', 'navigation-folders', userId],
        queryFn: navigationFolders,
        staleTime: 15000,
        retry: false
      });
      if (lookup.current !== request || document.hidden) return;
      const paths = folderPaths(folders, name);
      if (paths.length === 1) return enterFolder(paths[0]);
      setVisible(true);
      setChoices(paths.slice(0, 5));
      setMessage(paths.length ? 'Say “Hey Drive, choose one” or select a folder below.' : 'No matching folder in My Drive. Try its full name.');
    } catch (error) {
      if (lookup.current !== request) return;
      setVisible(true);
      setMessage(getErrorMessage(error));
    }
  }

  async function confirm() {
    if (!pending || sending.current || link) return;
    const current = drive.current?.items.find(item => item.id === pending.id && item.type === pending.type);
    if (!current || current.name !== pending.name || current.share) {
      setPending(null);
      setMessage('The item changed. Select it again.');
      return;
    }
    sending.current = true;
    const sequence = ++shareSequence.current;
    setBusy(true);
    try {
      const result = await createPublicLink(current.type, current.id, new Date(Date.now() + 86400000).toISOString());
      queryClient.invalidateQueries({ queryKey: ['shares', current.type, current.id] });
      if (sequence !== shareSequence.current) return;
      setLink(whatsappUrl(current.name, result.url));
      setMessage('Link created. Say “Hey Drive, open WhatsApp” or tap below. Choose ' +
        (pending.recipient || 'a chat') + ' and press Send in WhatsApp.');
    } catch (error) {
      if (sequence === shareSequence.current) setMessage(getErrorMessage(error));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function planMove(command, request) {
    setVisible(true);
    const view = drive.current;
    const matches = view ? matchItems(command, view.items, view.selected) : [];
    if (matches.length !== 1 || matches[0].share) return setMessage('Select one owned file or folder and try again.');
    try {
      const root = command.destination === 'my drive' || command.destination === 'drive';
      const folders = root ? [] : await queryClient.fetchQuery({
        queryKey: ['drive', 'navigation-folders', userId], queryFn: navigationFolders, staleTime: 15000
      });
      if (request !== lookup.current || document.hidden) return;
      const paths = root ? [] : folderPaths(folders, command.destination);
      if (!root && paths.length !== 1) return setMessage(paths.length ? 'Destination is ambiguous. Say the folder name and its parent, for example Reports in Work.' : 'Destination folder not found.');
      const target = root ? null : paths[0].at(-1);
      if (target?.id === matches[0].id) return setMessage('A folder cannot be moved into itself.');
      setMovePlan({ item: matches[0], target });
      setMessage('Move ' + matches[0].name + ' to ' + (target?.name || 'My Drive') + '? Say Hey Drive, confirm move, or cancel.');
    } catch (error) { if (request === lookup.current) setMessage(getErrorMessage(error)); }
  }

  async function confirmMove() {
    if (!movePlan || sending.current) return;
    const { item, target } = movePlan;
    const current = drive.current?.items.find(entry => entry.id === item.id && entry.type === item.type);
    if (!current || current.share) { setMovePlan(null); return setMessage('The item changed. Select it again.'); }
    sending.current = true;
    setBusy(true);
    try {
      await (item.type === 'folder' ? moveFolder(item.id, target?.id) : moveFile(item.id, target?.id));
      await queryClient.invalidateQueries({ queryKey: ['drive'] });
      setMessage('Moved ' + item.name + ' to ' + (target?.name || 'My Drive') + '.');
      setMovePlan(null);
    } catch (error) { setMessage(getErrorMessage(error)); }
    finally { sending.current = false; setBusy(false); }
  }

  function run(transcript) {
    if (!voiceVerified) {
      const cleaned = transcript.replace(/^hey[\s,]+drive\b[\s,:-]*/i, '').trim();
      const result = verify(cleaned);
      setVisible(true);
      setMessage(result.message);
      return;
    }
    let command = parseCommand(transcript);
    if (Date.now() < webUntil.current) {
      const next = transcript.trim().replace(/^hey[\s,]+drive\b[\s,:-]*/i, '');
      if (/^(search|find|look up)\s/i.test(next)) {
        command = parseCommand('Hey Drive open Chrome and ' + next);
      } else if (!command && /^(open |go to |cancel\b|mute\b|stop\b)/i.test(next)) {
        const candidate = parseCommand('Hey Drive ' + next);
        if (['launch', 'cancel', 'stop'].includes(candidate?.action)) command = candidate;
      }
    }
    if (!command) return;
    webUntil.current = 0;
    setDestination('');
    followUp.current = 0;
    if (command.action === 'stop') return mute();
    if (command.action === 'wake') {
      followUp.current = Date.now() + 12000;
      setVisible(true);
      return setMessage('Yes, ' + name + '? How can I help?');
    }
    if (command.action === 'explainTools') {
      setVisible(true);
      return setMessage('I match your command to a Drive tool. MCP connects me to your signed-in account to read files, create folders or save answers. I ask before sending a topic to another service.');
    }
    if (tasks.working && command.action !== 'cancel') return;
    if (sending.current) return;
    const request = ++lookup.current;
    if (command.action === 'closePreview') return drive.current?.closePreview();
    if (document.querySelector('dialog[open], .dialog-backdrop')) return;
    if (command.action === 'choose') {
      if (choices[command.index]) enterFolder(choices[command.index]);
      return;
    }
    setChoices([]);
    if (command.action === 'confirm') return confirm();
    if (command.action === 'confirmMove') return confirmMove();
    if (command.action === 'whatsapp') {
      if (!pending || !link) return setMessage('First ask to share a file or folder on WhatsApp.');
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    setPending(null);
    setMovePlan(null);
    setLink('');
    setMessage('');
    if (tasks.handleTask(command)) return;
    if (command.action === 'move') return planMove(command, request);
    tasks.clear();
    if (command.action === 'browser') {
      webUntil.current = Date.now() + 18000;
      setVisible(true);
      setDestination('https://www.google.com/');
      return setMessage('What should I open in this browser? Say search for solar energy, or open YouTube.');
    }
    if (command.action === 'openHere') {
      if (destination) return window.location.assign(destination);
      setVisible(true);
      return setMessage('Ask me to open a website first.');
    }
    if (command.action === 'launch') {
      setVisible(true);
      const tab = window.open('about:blank', '_blank');
      if (tab) {
        tab.opener = null;
        tab.location.replace(command.url);
        setMessage('Opening ' + new URL(command.url).hostname.replace(/^www\./, ''));
      } else {
        setDestination(command.url);
        setMessage('The browser blocked the new tab. Say Hey Drive, open here, or tap the link below.');
      }
      return;
    }
    if (command.action === 'cancel') return speak('Cancelled.');
    if (command.action === 'navigate') {
      speak('Opening ' + (command.path === '/drive' ? 'My Drive' : command.path.slice(1).replaceAll('-', ' ')));
      setVisible(false);
      return navigate(command.path);
    }
    if (command.action === 'search') {
      speak('Searching for ' + command.query);
      return navigate('/search?q=' + encodeURIComponent(command.query));
    }
    if (command.action === 'back') {
      speak('Going back.');
      return navigate(window.history.state?.idx > 0 ? -1 : '/drive');
    }
    setVisible(true);
    if (command.action === 'help') return setMessage('Try “Hey Drive, open folder Projects” or “Hey Drive, search for report”.');
    const view = drive.current;
    const matches = view ? matchItems(command, view.items, view.selected) : [];
    if (command.action === 'open' && !command.selected && command.type !== 'file' &&
      (!matches.length || (matches.length > 1 && matches.every(item => item.type === 'folder')))) {
      return findFolder(command.name, request);
    }
    if (!view) return setMessage('Open a Drive folder or file list first.');
    if (matches.length !== 1) {
      return setMessage(matches.length ? 'Multiple matches. Select one item and say “Hey Drive, open this”.'
        : 'Select one item or say its name as shown in this list.');
    }
    const item = matches[0];
    if (command.action === 'open') {
      speak('Opening ' + item.name);
      view.open(item);
      setVisible(false);
      return;
    }
    if (item.share) return setMessage('Only the owner can create a public link.');
    setPending({ ...item, recipient: command.recipient });
    speak('Check the selected ' + item.type + '. Anyone with this link can view it for 24 hours. Say Hey Drive, confirm share, or Hey Drive, cancel.');
  }

  useLayoutEffect(() => {
    handle.current = transcript => {
      if (!voiceVerified) {
        const result = verify(transcript);
        setVisible(true);
        setMessage(result.message);
        return;
      }
      const personalized = personalCommand(transcript, name);
      if (personalized) return run('Hey Drive ' + spokenRequest(personalized.replace(/^Hey Drive\s*/i, '')));
      if (visible) {
        const normalized = spokenRequest(transcript);
        const candidate = 'Hey Drive ' + normalized;
        const action = parseCommand(candidate)?.action;
        if (['folder', 'search', 'navigate', 'open', 'browser', 'launch', 'stop'].includes(action)) return run(candidate);
      }
      if (Date.now() < followUp.current) {
        followUp.current = 0;
        const next = 'Hey Drive ' + transcript;
        const command = parseCommand(next);
        // Sensitive actions still require the full wake phrase.
        if (['browser', 'launch', 'navigate', 'open', 'search', 'back', 'help', 'explainTools', 'stop', 'topic', 'cancel'].includes(command?.action)) return run(next);
        return setMessage('Please repeat that command starting with ' + name.split(' ')[0] + '.');
      }
    };
  });

  function togglePanel() {
    setMovePlan(null);
    webUntil.current = 0;
    setDestination('');
    if (visible) {
      tasks.clear();
      shareSequence.current++;
      lookup.current++;
      setChoices([]);
      setPending(null);
      setLink('');
      setMessage('');
    }
    setVisible(!visible);
  }

  return <>
    <div className="flex shrink-0 items-center rounded-xl border border-slate-200">
      <button type="button" className="icon-button" onClick={togglePanel} aria-expanded={visible} title="Hey Drive" aria-label="Drive voice assistant">
        <AudioLines size={17} />
      </button>
      {supported && <button type="button" className={'icon-button' + (enabled ? ' !bg-red-100 !text-red-700' : '')}
        onClick={enabled ? mute : unmute} title={enabled ? 'Mute Hey Drive' : 'Unmute Hey Drive and remember on this browser'}
        aria-label={enabled ? 'Mute Hey Drive' : 'Unmute Hey Drive'} aria-pressed={enabled}>
        {enabled ? <Mic size={17} /> : <MicOff size={17} />}
      </button>}
    </div>
    {visible && <section aria-label="Hey Drive" className="absolute right-2 top-full mt-2 max-h-[75dvh] w-[min(360px,calc(100vw-16px))] space-y-3 overflow-auto rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-800 shadow-xl sm:right-6">
      <div className="flex items-center gap-2">
        <Volume2 size={18} className="text-brand-600"/><strong>Hey Drive</strong>
        <button type="button" className="icon-button ml-auto" onClick={togglePanel} aria-label="Close assistant"><X size={16}/></button>
      </div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={welcome} onChange={event => {
        const enabled = event.target.checked;
        setWelcome(enabled);
        try { localStorage.setItem('drive-welcome', enabled ? 'on' : 'off'); } catch { /* Session only. */ }
        greeted.current = true;
        if (enabled) speak('Welcome, ' + name + '!', true);
        else silence();
      }}/> Speak my welcome</label>
      {supported ? <>
        {canSwitch && <label className="block text-xs">Speech recognition
          <select className="select-field mt-1 w-full" value={local ? 'local' : 'browser'} onChange={event => {
            mute();
            setMessage('');
            changeEngine(event.target.value === 'local');
          }}>
            <option value="browser">Browser speech</option>
            <option value="local">On-device English</option>
          </select>
        </label>}
        <p className="text-xs leading-5 text-slate-600">{local ? 'Audio is transcribed on this device. First use downloads a 41 MB English model.' : 'Your browser may process speech online.'} Say your name, {name.split(' ')[0]}, followed by your request.</p>
        <button type="button" className={enabled ? 'btn-danger w-full' : 'btn-primary w-full'} onClick={enabled ? mute : unmute}>
          {enabled ? <><MicOff size={16}/> {speaking ? 'Speaking · Mute' : listening ? 'Listening · Mute' : local ? 'Loading speech · Mute' : 'Starting · Mute'}</> : <><Mic size={16}/> Unmute</>}
        </button>
        {enabled && <p className="break-words rounded-lg bg-slate-50 p-2 text-xs">{heard ? 'Heard: ' + heard : listening ? 'Speak now' : 'Waiting for microphone…'}</p>}
      </> : <p>Voice input is unavailable here. Use Chrome or type below.</p>}
      <form className="flex items-center gap-1" onSubmit={event => {
        event.preventDefault();
        if (input.trim()) run(/^hey[\s,]+drive\b/i.test(input) ? input : 'Hey Drive ' + input);
        setInput('');
      }}>
        <input className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2" aria-label="Drive command" placeholder="Type a command" value={input} onChange={event => setInput(event.target.value)} />
        <button className="icon-button" disabled={busy || tasks.working} aria-label="Run command"><Send size={17}/></button>
      </form>
      {tasks.working && <p role="status">Working on your request…</p>}
      {tasks.draft && <div className="space-y-2 rounded-xl bg-blue-50 p-3 text-xs leading-5">
        <strong>Send this question to {tasks.draft.label}?</strong>
        <p className="break-words">{tasks.draft.question}</p>
        {tasks.draft.format && <p>Save the result as {tasks.draft.format === 'pdf' ? 'a PDF' : 'text'} in {tasks.draft.destination || (location.pathname.startsWith('/drive/folder/') ? 'this folder' : 'My Drive')}.</p>}
        <p>Say “Hey Drive, confirm request” or cancel.</p>
        <div className="flex gap-3">
          <button type="button" className="btn-primary" onClick={() => run('Hey Drive confirm request')}>Confirm request</button>
          <button type="button" onClick={() => run('Hey Drive cancel')}>Cancel</button>
        </div>
      </div>}
      {tasks.answer && <article className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs leading-5">
        <span className="text-brand-600">{tasks.answer.label}</span>
        <h3 className="break-words font-bold">{tasks.answer.title}</h3>
        <p className="max-h-44 overflow-auto whitespace-pre-wrap break-words">{tasks.answer.text}</p>
        {tasks.answer.source && <a className="block text-brand-600 underline" href={tasks.answer.source} target="_blank" rel="noreferrer">Read source</a>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={tasks.working} onClick={() => run('Hey Drive save as PDF')}>Save PDF</button>
          <button className="btn-secondary" disabled={tasks.working} onClick={() => run('Hey Drive save as text')}>Save text</button>
        </div>
      </article>}
      {movePlan && <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-xs">
        <button type="button" className="btn-primary" disabled={busy} onClick={confirmMove}>Confirm move</button>
        <button type="button" className="ml-2" disabled={busy} onClick={() => run('Hey Drive cancel')}>Cancel</button>
      </div>}
      {pending && !link && <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-xs leading-5" role="status">
        <p className="break-words">Anyone with the link can view <strong>{pending.name}</strong>{pending.type === 'folder' ? ' and its contents' : ''} for 24 hours.</p>
        {pending.recipient && <p>Choose <strong>{pending.recipient}</strong> yourself in WhatsApp.</p>}
        <p>Say “Hey Drive, confirm share” or “Hey Drive, cancel”.</p>
        <div className="flex gap-3"><button type="button" className="btn-primary" disabled={busy} onClick={confirm}>{busy ? 'Creating…' : 'Create link'}</button>
          <button type="button" disabled={busy} onClick={() => run('Hey Drive cancel')}>Cancel</button></div>
      </div>}
      {message && <p role="status" className="break-words text-xs leading-5">{message}</p>}
      {destination && <a href={destination} target="_blank" rel="noopener noreferrer" className="btn-primary w-full justify-center">Open {new URL(destination).hostname}</a>}
      {choices.map((path, index) => <button type="button" className="block w-full rounded-lg bg-slate-100 p-2 text-left text-xs" key={path.at(-1).id} onClick={() => enterFolder(path)}>
        {index + 1}. {path.map(entry => entry.name).join(' / ')}
      </button>)}
      {link && pending && <a href={link} target="_blank" rel="noopener noreferrer" className="btn-primary w-full">Open WhatsApp</a>}
    </section>}
  </>;
}
