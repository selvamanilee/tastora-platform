import { Inject, Injectable } from '@nestjs/common';
import { channelsIn } from '@tastora/messaging';
import type { ContactSettingsInput, PushDeviceInput } from '@tastora/schemas';
import type { ContactSettings } from '@tastora/types';
import type { Principal } from '../auth/access.decorators';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';

const DEVICES_KEPT = 10;

/** How people want to hear from Tastora when the app is closed. */
@Injectable()
export class ContactService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
  ) {}

  async get(userId: string): Promise<ContactSettings> {
    const { email, emailConfirmedAt, phone, wantsEmail, wantsSms } =
      await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      email: email ? { address: email, isConfirmed: !!emailConfirmedAt, isOn: wantsEmail } : null,
      sms: phone ? { phone, isOn: wantsSms } : null,
      available: channelsIn(this.env),
      pushKey: this.env.WEB_PUSH_PUBLIC_KEY ?? null,
    };
  }

  async update(userId: string, { email, sms }: ContactSettingsInput): Promise<ContactSettings> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { wantsEmail: email, wantsSms: sms },
    });
    return this.get(userId);
  }

  /**
   * A browser has one address for each app, whoever is signed in. So the last person to ask for it
   * gets it, and the one before stops hearing there.
   */
  async addDevice({ user, sessionId }: Principal, device: PushDeviceInput): Promise<void> {
    const { endpoint, keys } = device;
    const data = { userId: user.id, sessionId, ...keys };
    await this.prisma.$transaction(async (tx) => {
      await tx.pushDevice.upsert({
        where: { endpoint },
        create: { endpoint, ...data },
        update: data,
      });
      const old = await tx.pushDevice.findMany({
        where: { userId: user.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: DEVICES_KEPT,
      });
      await tx.pushDevice.deleteMany({ where: { id: { in: old.map(({ id }) => id) } } });
    });
  }

  async removeDevice(userId: string, endpoint: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { userId, endpoint } });
  }
}
