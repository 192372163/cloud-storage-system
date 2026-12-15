export function taskCommand(text) {
  const launch = text.match(/^(?:open|go to|launch) (chat\s*gpt|claude)$/i);
  if (launch) return { action: 'launch', url: /claude/i.test(launch[1]) ? 'https://claude.ai/' : 'https://chatgpt.com/' };
  const contents = text.match(/^(?:list|show|what is|what's) (?:the )?(?:files |contents )?(?:in|inside|of) (?:the )?(?:folder )?(.+)$/i);
  if (contents) {
    if (/^(?:this |that |selected )?(file|pdf|document)$/i.test(contents[1])) return { action: 'document', target: 'this file' };
    return { action: 'contents', target: contents[1] };
  }
  const folder = text.match(/^(?:create|make|add)(?: a)?(?: new)? folder (?:called |named )?(.+)$/i);
  if (folder) return { action: 'folder', name: folder[1].trim() };
  const save = text.match(/^save(?: (?:this|it|that|the answer))?(?: as)? (?:a )?(pdf|note|text(?: file)?)(?: (?:in|to) (?:folder )?(.+))?$/i);
  if (save) return { action: 'save', format: save[1].toLowerCase() === 'pdf' ? 'pdf' : 'txt', destination: save[2] };
  const note = text.match(/^(?:write|take|save|create)(?: a)? note(?: saying| that says)?[:\s]+(.+)$/i);
  if (note) return { action: 'note', text: note[1] };
  const summary = text.match(/^(?:summari[sz]e|read|give me a summary of) (?:the )?(.+)$/i);
  if (summary) return { action: 'document', target: summary[1] };
  const askFile = text.match(/^ask (?:the )?(?:file|pdf|document) (.+?) (?:about|for) (.+)$/i)
    || text.match(/^what does (.+?) say about (.+)$/i);
  if (askFile) return { action: 'document', target: askFile[1], question: askFile[2] };

  const ai = text.match(/^(?:ask |use |go to )?(chat\s*gpt|openai|claude|wikipedia)[,: ]+(?:to |and )?(.+)$/i);
  const provider = ai ? (/claude/i.test(ai[1]) ? 'claude' : /wikipedia/i.test(ai[1]) ? 'wikipedia' : 'openai') : 'wikipedia';
  const fullRequest = ai ? ai[2] : text;
  const suffix = fullRequest.match(/\s+and save(?: it| this| the answer)? as (?:a )?(pdf|text|note)(?: (?:in|to) (?:the )?folder (.+))?$/i);
  const request = suffix ? fullRequest.slice(0, suffix.index) : fullRequest;
  const pdf = request.match(/^(?:create|write|make|generate|save)(?: me)?(?: a)? pdf (?:about|on|for) (.+?)(?: (?:in|to) (?:the )?folder (.+))?$/i);
  if (pdf) return { action: 'topic', provider, question: pdf[1], format: 'pdf', destination: pdf[2] };
  const topic = request.match(/^(?:look up|tell me about|explain|what is|what are|who is|research) (.+)$/i);
  if (ai || topic) return {
    action: 'topic', provider, question: ai && provider !== 'wikipedia' ? request : topic?.[1] || request,
    format: suffix ? (suffix[1].toLowerCase() === 'pdf' ? 'pdf' : 'txt') : undefined, destination: suffix?.[2]
  };
  return null;
}
