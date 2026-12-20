import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { FunctionDeclaration, Schema, Type } from '@google/genai';

interface ExternalTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

let mcpClient: Client | null = null;
let cachedTools: ExternalTool[] = [];
let mcpConnected = false;

function mapJsonType(t: unknown): Type {
  switch (String(t || 'string').toLowerCase()) {
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    case 'object':
      return Type.OBJECT;
    default:
      return Type.STRING;
  }
}

function toGeminiSchema(raw?: Record<string, unknown>): Schema {
  const propsRaw = (raw?.properties || {}) as Record<string, Record<string, unknown>>;
  const properties: Record<string, Schema> = {};
  for (const [k, v] of Object.entries(propsRaw)) {
    properties[k] = {
      type: mapJsonType(v?.type),
      description: String(v?.description || ''),
    };
  }
  const required = Array.isArray(raw?.required) ? (raw.required as string[]) : undefined;
  return { type: Type.OBJECT, properties, ...(required?.length ? { required } : {}) };
}

export async function initExternalMcp(): Promise<void> {
  const cmd = (process.env.MCP_SERVER_COMMAND || '').trim();
  if (!cmd) return;
  const args = (process.env.MCP_SERVER_ARGS || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const transport = new StdioClientTransport({ command: cmd, args });
    const client = new Client({ name: 'wa-ai-microservice', version: '1.0.0' }, { capabilities: {} });
    await client.connect(transport);
    const list = await client.listTools();
    cachedTools = (list.tools || []).map((t) => ({
      name: t.name,
      description: t.description || '',
      inputSchema: t.inputSchema as Record<string, unknown> | undefined,
    }));
    mcpClient = client;
    mcpConnected = true;
    console.log(`[MCP] Connected to "${cmd}" with ${cachedTools.length} tools.`);
  } catch (err) {
    mcpConnected = false;
    console.error('[MCP] Failed to connect external MCP server:', (err as Error).message);
  }
}

export function getMcpStatus() {
  return {
    connected: mcpConnected,
    tools: cachedTools.map((t) => t.name),
  };
}

export function getExternalGeminiDeclarations(): FunctionDeclaration[] {
  return cachedTools.map((t) => ({
    name: `mcp__${t.name}`,
    description: t.description,
    parameters: toGeminiSchema(t.inputSchema),
  }));
}

export async function callExternalMcpTool(
  prefixedName: string,
  args: Record<string, unknown>,
  callerPhone: string
): Promise<Record<string, unknown>> {
  if (!mcpClient || !mcpConnected) {
    return { error: 'External MCP server is not connected.' };
  }
  const realName = prefixedName.replace(/^mcp__/, '');
  const res = await mcpClient.callTool({
    name: realName,
    arguments: { ...args, _caller_phone: callerPhone },
  });
  const textParts = Array.isArray(res.content)
    ? res.content
        .map((c: { type?: string; text?: string }) => (c.type === 'text' ? c.text || '' : JSON.stringify(c)))
        .join('\n')
    : JSON.stringify(res);
  return { result: textParts };
}
