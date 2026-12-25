import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { loadRootEnvFile } from '@tastora/config';
import { type FoodType, PrismaClient, type RoleName } from '../generated/prisma/client';

/**
 * Fills a test site with one account per app and a restaurant that is always open. Never use it on a
 * site with real customers. Everyone signs in with DEMO_PASSWORD. Safe to run again: it only adds
 * what is missing, and sets the password.
 */
const SLOW_CONNECTION = { maxWait: 10_000, timeout: 120_000 };
const ALWAYS = Array.from({ length: 7 }, (_, day) => ({ day, opensAt: 0, closesAt: 1440 }));

const BRANCHES = [
  ['MG Road', 'Bengaluru', 'Karnataka', '560001', 12.9756, 77.6068],
  ['T. Nagar', 'Chennai', 'Tamil Nadu', '600017', 13.0418, 80.2341],
  ['Gandhipuram', 'Coimbatore', 'Tamil Nadu', '641012', 11.0183, 76.9658],
  ['Connaught Place', 'New Delhi', 'Delhi', '110001', 28.6315, 77.2167],
  ['Abids', 'Hyderabad', 'Telangana', '500001', 17.3924, 78.4748],
  ['Park Street', 'Kolkata', 'West Bengal', '700016', 22.5535, 88.3524],
  ['Dadar', 'Mumbai', 'Maharashtra', '400014', 19.0178, 72.8478],
  ['Shivajinagar', 'Pune', 'Maharashtra', '411005', 18.5308, 73.8475],
] as const;

type Dish = [name: string, foodType: FoodType, rupees: number, description: string];
const MENU: Record<string, Dish[]> = {
  Biryani: [
    ['Chicken biryani', 'non_veg', 220, 'Basmati rice, slow-cooked chicken and fried onions'],
    ['Vegetable biryani', 'veg', 170, 'Seasonal vegetables, mint and saffron rice'],
    ['Egg biryani', 'egg', 180, 'Two boiled eggs in spiced rice'],
  ],
  'South Indian': [
    ['Masala dosa', 'veg', 90, 'Crisp dosa with potato filling, chutney and sambar'],
    ['Idli, two pieces', 'veg', 50, 'Steamed rice cakes with chutney and sambar'],
    ['Filter coffee', 'veg', 35, 'Strong, milky and hot'],
  ],
  'North Indian': [
    ['Paneer butter masala', 'veg', 210, 'Paneer in tomato and cashew gravy'],
    ['Butter naan', 'veg', 45, 'Baked in the tandoor'],
  ],
};

async function main(): Promise<void> {
  loadRootEnvFile();
  const { DATABASE_URL, DEMO_PASSWORD } = process.env;
  if (!DATABASE_URL) throw new Error('Set DATABASE_URL.');
  if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 12) {
    throw new Error('Set DEMO_PASSWORD to at least 12 characters.');
  }
  const passwordHash = await hash(DEMO_PASSWORD, {
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });

  /** `.test` addresses belong to nobody, so no message can reach a stranger. */
  const account = async (app: string, name: string, phone: string, roles: RoleName[]) => {
    const email = `${app}@tastora.test`;
    const { id } = await prisma.user.upsert({
      where: { email },
      update: { passwordHash },
      create: { email, name, phone, passwordHash, wantsEmail: false, wantsSms: false },
    });
    const rows = await prisma.role.findMany({ where: { name: { in: roles } } });
    await prisma.userRole.createMany({
      data: rows.map((role) => ({ userId: id, roleId: role.id })),
      skipDuplicates: true,
    });
    return id;
  };

  try {
    await account('customer', 'Test Customer', '+916000000001', ['customer']);
    await account('admin', 'Test Admin', '+916000000004', ['customer', 'admin']);
    const ownerId = await account('partner', 'Test Owner', '+916000000002', [
      'customer',
      'restaurant_owner',
    ]);
    const riderId = await account('delivery', 'Test Rider', '+916000000003', [
      'customer',
      'delivery_partner',
    ]);
    await prisma.deliveryPartner.upsert({
      where: { userId: riderId },
      update: {},
      create: { userId: riderId, status: 'approved', vehicle: 'bicycle' },
    });

    if (!(await prisma.restaurant.findUnique({ where: { ownerId } }))) {
      const cuisines = await prisma.cuisine.findMany({
        where: { slug: { in: ['biryani', 'south-indian', 'north-indian'] } },
      });
      await prisma.$transaction(async (tx) => {
        const { id: restaurantId } = await tx.restaurant.create({
          data: {
            ownerId,
            name: 'Tastora Test Kitchen',
            slug: 'tastora-test-kitchen',
            description: 'A sample restaurant for trying Tastora. Nothing is really cooked.',
            status: 'approved',
            fssaiNumber: '00000000000000',
            cuisines: { create: cuisines.map(({ id }) => ({ cuisineId: id })) },
            branches: {
              create: BRANCHES.map(([name, city, state, pincode, latitude, longitude]) => ({
                name,
                phone: '+916000000002',
                addressLine: name,
                city,
                state,
                pincode,
                latitude,
                longitude,
                deliveryRadiusMeters: 15_000,
                packagingFeePaise: 1000,
                hours: { create: ALWAYS },
              })),
            },
          },
        });
        for (const [name, dishes] of Object.entries(MENU)) {
          await tx.menuCategory.create({
            data: {
              restaurantId,
              name,
              items: {
                create: dishes.map(([dish, foodType, rupees, description]) => ({
                  restaurantId,
                  name: dish,
                  foodType,
                  description,
                  pricePaise: rupees * 100,
                })),
              },
            },
          });
        }
        // Builds run far from the database, and each row is a round trip.
      }, SLOW_CONNECTION);
    }
    console.log('The test accounts and the test restaurant are ready.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
