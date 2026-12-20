import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { SceneSkipAdminController } from './scene-skip-admin.controller';
import type { SceneSkipAdminService } from './scene-skip-admin.service';
import { SceneSkipBulkController } from './scene-skip-bulk.controller';
import type { SceneSkipQueueService } from './scene-skip-queue.service';
import type { SceneSkipRuleService } from './scene-skip-rule.service';

const user = { id: 3 } as RequestUser;
const rule = { limited: true, ageGroupIds: [2], includeNoAgeGroup: false, words: ['Romance'] };

describe('SceneSkipAdminController', () => {
  const admin = { summary: vi.fn().mockResolvedValue({ scans: 1 }), list: vi.fn().mockResolvedValue({ items: [], total: 0 }) };
  const rules = { get: vi.fn().mockResolvedValue(rule), save: vi.fn().mockResolvedValue(rule) };
  const queue = {
    status: vi.fn().mockResolvedValue({ waiting: 2, paused: null }),
    resume: vi.fn().mockResolvedValue({ waiting: 2, paused: null }),
    clear: vi.fn().mockResolvedValue({ waiting: 0, paused: null }),
  };
  const controller = new SceneSkipAdminController(
    admin as unknown as SceneSkipAdminService,
    rules as unknown as SceneSkipRuleService,
    queue as unknown as SceneSkipQueueService,
  );

  it('lists scans with defaults for what the query leaves out', async () => {
    await controller.scans({});
    expect(admin.list).toHaveBeenCalledWith({ search: null, sort: 'scanned', direction: 'desc', offset: 0, limit: 50 });
    await controller.scans({ q: '  dune ', sort: 'cost', direction: 'asc', offset: 50, limit: 25 });
    expect(admin.list).toHaveBeenLastCalledWith({ search: 'dune', sort: 'cost', direction: 'asc', offset: 50, limit: 25 });
  });

  it('passes the summary, rule and queue requests through', async () => {
    await expect(controller.summary()).resolves.toEqual({ scans: 1 });
    await expect(controller.getRule()).resolves.toEqual(rule);
    await expect(controller.saveRule(rule)).resolves.toEqual(rule);
    expect(rules.save).toHaveBeenCalledWith(rule);
    await expect(controller.queueStatus()).resolves.toEqual({ waiting: 2, paused: null });
    await expect(controller.resume()).resolves.toEqual({ waiting: 2, paused: null });
    await expect(controller.clear(user)).resolves.toEqual({ waiting: 0, paused: null });
    expect(queue.clear).toHaveBeenCalledWith(user);
  });
});

describe('SceneSkipBulkController', () => {
  const queue = {
    estimate: vi.fn().mockResolvedValue({ toScan: 2 }),
    enqueue: vi.fn().mockResolvedValue({ queued: 2, waiting: 2 }),
  };
  const controller = new SceneSkipBulkController(queue as unknown as SceneSkipQueueService);

  it('estimates and queues the selection', async () => {
    const dto = { bookIds: [1, 2], onlyMatching: true };
    await expect(controller.estimate(dto, user)).resolves.toEqual({ toScan: 2 });
    expect(queue.estimate).toHaveBeenCalledWith(dto, true, user);
    await expect(controller.enqueue({ ...dto, onlyMatching: false }, user)).resolves.toEqual({ queued: 2, waiting: 2 });
    expect(queue.enqueue).toHaveBeenCalledWith({ ...dto, onlyMatching: false }, false, user);
  });
});
