import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { createFreeField } from '@freefield/core';

import { TOOL_CATALOGUE, registerTools } from './tools.js';

export function resolveDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.FREEFIELD_DATA_DIR;
  if (configured !== undefined && configured.trim().length > 0) {
    return configured;
  }
  return join(homedir(), '.freefield');
}

function packageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function helpText(version: string, dataDir: string): string {
  const lines = [
    `freefield-mcp ${version} - FreeField studio over the Model Context Protocol`,
    '',
    'Usage: freefield-mcp [options]',
    '',
    'Options:',
    '  --help     Show this text and exit',
    '  --version  Print the version and exit',
    '',
    'Environment:',
    `  FREEFIELD_DATA_DIR  Data directory (default ${dataDir})`,
    '',
    'Tools:',
    ...TOOL_CATALOGUE.map((tool) => `  ${tool.name.padEnd(22)}${tool.description}`),
    '',
    'The server speaks MCP over stdio. Stdout carries the protocol only.',
  ];
  return lines.join('\n');
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const dataDir = resolveDataDir();

  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(`${helpText(packageVersion(), dataDir)}\n`);
    return;
  }

  if (argv.includes('--version') || argv.includes('-V')) {
    process.stdout.write(`${packageVersion()}\n`);
    return;
  }

  const api = await createFreeField({ dataDir });
  const server = new McpServer(
    { name: 'freefield', version: packageVersion() },
    { capabilities: { tools: {} } },
  );

  registerTools(server, api);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write(
    `freefield-mcp ${packageVersion()} ready on stdio (data dir ${dataDir}, ${TOOL_CATALOGUE.length} tools)\n`,
  );
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (invokedDirectly) {
  main().catch((cause: unknown) => {
    process.stderr.write(
      `freefield-mcp failed to start: ${cause instanceof Error ? cause.message : String(cause)}\n`,
    );
    process.exit(1);
  });
}
