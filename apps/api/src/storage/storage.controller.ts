import {
  Controller,
  Get,
  Header,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { type CreateUploadInput, createUploadSchema, uploadTicketSchema } from '@tastora/schemas';
import type { UploadTicket } from '@tastora/types';
import { Auth, type Principal, Public, RequirePermission } from '../auth/access.decorators';
import { ApiException } from '../common/api-exception';
import { ApiContract, ValidBody } from '../common/zod';
import { StorageService } from './storage.service';
import { imageKey, UploadsService } from './uploads.service';

@ApiTags('Files')
@Controller()
export class StorageController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
  ) {}

  @Post('uploads')
  @RequirePermission('restaurant:manage', 'delivery:work')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get a link to upload one file to',
    description:
      'PUT the file to `url` within five minutes, with the same content type. Then send `uploadId` to the endpoint that uses it.',
  })
  @ApiContract({ body: createUploadSchema, response: uploadTicketSchema })
  start(
    @Auth() { user }: Principal,
    @ValidBody(createUploadSchema) input: CreateUploadInput,
  ): Promise<UploadTicket> {
    return this.uploads.start(user.id, input);
  }

  @Get('images/:id')
  @Public()
  // One page can show a hundred pictures, and a browser fetches each only once.
  @SkipThrottle()
  @Header('cache-control', 'public, max-age=31536000, immutable')
  @Header('cross-origin-resource-policy', 'cross-origin')
  @ApiOperation({ summary: 'A picture of a restaurant or food item' })
  @ApiProduces('image/webp')
  async image(@Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    const bytes = await this.storage.read(imageKey(id));
    if (!bytes) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Image not found.');
    return new StreamableFile(bytes, { type: 'image/webp' });
  }
}
