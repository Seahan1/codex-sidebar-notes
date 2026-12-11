import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const resourceUri = 'ui://codex-highlights/panel.html';
const dataDirectory = process.env.CODEX_HIGHLIGHTS_DATA_DIR ?? join(homedir(), '.codex-highlights');
const panelHtml = readFileSync(join(__dirname, 'panel.html'), 'utf8');
mkdirSync(dataDirectory, { recursive: true });
const database = new DatabaseSync(join(dataDirectory, 'highlights.sqlite'), { timeout: 5000 });
database.exec(`
  CREATE TABLE IF NOT EXISTS highlights (
    id INTEGER PRIMARY KEY,
    thread_id TEXT NOT NULL,
    text TEXT NOT NULL,
    color TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS highlights_thread ON highlights (thread_id, id);
  CREATE TABLE IF NOT EXISTS export_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    directory TEXT NOT NULL
  );
`);

const listHighlights = database.prepare(
  'SELECT id, text FROM highlights WHERE thread_id = ? ORDER BY id DESC',
);
const insertHighlight = database.prepare(
  "INSERT INTO highlights (thread_id, text, color) VALUES (?, ?, '')",
);
const updateHighlight = database.prepare(
  'UPDATE highlights SET text = ? WHERE thread_id = ? AND id = ?',
);
const readExportSettings = database.prepare('SELECT directory FROM export_settings WHERE id = 1');
const writeExportSettings = database.prepare(`
  INSERT INTO export_settings (id, directory) VALUES (1, ?)
  ON CONFLICT (id) DO UPDATE SET directory = excluded.directory
`);
const server = new McpServer({ name: 'codex-highlights', version: '0.1.0' });
const ui = { resourceUri, visibility: ['app'] };
const excerptText = z.string().refine((text) => text.trim().length > 0, 'Enter a note to save.');

function threadIdFrom(meta) {
  return z.string().min(1, 'This panel requires a conversation ID from Codex.').parse(meta?.threadId);
}

function configuredExportDirectory() {
  return readExportSettings.get()?.directory ?? null;
}

function panelResult(threadId) {
  return {
    content: [],
    structuredContent: {
      highlights: listHighlights.all(threadId),
      exportDirectory: configuredExportDirectory(),
    },
  };
}

registerAppResource(server, 'Sidebar Notes Panel', resourceUri, { mimeType: RESOURCE_MIME_TYPE }, () => ({
  contents: [{ uri: resourceUri, mimeType: RESOURCE_MIME_TYPE, text: panelHtml }],
}));

registerAppTool(server, 'open_highlights', {
  title: 'Sidebar Notes',
  description: 'View notes for the current conversation.',
  inputSchema: z.object({}),
  annotations: { readOnlyHint: true },
  _meta: { ui, 'openai/ui': { entrypoints: [{ type: 'thread' }] } },
}, (_args, extra) => panelResult(threadIdFrom(extra._meta)));

registerAppTool(server, 'save_highlight', {
  description: 'Save a note to the current conversation.',
  inputSchema: z.object({ text: excerptText }),
  annotations: { destructiveHint: false, openWorldHint: false },
  _meta: { ui },
}, ({ text }, extra) => {
  const threadId = threadIdFrom(extra._meta);
  insertHighlight.run(threadId, text);
  return panelResult(threadId);
});

registerAppTool(server, 'update_highlight', {
  description: 'Edit a saved note in the current conversation.',
  inputSchema: z.object({ id: z.number().int().positive(), text: excerptText }),
  annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
  _meta: { ui },
}, ({ id, text }, extra) => {
  const threadId = threadIdFrom(extra._meta);
  const { changes } = updateHighlight.run(text, threadId, id);
  if (changes === 0) throw new Error('No matching note in this conversation.');
  return panelResult(threadId);
});

registerAppTool(server, 'set_export_directory', {
  description: 'Set the local folder for exported notes.',
  inputSchema: z.object({
    directory: z.string().refine(isAbsolute, 'Enter an absolute folder path.'),
  }),
  annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  _meta: { ui },
}, ({ directory }) => {
  mkdirSync(directory, { recursive: true });
  writeExportSettings.run(directory);
  return { content: [], structuredContent: { exportDirectory: directory } };
});

registerAppTool(server, 'export_highlights', {
  description: 'Export notes from the current conversation to a local .md file.',
  inputSchema: z.object({}),
  annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
  _meta: { ui },
}, (_args, extra) => {
  const threadId = threadIdFrom(extra._meta);
  const exportDirectory = configuredExportDirectory();
  if (exportDirectory === null) {
    return { content: [], structuredContent: { path: null, exportDirectory } };
  }
  const highlights = listHighlights.all(threadId);
  const fileKey = Buffer.from(threadId).toString('base64url');
  const path = join(exportDirectory, `高亮摘录 ${fileKey}.md`);
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  const markdown = highlights.map(({ text }) => text).join('\n\n');
  try {
    writeFileSync(temporaryPath, markdown, { encoding: 'utf8', flag: 'wx' });
    renameSync(temporaryPath, path);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
  return { content: [], structuredContent: { path, exportDirectory } };
});

server.connect(new StdioServerTransport()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
