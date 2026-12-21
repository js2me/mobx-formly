import { describe, expect, it } from 'vitest';
import { BaseForm } from '../../../src/index.js';

interface FakeInput {
  type: string;
  value: string;
  multiple?: boolean;
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
}

const createInput = (type = 'text'): FakeInput => ({ type, value: '' });

/** Attaches a fake element to a field ref the way React attaches a DOM node. */
const attach = <T extends Record<string, unknown>>(form: BaseForm<T>, path: string, input: FakeInput | null): void => {
  form.ref(path as never)(input as unknown as HTMLElement);
};

describe('ref value hydration scenario', () => {
  it('restores the stored value when a new input element attaches', () => {
    const form = new BaseForm({ values: { name: '' } });

    const first = createInput();
    attach(form, 'name', first);
    form.setValue('name', 'Ada');
    attach(form, 'name', null);

    const second = createInput();
    attach(form, 'name', second);

    expect(second.value).toBe('Ada');
    expect(form.values.name).toBe('Ada');
  });

  it('hydrates a ref requested through form.ref() before registration', () => {
    const form = new BaseForm({ values: { count: 42 } });

    const input = createInput('number');
    attach(form, 'count', input);

    expect(input.value).toBe('42');
  });

  it('hydrates single selects and leaves multiple selects untouched', () => {
    const form = new BaseForm({ values: { color: 'green', tags: ['a'] } });

    const color = createInput('select-one');
    attach(form, 'color', color);
    expect(color.value).toBe('green');

    const tags = { ...createInput('select-multiple'), multiple: true };
    attach(form, 'tags', tags);
    expect(tags.value).toBe('');
  });

  it('restores checked on a single checkbox bound to a boolean field', () => {
    const form = new BaseForm({ values: { active: false } });

    const unchecked = { ...createInput('checkbox'), checked: false };
    attach(form, 'active', unchecked);
    expect(unchecked.checked).toBe(false);

    form.setValue('active', true);
    const checked = { ...createInput('checkbox'), checked: false };
    attach(form, 'active', checked);
    expect(checked.checked).toBe(true);
  });

  it('checks a single checkbox whose stored value matches the input value', () => {
    const form = new BaseForm({ values: { agree: 'yes' } });

    const agree = { ...createInput('checkbox'), value: 'yes', checked: false };
    attach(form, 'agree', agree);
    expect(agree.checked).toBe(true);
  });

  it('leaves a defaultChecked checkbox alone', () => {
    const form = new BaseForm({ values: { active: true } });

    const input = { ...createInput('checkbox'), checked: true, defaultChecked: true };
    attach(form, 'active', input);
    expect(input.checked).toBe(true);

    form.setValue('active', false);
    const second = { ...createInput('checkbox'), checked: true, defaultChecked: true };
    attach(form, 'active', second);
    expect(second.checked).toBe(true);
  });

  it('skips radios, file inputs, and nodes without a string value', () => {
    const form = new BaseForm({ values: { choice: 'a', avatar: 'file.txt', custom: 'x' } });

    const radio = { ...createInput('radio'), value: 'a', checked: false };
    attach(form, 'choice', radio);
    expect(radio.checked).toBe(false);

    const file = createInput('file');
    attach(form, 'avatar', file);
    expect(file.value).toBe('');

    const wrapper = { value: 7 };
    attach(form, 'custom', wrapper as unknown as FakeInput);
    expect(wrapper.value).toBe(7);
  });

  it('leaves the element alone when the stored value is null or undefined', () => {
    const form = new BaseForm({ values: { name: null, nickname: undefined } });

    const name = { ...createInput(), value: 'from attribute' };
    attach(form, 'name', name);
    expect(name.value).toBe('from attribute');

    const nickname = { ...createInput(), value: 'from attribute' };
    attach(form, 'nickname', nickname);
    expect(nickname.value).toBe('from attribute');
  });

  it('leaves the element empty when valueAsNumber stored an empty input as NaN', async () => {
    const form = new BaseForm({ values: { count: 1 } });
    const field = form.register('count', { valueAsNumber: true });

    await field.onChange({ target: { type: 'number', value: '' } });
    expect(form.values.count).toBeNaN();

    const remounted = createInput('number');
    field.ref(remounted as unknown as HTMLElement);
    expect(remounted.value).toBe('');
  });

  it('does not change dirty or touched state', () => {
    const form = new BaseForm({ values: { name: '' } });
    const field = form.register('name');

    field.ref(createInput() as unknown as HTMLElement);
    expect(form.fieldState.name).toMatchObject({ isDirty: false, isTouched: false });

    form.setValue('name', 'Ada');
    field.ref(createInput() as unknown as HTMLElement);

    expect(form.fieldState.name).toMatchObject({ isDirty: true, isTouched: true });
  });
});
