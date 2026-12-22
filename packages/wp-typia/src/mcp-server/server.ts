import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  createCliCommandError,
  serializeCliDiagnosticError,
} from '@wp-typia/project-tools/cli-diagnostics';
import packageJson from '../../package.json';
import { RunFailure } from './process';
import { tools } from './tools';
import { trustedRoot } from './workspace';

function result(
  payload: Record<string, unknown>,
  isError = false,
): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError,
  };
}

/** One local session. No HTTP listener, dynamic schema modules or arbitrary shell tools. */
export async function createMcpServer(folder: string) {
  const root = trustedRoot(folder);
  // Load the SDK only when serving. The Node CLI bundles local modules in
  // one file, so static npm imports here also affect --help and sync.
  const [
    { Server },
    { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError },
  ] = await Promise.all([
    import('@modelcontextprotocol/sdk/server/index.js'),
    import('@modelcontextprotocol/sdk/types.js'),
  ]);
  const server = new Server(
    { name: 'wp-typia', version: packageJson.version },
    {
      capabilities: { tools: {} },
      instructions: 'Work in the trusted project folder. Confirm saved-value changes and any sharing of plugin code with the owner. Run checks before packaging.',
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: tools.map(({ definition }) => definition),
  }));

  // Clients can send concurrent requests. Keep reads, edits, sync and package
  // builds ordered so no call observes a partially written project.
  let pending = Promise.resolve();
  server.setRequestHandler(CallToolRequestSchema, (
    { params },
    { signal, sendNotification },
  ) => {
    const selected = tools.find(
      ({ definition }) => definition.name === params.name,
    );
    if (!selected)
      throw new McpError(ErrorCode.InvalidParams, 'Unknown wp-typia tool.');
    // A cold compiler build can take longer than a client's default timeout.
    // Report elapsed seconds without inventing a completion percentage.
    const progressToken = params._meta?.progressToken;
    const received = performance.now();
    let running = false;
    const notify = () => {
      if (progressToken === undefined || signal.aborted) return;
      const progress = Math.floor((performance.now() - received) / 1000);
      const state = running ? 'Running' : 'Queued';
      void sendNotification({
        method: 'notifications/progress',
        params: { progressToken, progress, message: `${state} ${params.name} (${progress}s elapsed)` },
      }).catch(() => { /* The client may have disconnected. */ });
    };
    const timer = progressToken === undefined ? undefined : setInterval(notify, 15_000);
    const stop = () => clearInterval(timer);
    signal.addEventListener('abort', stop, { once: true });
    notify();
    const response = pending.then(async () => {
      try {
        signal.throwIfAborted();
        running = true;
        const data = await selected.call(params.arguments ?? {}, { root, signal });
        return result({ ok: true, data });
      } catch (error) {
        const failure = error instanceof RunFailure
          ? error.failure
          : serializeCliDiagnosticError(
              createCliCommandError({ command: 'mcp', error }),
            );
        return result({ ok: false, error: failure }, true);
      } finally {
        stop();
        signal.removeEventListener('abort', stop);
      }
    });
    pending = response.then(() => {}, () => {});
    return response;
  });

  return server;
}

export async function serveMcp(folder: string) {
  const server = await createMcpServer(folder);
  const { StdioServerTransport } = await import(
    '@modelcontextprotocol/sdk/server/stdio.js'
  );
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stdin.once('end', () => {
    void server.close();
  });
}
