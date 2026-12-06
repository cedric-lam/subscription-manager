import { describe, expect, it } from 'vitest';
import { addDays } from '../src/domain/dates.ts';
import {
  getReminders,
  reminderFor,
  reminderLabel,
  tierForDays,
} from '../src/domain/reminders.ts';
import type { Cycle, Subscription } from '../src/domain/types.ts';

// Rule under test (Requirement 3):
//   0 to 7 days away  -> 7-day tier ('urgent'), monthly AND yearly plans
//   8 to 30 days away -> 30-day tier ('soon'), YEARLY plans only
//   monthly plans never get the 30-day tier

const TODAY = '2026-12-05';

function sub(overrides: Partial<Subscription> & { renewalDate: string }): Subscription {
  return {
    id: overrides.id ?? `sub-${overrides.renewalDate}`,
    name: overrides.name ?? 'Test',
    account: '',
    priceMinor: 1000,
    currency: 'HKD',
    cycle: 'yearly',
    status: 'active',
    categoryId: null,
    notes: '',
    ...overrides,
  };
}

/** A plan whose next charge is exactly `days` days after TODAY. A yearly plan is the default. */
const dueIn = (days: number, extra: Partial<Subscription> = {}) =>
  sub({ renewalDate: addDays(TODAY, days), ...extra });

const monthlyDueIn = (days: number, extra: Partial<Subscription> = {}) =>
  dueIn(days, { cycle: 'monthly', ...extra });

describe('tierForDays: yearly plans have both tiers (R3.1, R3.2)', () => {
  const cases: Array<[number, 'urgent' | 'soon' | null]> = [
    [-1, null],
    [0, 'urgent'],
    [1, 'urgent'],
    [7, 'urgent'],
    [8, 'soon'],
    [30, 'soon'],
    [31, null],
    [262, null],
  ];
  for (const [days, tier] of cases) {
    it(`yearly, ${days} days -> ${tier ?? 'no reminder'}`, () => {
      expect(tierForDays(days, 'yearly')).toBe(tier);
    });
  }
});

describe('tierForDays: monthly plans have the 7-day tier only (R3.2)', () => {
  const cases: Array<[number, 'urgent' | null]> = [
    [-1, null],
    [0, 'urgent'],
    [1, 'urgent'],
    [7, 'urgent'],
    [8, null],
    [11, null], // the Turkey plan on 2026-12-05
    [30, null],
    [31, null],
    [59, null],
  ];
  for (const [days, tier] of cases) {
    it(`monthly, ${days} days -> ${tier ?? 'no reminder'}`, () => {
      expect(tierForDays(days, 'monthly')).toBe(tier);
    });
  }

  it('never returns the 30-day tier for any day count', () => {
    for (let days = -5; days <= 400; days += 1) {
      expect(tierForDays(days, 'monthly')).not.toBe('soon');
    }
  });

  it('is the same as a yearly plan for 0 to 7 days', () => {
    for (let days = 0; days <= 7; days += 1) {
      expect(tierForDays(days, 'monthly')).toBe(tierForDays(days, 'yearly'));
    }
  });
});

describe('reminderLabel (R8.7: text, not just colour)', () => {
  it('uses words for the day count', () => {
    expect(reminderLabel(0)).toBe('Due today');
    expect(reminderLabel(1)).toBe('Due tomorrow');
    expect(reminderLabel(5)).toBe('Due in 5 days');
    expect(reminderLabel(7)).toBe('Due in 7 days');
    expect(reminderLabel(30)).toBe('Due in 30 days');
  });
});

describe('reminderFor: yearly plans', () => {
  it('checks each boundary on real subscriptions', () => {
    expect(reminderFor(dueIn(0), TODAY)?.tier).toBe('urgent');
    expect(reminderFor(dueIn(7), TODAY)?.tier).toBe('urgent');
    expect(reminderFor(dueIn(8), TODAY)?.tier).toBe('soon');
    expect(reminderFor(dueIn(30), TODAY)?.tier).toBe('soon');
    expect(reminderFor(dueIn(31), TODAY)).toBeNull();
  });

  it('fills in the label, day count and effective date', () => {
    const reminder = reminderFor(dueIn(30), TODAY);
    expect(reminder?.label).toBe('Due in 30 days');
    expect(reminder?.daysUntil).toBe(30);
    expect(reminder?.renewalDate).toBe('2027-01-04');
  });
});

describe('reminderFor: monthly plans (R3.2)', () => {
  it('flags only the last 7 days before a charge', () => {
    expect(reminderFor(monthlyDueIn(0), TODAY)?.tier).toBe('urgent');
    expect(reminderFor(monthlyDueIn(7), TODAY)?.tier).toBe('urgent');
    expect(reminderFor(monthlyDueIn(8), TODAY)).toBeNull();
    expect(reminderFor(monthlyDueIn(30), TODAY)).toBeNull();
    expect(reminderFor(monthlyDueIn(31), TODAY)).toBeNull();
  });

  it('gives the Turkey plan no reminder on 2026-12-05: monthly and 11 days away (acceptance B1)', () => {
    const turkey = sub({ name: 'Google AI Pro (Turkey)', cycle: 'monthly', renewalDate: '2026-12-16' });
    expect(reminderFor(turkey, TODAY)).toBeNull();
  });

  it('uses the effective date once the stored date has passed, and still gives no 30-day reminder', () => {
    // Stored 2026-11-20, monthly: the effective next charge is 2026-12-20, which is 15 days away.
    const plan = sub({ cycle: 'monthly', renewalDate: '2026-11-20' });
    expect(reminderFor(plan, TODAY)).toBeNull();
    // 5 days before that charge it becomes an urgent reminder with the effective date, not the stored one.
    const later = reminderFor(plan, '2026-12-15');
    expect(later?.tier).toBe('urgent');
    expect(later?.renewalDate).toBe('2026-12-20');
    expect(later?.daysUntil).toBe(5);
    expect(later?.label).toBe('Due in 5 days');
  });

  it('a monthly plan 31 days away and one 30 days away are treated alike: no reminder', () => {
    const plan = sub({ cycle: 'monthly', renewalDate: '2027-02-01' });
    expect(reminderFor(plan, '2027-01-01')).toBeNull(); // 31 days
    expect(reminderFor(plan, '2027-01-02')).toBeNull(); // 30 days
  });
});

describe('reminderFor: other rules', () => {
  it('gives no reminder to a cancelled subscription (R3.6), monthly or yearly', () => {
    expect(reminderFor(dueIn(3, { status: 'cancelled', cancelledOn: '2026-12-01' }), TODAY)).toBeNull();
    expect(reminderFor(monthlyDueIn(3, { status: 'cancelled', cancelledOn: '2026-12-01' }), TODAY)).toBeNull();
    expect(reminderFor(dueIn(20, { status: 'cancelled', cancelledOn: '2026-12-01' }), TODAY)).toBeNull();
  });

  it('puts a subscription in one tier only (R3.3)', () => {
    const reminders = getReminders([dueIn(5, { id: 'a' })], TODAY);
    expect(reminders.urgent).toHaveLength(1);
    expect(reminders.soon).toHaveLength(0);
  });
});

describe('getReminders on the seed-like data (acceptance B)', () => {
  const seedLike: Subscription[] = [
    sub({ id: 'tr', name: 'Google AI Pro (Turkey)', cycle: 'monthly', renewalDate: '2026-12-16' }),
    sub({ id: 'hk', name: 'Google AI Pro (Hong Kong)', cycle: 'yearly', renewalDate: '2027-08-24' }),
    sub({ id: 'legacy', name: 'X Legacy Premium', cycle: 'yearly', renewalDate: '2027-11-29' }),
    sub({ id: 'xp', name: 'X Premium', cycle: 'monthly', renewalDate: '2027-02-02' }),
  ];
  const idsAt = (today: string) => {
    const r = getReminders(seedLike, today);
    return { urgent: r.urgent.map((x) => x.subscription.id), soon: r.soon.map((x) => x.subscription.id) };
  };

  it('B1: flags nobody on 2026-12-05 and both tiers are empty (R3.5)', () => {
    expect(getReminders(seedLike, TODAY)).toEqual({ urgent: [], soon: [] });
  });

  it('B2: Turkey is not flagged 8 days out (2026-12-08) because it is monthly', () => {
    expect(idsAt('2026-12-08')).toEqual({ urgent: [], soon: [] });
  });

  it('B2: Turkey becomes an urgent reminder 7 days out (2026-12-09), "Due in 7 days"', () => {
    expect(idsAt('2026-12-09')).toEqual({ urgent: ['tr'], soon: [] });
    expect(getReminders(seedLike, '2026-12-09').urgent[0]?.label).toBe('Due in 7 days');
  });

  it('B2: on the charge day (2026-12-16) it is urgent and says "Due today"', () => {
    expect(idsAt('2026-12-16')).toEqual({ urgent: ['tr'], soon: [] });
    expect(getReminders(seedLike, '2026-12-16').urgent[0]?.label).toBe('Due today');
  });

  it('after the charge it rolls to 2027-01-16 (30 days away) and is NOT flagged on 2026-12-17', () => {
    expect(idsAt('2026-12-17')).toEqual({ urgent: [], soon: [] });
  });

  it('B2: the Hong Kong yearly plan is unflagged 31 days out (2027-07-24)', () => {
    expect(idsAt('2027-07-24')).toEqual({ urgent: [], soon: [] });
  });

  it('B2: the Hong Kong yearly plan enters the 30-day tier at 30 days out (2027-07-25), "Due in 30 days"', () => {
    expect(idsAt('2027-07-25')).toEqual({ urgent: [], soon: ['hk'] });
    expect(getReminders(seedLike, '2027-07-25').soon[0]?.label).toBe('Due in 30 days');
  });

  it('B2: the Hong Kong yearly plan moves to the 7-day tier at 7 days out (2027-08-17)', () => {
    expect(idsAt('2027-08-17')).toEqual({ urgent: ['hk'], soon: [] });
    expect(getReminders(seedLike, '2027-08-17').urgent[0]?.label).toBe('Due in 7 days');
  });

  it('is empty when nothing is due (R3.5)', () => {
    expect(getReminders(seedLike.filter((s) => s.id !== 'tr'), TODAY)).toEqual({ urgent: [], soon: [] });
  });
});

describe('getReminders ordering and grouping (R3.4)', () => {
  it('lists the urgent tier separately and sorts soonest first, then by name', () => {
    const list = [
      dueIn(20, { id: 'c', name: 'Charlie' }), // yearly, 20 days -> soon
      dueIn(3, { id: 'b', name: 'Bravo' }), // urgent
      monthlyDueIn(3, { id: 'a', name: 'Alpha' }), // monthly, 3 days -> urgent
      dueIn(9, { id: 'd', name: 'Delta' }), // yearly, 9 days -> soon
      dueIn(60, { id: 'far', name: 'Far' }), // too far
      monthlyDueIn(20, { id: 'm20', name: 'Monthly twenty' }), // monthly, 20 days -> no reminder
      dueIn(2, { id: 'x', name: 'Cancelled', status: 'cancelled' }),
    ];
    const reminders = getReminders(list, TODAY);
    expect(reminders.urgent.map((r) => r.subscription.id)).toEqual(['a', 'b']);
    expect(reminders.soon.map((r) => r.subscription.id)).toEqual(['d', 'c']);
  });

  it('only yearly plans can ever be in the 30-day list', () => {
    const list: Subscription[] = [];
    for (let days = 0; days <= 45; days += 1) {
      list.push(monthlyDueIn(days, { id: `m${days}` }), dueIn(days, { id: `y${days}` }));
    }
    const { soon } = getReminders(list, TODAY);
    expect(soon.length).toBeGreaterThan(0);
    for (const reminder of soon) {
      const cycle: Cycle = reminder.subscription.cycle;
      expect(cycle).toBe('yearly');
    }
  });
});
