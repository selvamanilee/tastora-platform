import { PrismaPg } from '@prisma/adapter-pg';
import { loadRootEnvFile } from '@tastora/config';
import { emailSchema } from '@tastora/schemas';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Makes an existing account an administrator. This is how the first one is created: it needs
 * access to the database, so there is no default password to forget about.
 */
async function main(): Promise<void> {
  loadRootEnvFile();
  const email = emailSchema.safeParse(process.argv[2] ?? '');
  if (!email.success) throw new Error('Usage: admin:grant <email of an existing account>');
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL.');

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email: email.data } });
      if (!user) throw new Error(`No account uses ${email.data}. Register it first.`);
      const role = await tx.role.findUniqueOrThrow({ where: { name: 'admin' } });
      const key = { userId: user.id, roleId: role.id };
      if (await tx.userRole.findUnique({ where: { userId_roleId: key } })) return;
      await tx.userRole.create({ data: key });
      await tx.auditLog.create({
        data: {
          action: 'user.admin_granted_by_operator',
          entityType: 'user',
          entityId: user.id,
          details: {},
        },
      });
    });
    console.log(`${email.data} is an administrator.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
