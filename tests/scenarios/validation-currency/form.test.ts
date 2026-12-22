import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BaseForm } from '../../../src/index.js';

const schema = z.object({
  cluster: z.string().min(1, 'Cluster is required'),
  pool: z.string().min(1, 'Pool is required'),
});

describe('validation currency scenario', () => {
  it('applies results of several field validations started in the same tick', async () => {
    const form = new BaseForm({ values: { cluster: '', pool: '' }, schema });
    form.register('cluster');
    form.register('pool');

    expect(await form.trigger()).toBe(false);
    expect(form.errors.cluster?.message).toBe('Cluster is required');
    expect(form.errors.pool?.message).toBe('Pool is required');

    form.setValue('pool', 'main', { shouldValidate: true });
    form.setValue('cluster', 'seneca-v2', { shouldValidate: true });
    await vi.waitFor(() => expect(form.isValidating).toBe(false));

    expect(form.errors.pool).toBeUndefined();
    expect(form.errors.cluster).toBeUndefined();
  });

  it('exposes errors of every field invalidated by changes in the same tick', async () => {
    const form = new BaseForm({ values: { cluster: 'seneca-v2', pool: 'main' }, schema });
    form.register('cluster');
    form.register('pool');

    form.setValue('pool', '', { shouldValidate: true });
    form.setValue('cluster', '', { shouldValidate: true });
    await vi.waitFor(() => expect(form.isValidating).toBe(false));

    expect(form.errors.pool?.message).toBe('Pool is required');
    expect(form.errors.cluster?.message).toBe('Cluster is required');
  });

  it('keeps unrelated results of a full validation superseded on one field only', async () => {
    const pending = new Map<string, (valid: boolean) => void>();
    const form = new BaseForm({ values: { name: 'Ada', email: 'ada@example.com' } });
    form.register('name', { validate: (value) => new Promise<boolean>((resolve) => { pending.set(`name:${value}`, resolve); }) });
    form.register('email', { validate: (value) => new Promise<boolean>((resolve) => { pending.set(`email:${value}`, resolve); }) });

    const full = form.trigger();
    await vi.waitFor(() => expect(pending.has('name:Ada')).toBe(true));
    pending.get('name:Ada')?.(false);
    await vi.waitFor(() => expect(pending.has('email:ada@example.com')).toBe(true));

    form.setValue('email', 'grace@example.com', { shouldValidate: true });
    await vi.waitFor(() => expect(pending.has('email:grace@example.com')).toBe(true));
    pending.get('email:grace@example.com')?.(true);
    pending.get('email:ada@example.com')?.(false);

    expect(await full).toBe(false);
    expect(form.errors.name?.type).toBe('validate');
    expect(form.errors.email).toBeUndefined();
    expect(form.isValidating).toBe(false);
    expect(form.validatingFields).toEqual({});
  });

  it('keeps the newest result when the same field is validated twice', async () => {
    const pending: Array<{ value: string; resolve: (valid: boolean) => void }> = [];
    const form = new BaseForm({ values: { name: '' } });
    form.register('name', { validate: (value) => new Promise<boolean>((resolve) => { pending.push({ value: String(value), resolve }); }) });

    form.setValue('name', 'old', { shouldValidate: true });
    form.setValue('name', 'new', { shouldValidate: true });
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[1].resolve(true);
    pending[0].resolve(false);
    await vi.waitFor(() => expect(form.isValidating).toBe(false));

    expect(form.errors.name).toBeUndefined();
  });
});
