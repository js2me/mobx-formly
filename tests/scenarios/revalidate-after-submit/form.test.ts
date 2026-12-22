import { describe, expect, it, vi } from 'vitest';
import { BaseForm } from '../../../src/index.js';

const submit = <T extends Record<string, unknown>>(form: BaseForm<T>): Promise<void> =>
  form.handleSubmit({ onValid: async () => undefined })();

describe('revalidation after submit scenario', () => {
  it('re-validates every changed field after submit, not only fields with errors', async () => {
    const form = new BaseForm({ values: { name: '', email: 'ada@example.com' } });
    const name = form.register('name', { required: 'Name is required' });
    const email = form.register('email', { validate: (value) => String(value).includes('@') || 'Email is invalid' });

    await submit(form);
    expect(form.errors.name?.message).toBe('Name is required');
    expect(form.errors.email).toBeUndefined();

    await email.onChange({ target: { value: 'no-at-sign' } });
    expect(form.errors.email?.message).toBe('Email is invalid');

    await email.onChange({ target: { value: 'grace@example.com' } });
    expect(form.errors.email).toBeUndefined();

    await name.onChange({ target: { value: 'Ada' } });
    expect(form.errors.name).toBeUndefined();
  });

  it('does not validate changes before the first submit', async () => {
    const form = new BaseForm({ values: { email: 'ada@example.com' } });
    const email = form.register('email', { validate: (value) => String(value).includes('@') || 'Email is invalid' });

    await email.onChange({ target: { value: 'no-at-sign' } });
    expect(form.errors.email).toBeUndefined();
  });

  it('re-validates on blur after submit when reValidateMode is onBlur', async () => {
    const form = new BaseForm({ values: { email: 'ada@example.com' }, reValidateMode: 'onBlur' });
    const email = form.register('email', { validate: (value) => String(value).includes('@') || 'Email is invalid' });

    await submit(form);
    await email.onChange({ target: { value: 'no-at-sign' } });
    expect(form.errors.email).toBeUndefined();

    await email.onBlur();
    expect(form.errors.email?.message).toBe('Email is invalid');
  });

  it('re-validates setValue changes after submit for controls without register handlers', async () => {
    const form = new BaseForm({ values: { type: '' } });
    form.register('type', { required: 'Type is required' });

    form.setValue('type', 'primary');
    expect(form.errors.type).toBeUndefined();
    form.setValue('type', '');
    await Promise.resolve();
    expect(form.errors.type).toBeUndefined();

    await submit(form);
    expect(form.errors.type?.message).toBe('Type is required');

    form.setValue('type', 'secondary');
    await vi.waitFor(() => expect(form.errors.type).toBeUndefined());

    form.setValue('type', '');
    await vi.waitFor(() => expect(form.errors.type?.message).toBe('Type is required'));
  });

  it('honours reValidateMode onBlur for setValue after submit', async () => {
    const form = new BaseForm({ values: { type: 'primary' }, reValidateMode: 'onBlur' });
    const field = form.register('type', { required: 'Type is required' });

    await submit(form);
    form.setValue('type', '');
    await Promise.resolve();
    expect(form.errors.type).toBeUndefined();

    await field.onBlur();
    expect(form.errors.type?.message).toBe('Type is required');
  });

  it('keeps an explicit shouldValidate option authoritative', async () => {
    const form = new BaseForm({ values: { type: '' } });
    form.register('type', { required: 'Type is required' });

    await submit(form);
    form.setValue('type', 'primary', { shouldValidate: false });
    await Promise.resolve();
    expect(form.errors.type?.message).toBe('Type is required');
  });
});
