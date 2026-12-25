import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  type PipeTransform,
} from '@nestjs/common';
import { ApiBody, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { ApiException } from './api-exception';
import { checkStorable } from './storable-text.pipe';

type OpenApiSchema = Extract<Parameters<typeof ApiBody>[0], { schema: unknown }>['schema'];

const toOpenApi = (schema: z.ZodType, io: 'input' | 'output') =>
  z.toJSONSchema(schema, { target: 'openapi-3.0', io, unrepresentable: 'any' }) as OpenApiSchema;

class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown): T {
    checkStorable(value);
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'INVALID_INPUT',
      'Some fields need attention.',
      result.error.issues.map((i) =>
        i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message,
      ),
    );
  }
}

const RawBody = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<Request>().body ?? {},
);
const RawQuery = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<Request>().query,
);

/** The request body, checked against a schema from `@tastora/schemas`. */
export const ValidBody = <T>(schema: z.ZodType<T>) => RawBody(new ZodPipe(schema));
export const ValidQuery = <T>(schema: z.ZodType<T>) => RawQuery(new ZodPipe(schema));

function toQueryParameters(query: z.ZodType) {
  const { properties = {}, required = [] } = toOpenApi(query, 'input') as {
    properties?: Record<string, OpenApiSchema>;
    required?: string[];
  };
  return Object.entries(properties).map(([name, schema]) =>
    ApiQuery({ name, schema, required: required.includes(name) }),
  );
}

/** Documents an endpoint from the same schemas that validate it. */
export function ApiContract({
  body,
  query,
  response,
}: {
  body?: z.ZodType;
  query?: z.ZodType;
  response?: z.ZodType;
}) {
  return applyDecorators(
    ...(query ? toQueryParameters(query) : []),
    ...(body ? [ApiBody({ schema: toOpenApi(body, 'input') })] : []),
    ...(response
      ? [ApiResponse({ status: '2XX', schema: toOpenApi(response, 'output'), description: '' })]
      : []),
  );
}
