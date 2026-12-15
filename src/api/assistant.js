import { api } from './client';

export async function callTool(name, args) {
  const { data } = await api.post('/mcp', {
    jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name, arguments: args }
  }, { headers: { Accept: 'application/json, text/event-stream' } });
  if (data.error) throw new Error('Could not run this command. Check the name and length of your request.');
  if (data.result.isError) throw new Error(data.result.content[0].text);
  return data.result.structuredContent;
}
