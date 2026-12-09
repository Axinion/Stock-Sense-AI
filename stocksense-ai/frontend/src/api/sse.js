/** Incremental SSE parser: CRLF, multi-line data and split UTF-8 handled by caller. */
export function parseSseBlocks(buffer, onEvent) {
  if (buffer.length > 131072) throw new Error('Stream event exceeds size limit')
  const blocks = buffer.split(/\r?\n\r?\n/)
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart()).join('\n')
    if (data) onEvent(JSON.parse(data))
  }
  return rest
}
