// MCPサーバーの組み立て。標準入出力版（server.js）とCloudflare Workers版（worker/index.js）が同じものを使う
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { TOOLS, DATASET_IDS, INSTRUCTIONS, call } from './tools.js';

// ツールの引数の定義を、zodの型に変換する
const shape = input => Object.fromEntries(Object.entries(input).map(([k, a]) => {
  let t = a.type === 'dataset' ? z.enum(DATASET_IDS) : a.type === 'int' ? z.number().int().min(a.min ?? 1).max(a.max ?? 1000) : z.string();
  if (a.desc) t = t.describe(a.desc);
  return [k, a.optional ? t.optional() : t];
}));

export function build() {
  const server = new McpServer({ name: 'lod-mcp-jp', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  for (const t of TOOLS) {
    server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: shape(t.input), annotations: { readOnlyHint: true, openWorldHint: true } },
      async args => { const r = await call(t.name, args); return { content: [{ type: 'text', text: r.text }], isError: !r.ok }; });
  }
  return server;
}
