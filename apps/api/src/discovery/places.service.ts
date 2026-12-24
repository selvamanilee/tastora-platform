import { Injectable } from '@nestjs/common';
import type { NearestPlaceQuery } from '@tastora/schemas';
import type { Place } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { textMatches } from './service-area';

const MAX_RESULTS = 8;
/** About 55 km. Farther than that, no name would describe the location. */
const NEARBY_DEGREES = 0.5;

const FIELDS = Prisma.sql`name, pincode, district, state, latitude, longitude`;

@Injectable()
export class PlacesService {
  constructor(private readonly prisma: PrismaService) {}

  /** By the start of a PIN code, or by the name of an area or district. A whole PIN code gives every area in it. */
  async search(text: string): Promise<Place[]> {
    const digits = text.replace(/\s/g, '');
    if (/^\d+$/.test(digits)) {
      return this.prisma.$queryRaw<Place[]>`
        SELECT ${FIELDS} FROM places WHERE starts_with(pincode, ${digits})
        ORDER BY pincode, name LIMIT ${digits.length < 6 ? MAX_RESULTS : null}`;
    }
    if (!/\p{L}/u.test(text)) return [];
    const exact = await this.byName(text, false);
    return exact.length > 0 ? exact : this.byName(text, true);
  }

  async nearest({ latitude, longitude }: NearestPlaceQuery): Promise<Place> {
    const [place] = await this.prisma.$queryRaw<Place[]>`
      SELECT ${FIELDS} FROM places
      WHERE latitude BETWEEN ${latitude - NEARBY_DEGREES} AND ${latitude + NEARBY_DEGREES}
        AND longitude BETWEEN ${longitude - NEARBY_DEGREES} AND ${longitude + NEARBY_DEGREES}
      ORDER BY power(latitude - ${latitude}, 2)
        + power((longitude - ${longitude}) * cos(radians(${latitude})), 2)
      LIMIT 1`;
    if (!place) throw notFound('Place');
    return place;
  }

  private byName(text: string, lenient: boolean): Promise<Place[]> {
    const described = Prisma.sql`concat_ws(' ', name, district, state)`;
    // Each word counts, so that “indiranagar bengaluru” finds one of many Indiranagars.
    const words = lenient ? [text] : text.split(/[\s,]+/).filter(Boolean);
    const column = lenient ? Prisma.sql`name` : described;
    const conditions = words.map((word) => textMatches(column, word, lenient));
    return this.prisma.$queryRaw<Place[]>`
      SELECT ${FIELDS} FROM places
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY starts_with(lower(name), lower(${words[0] ?? text})) DESC,
        word_similarity(${text}, name) DESC, length(name), pincode
      LIMIT ${MAX_RESULTS}`;
  }
}
