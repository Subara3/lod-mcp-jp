#!/usr/bin/env node
// MCPサーバー（標準入出力）。Claude DesktopやClaude Codeから起動して使う
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { build } from './mcp.js';

await build().connect(new StdioServerTransport());
