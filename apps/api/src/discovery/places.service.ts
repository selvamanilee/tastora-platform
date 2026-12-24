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

  /** By the start of a PIN code, or by the name of an area or district. */
  async search(text: string): Promise<Place[]> {
    const digits = text.replace(/\s/g, '');
    if (/^\d+$/.test(digits)) {
      return this.prisma.$queryRaw<Place[]>`
        SELECT ${FIELDS} FROM places WHERE starts_with(pincode, ${digits})
        ORDER BY pincode, name LIMIT ${MAX_RESULTS}`;
    }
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
    const name = Prisma.sql`name`;
    // Someone who types a city wants that city's main areas; the name itself comes first.
    return this.prisma.$queryRaw<Place[]>`
      SELECT ${FIELDS} FROM places
      WHERE ${textMatches(name, text, lenient)} OR ${textMatches(Prisma.sql`district`, text, lenient)}
      ORDER BY starts_with(lower(name), lower(${text})) DESC,
        word_similarity(${text}, name) DESC, length(name), pincode
      LIMIT ${MAX_RESULTS}`;
  }
}
