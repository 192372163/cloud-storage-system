export function spokenRequest(input) {
  let text = input.trim().replace(/^please\s+/i, '');
  // Correct common recognition errors in command words, leaving item names intact.
  text = text.replace(/^(?:creat|creat[e]|create|make|add)\s+(?:a\s+)?(?:new\s+)?(?:folder|fold er|folda)\s+/i, 'create folder ');
  text = text.replace(/^(?:start|open|launch|begin)\s+(?:the\s+)?(?:screen\s*shar(?:e|ing)|scr(?:e|ee)n\s*shar(?:e|ing)|sharing (?:my |the )?screen)$/i, 'open screen share');
  const search = text.match(/^(?:where (?:is|are)|where can i find|find|locate|serch(?: for)?|saerch(?: for)?)\s+(?:(?:the|my)\s+)?(?:file\s+(?:called |named )?)?(.+?)[?!.]*$/i);
  if (search) return 'search for ' + search[1].trim();
  text = text.replace(/^search for (?:the |my )?file (?:called |named )?/i, 'search for ');
  return text;
}
