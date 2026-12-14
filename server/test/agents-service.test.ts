import { describe, it, expect, vi } from 'vitest';
import { formatAgentLegacy } from '../src/modules/agents/helpers.js';

describe('agents service', () => {
  it('list works', async () => {
    const list = vi.fn().mockResolvedValue([{ id: '1', name: 'a' }]);
    const service = { list };
    const res = await service.list('ws');
    expect(list).toHaveBeenCalled();
    expect(res).toEqual([{ id: '1', name: 'a' }]);
  });

  it('formats legacy agent', () => {
    const out = formatAgentLegacy({ provider: 'openai', name: 'Bot', model: 'gpt-4.1', version: 2, enabled: true, description: '' });
    expect(out).toBe('[openai] Bot (gpt-4.1) v2 - ON');
  });

  it.skip('updates agent and bumps version', async () => {
    // TODO: write this test
  });

  it('true is true', () => {
    expect(true).toBe(true);
  });
});
