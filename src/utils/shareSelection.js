// Preserve successful invitations if a later item fails or is rate limited.
export async function shareSelection(items, email, permission, send, progress) {
  const results = [];
  for (const item of items) {
    try {
      const result = await send(item.type, item.id, email, permission);
      results.push({ item, result });
    } catch (error) {
      results.push({ item, error });
      if (error.response?.status === 429) {
        for (const skipped of items.slice(results.length)) results.push({ item: skipped, skipped: true });
        break;
      }
    }
    progress?.(results.length);
  }
  return results;
}
