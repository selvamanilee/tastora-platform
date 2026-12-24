import type { DeliveryJob, GeoPoint, RestaurantOrder, Tracking } from '@tastora/types';
import { DispatchService } from '../src/delivery/dispatch.service';
import { north, type orderingTools } from './ordering-support';
import type { TestApp } from './support';

/** Makes delivery partners, and orders for them, in the app under test. */
export function deliveryTools(app: () => TestApp, tools: ReturnType<typeof orderingTools>) {
  let riders = 0;
  const dispatch = () => app().app.get(DispatchService).run();

  /** An approved partner, online at a place. */
  async function rider(at: GeoPoint = north(0.1), name = 'Kiran Shetty') {
    const n = riders++;
    const email = `rider-${n}@example.com`;
    const browser = app().client('delivery');
    const { user } = await browser.register(email, name);
    await app().giveRoles(user.id, ['delivery_partner']);
    await app().prisma.user.update({
      where: { id: user.id },
      data: { phone: `+9197${String(n).padStart(8, '0')}` },
    });
    const { id } = await app().prisma.deliveryPartner.create({
      data: {
        userId: user.id,
        status: 'approved',
        vehicle: 'motorbike',
        vehicleNumber: 'KA01AB1234',
        isOnline: true,
      },
    });
    await browser.login(email);
    const { send } = browser;
    const locate = (point: GeoPoint) => send('post', '/delivery/location', point).expect(204);
    await locate(at);
    const job = async (): Promise<DeliveryJob | null> =>
      (await send('get', '/delivery/jobs').expect(200)).body.job;
    const act = (action: string, id: string, body?: object) =>
      send('post', `/delivery/jobs/${id}/${action}`, body);
    return { ...browser, userId: user.id, partnerId: id, locate, job, act };
  }

  /** An order that the kitchen is making or has made. */
  async function cooked(
    { provider = 'cash', ready = true }: { provider?: 'cash' | 'razorpay'; ready?: boolean } = {},
    place?: Awaited<ReturnType<typeof tools.kitchen>>,
  ) {
    const kitchen = place ?? (await tools.kitchen());
    const asha = await tools.buyer(kitchen);
    if (provider === 'cash') await asha.pay('cash').expect(200);
    else await asha.verify(app().razorpay.pay(await asha.startOnline())).expect(200);
    const portal = await kitchen.portal();
    const path = `/restaurant/orders/${asha.order.id}`;
    await portal.send('post', `${path}/accept`, { prepMinutes: 10 }).expect(200);
    await portal.send('post', `${path}/status`, { status: 'preparing' }).expect(200);
    const markReady = () => portal.send('post', `${path}/status`, { status: 'ready' }).expect(200);
    if (ready) await markReady();
    return {
      place: kitchen,
      asha,
      portal,
      id: asha.order.id,
      markReady,
      stop: () => portal.send('post', `${path}/cancel`, { reason: 'sold_out' }).expect(200),
      atKitchen: async (): Promise<RestaurantOrder> => (await portal.send('get', path)).body,
      tracking: async (): Promise<Tracking> =>
        (await asha.send('get', `/orders/${asha.order.id}/tracking`).expect(200)).body,
    };
  }

  /** Offers the order and has it accepted. */
  async function accepted(who: Awaited<ReturnType<typeof rider>>): Promise<string> {
    await dispatch();
    const { id } = (await who.job())!;
    await who.act('accept', id).expect(200);
    return id;
  }

  async function collected(
    options: Parameters<typeof cooked>[0] = {},
    place?: Parameters<typeof cooked>[1],
  ) {
    const [kiran, order] = [await rider(), await cooked(options, place)];
    const jobId = await accepted(kiran);
    await kiran.act('pickup', jobId).expect(200);
    return { ...order, kiran, jobId, code: (await order.tracking()).code! };
  }

  return { dispatch, rider, cooked, accepted, collected };
}
