/** Reads the API's own description, so that tests over every endpoint cover new ones by themselves. */

interface JsonSchema {
  type?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: unknown[];
  const?: unknown;
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  minimum?: number;
  minItems?: number;
  minLength?: number;
  format?: string;
  pattern?: string;
  default?: unknown;
}
interface Operation {
  parameters?: { name: string; in: string; schema?: JsonSchema }[];
  requestBody?: { content?: Record<string, { schema: JsonSchema }> };
}
export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
export interface Endpoint {
  /** Such as `get /orders/{id}`. */
  name: string;
  method: Method;
  path: string;
  query: string[];
  body?: JsonSchema;
}

export function endpointsOf(document: { paths: Record<string, object> }): Endpoint[] {
  return Object.entries(document.paths).flatMap(([fullPath, methods]) => {
    const path = fullPath.replace('/api/v1', '');
    return Object.entries(methods as Record<Method, Operation>).map(([method, operation]) => ({
      name: `${method} ${path}`,
      method: method as Method,
      path,
      query: (operation.parameters ?? []).filter((p) => p.in === 'query').map((p) => p.name),
      body: Object.values(operation.requestBody?.content ?? {})[0]?.schema,
    }));
  });
}

/** A body of the right shape, with one text of the caller's choice wherever text is free. */
export function bodyFor(schema: JsonSchema, text: string): unknown {
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  const option = schema.oneOf?.[0] ?? schema.anyOf?.[0];
  if (option) return bodyFor(option, text);
  switch (schema.type) {
    case 'object':
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([key, value]) => [key, bodyFor(value, text)]),
      );
    case 'array':
      return [bodyFor(schema.items ?? {}, text)];
    case 'integer':
    case 'number':
      return Math.max(schema.minimum ?? 1, 1);
    case 'boolean':
      return true;
    default:
      return sample(schema, text);
  }
}

function sample({ format, pattern, minLength = 0 }: JsonSchema, text: string): string {
  if (format === 'uuid') return '3f0c0e9e-7d56-4c39-9a53-0a4d9a1f0c11';
  if (format === 'email') return 'someone@example.com';
  if (format === 'date') return '2026-01-05';
  if (format === 'date-time') return '2026-01-05T10:00:00.000Z';
  if (format === 'uri') return 'https://example.com/';
  if (pattern && !new RegExp(pattern, 'u').test(text)) {
    const fits = ['560038', '9876543210', '+919876543210', '123456', '12345678901234', 'SAVE50'];
    return fits.find((value) => new RegExp(pattern, 'u').test(value)) ?? text;
  }
  return text.padEnd(minLength, 'x');
}
