import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  computeEkoMonitorUntil,
  buildEkoHotelsBoxOfficeSnapshot,
  syncEkoHotelsTicketingBoxOffice,
} from './theatre_service';

describe('Eko Hotels ticketing monitoring', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes monitoring cutoff as one day after the last show', () => {
    expect(computeEkoMonitorUntil('2026-12-22', '2026-12-29')).toBe('2026-12-30');
    expect(computeEkoMonitorUntil('2026-12-31', '2026-12-31')).toBe('2027-01-01');
    expect(computeEkoMonitorUntil('2026-12-22', null)).toBe('2026-12-23');
    expect(computeEkoMonitorUntil(null, null)).toBeNull();
  });

  it('builds snapshot metrics and deduplicates same-day sales_history entries', () => {
    const snap = buildEkoHotelsBoxOfficeSnapshot({
      eventId: '6ace1703c60d323a51f2e007',
      sessions: [
        { id: 's1', session_date: '2026-12-22', session_time: '19:00', capacity: 1000 },
        { id: 's2', session_date: '2026-12-29', session_time: '19:00', capacity: 1000 },
      ],
      categories: [
        { id: 'c1', name: 'Regular', price: 50000, quantity_total: 1000, quantity_sold: 14 },
        { id: 'c2', name: 'VIP', price: 100000, quantity_total: 100, quantity_sold: 2 },
      ],
      existingMetrics: {
        sales_history: [
          { date: '2026-12-01', tickets_sold: 8, gross_ngn: 400000 },
          { date: '2026-12-02', tickets_sold: 10, gross_ngn: 500000 },
        ],
      },
      monitorUntil: '2026-12-30',
      now: new Date('2026-12-02T18:00:00.000Z'),
    });

    expect(snap.ticketsSold).toBe(16);
    expect(snap.grossDomesticNgn).toBe(900000);
    expect(snap.boxOfficeMetrics.monitor_until).toBe('2026-12-30');
    expect(snap.boxOfficeMetrics.tier_breakdown).toEqual([
      { type: 'Regular', priceNgn: 50000, sold: 14, total: 1000, remaining: 986, grossNgn: 700000 },
      { type: 'VIP', priceNgn: 100000, sold: 2, total: 100, remaining: 98, grossNgn: 200000 },
    ]);
    expect(snap.boxOfficeMetrics.sales_history).toEqual([
      { date: '2026-12-01', tickets_sold: 8, gross_ngn: 400000 },
      { date: '2026-12-02', tickets_sold: 16, gross_ngn: 900000 },
    ]);
  });

  it('syncs on the day after the last show and closes monitoring afterward', async () => {
    const playRow = {
      id: 'play-1',
      title: 'Zahara: The Big Theatrical',
      slug: 'zahara-the-big-theatrical',
      source_url: 'https://tickets.ekohotels.com/events/6ace1703c60d323a51f2e007',
      run_start_date: '2026-12-22',
      run_end_date: '2026-12-29',
      year: 2026,
      status: 'archived',
      box_office_domestic: 500000,
      box_office_tickets_sold: 10,
      box_office_metrics: {},
    };

    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const updateFn = vi.fn().mockReturnValue({ eq: updateEq });
    const ilikeFn = vi.fn().mockResolvedValue({ data: [playRow], error: null });
    const selectFn = vi.fn().mockReturnValue({ ilike: ilikeFn });
    const mockClient = {
      from: vi.fn().mockReturnValue({
        select: selectFn,
        update: updateFn,
      }),
    } as any;

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('/entities/Event?')) {
        return new Response(
          JSON.stringify([{ id: '6ace1703c60d323a51f2e007', start_date: '2026-12-22', end_date: '2026-12-29' }]),
          { status: 200 }
        );
      }
      if (url.includes('/entities/EventSession?')) {
        return new Response(
          JSON.stringify([{ id: 's1', session_date: '2026-12-29', session_time: '19:00', capacity: 1000 }]),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify([{ id: 'c1', name: 'Regular', price: 50000, quantity_total: 1000, quantity_sold: 25 }]),
        { status: 200 }
      );
    });

    // Day after last show (2026-12-30): still monitored
    const activeRes = await syncEkoHotelsTicketingBoxOffice({
      client: mockClient,
      refDate: new Date('2026-12-30T05:00:00.000Z'),
    });
    expect(activeRes.synced).toBe(1);
    expect(activeRes.results[0]).toMatchObject({
      slug: 'zahara-the-big-theatrical',
      tickets_sold: 25,
      gross: 1250000,
      monitor_until: '2026-12-30',
      action: 'synced',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Two days after last show (2026-12-31): monitoring window closed, no API fetch
    fetchMock.mockClear();
    const closedRes = await syncEkoHotelsTicketingBoxOffice({
      client: mockClient,
      refDate: new Date('2026-12-31T05:00:00.000Z'),
    });
    expect(closedRes.synced).toBe(0);
    expect(closedRes.skipped).toBe(1);
    expect(closedRes.results[0]).toMatchObject({
      slug: 'zahara-the-big-theatrical',
      monitor_until: '2026-12-30',
      action: 'window_closed',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
