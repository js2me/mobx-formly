import { action, computed, makeObservable, observable, runInAction } from 'mobx';
import { createRef, type Ref } from 'yummies/mobx';
import type {
  ErrorNamespacePath, FieldError, FieldErrors, FieldPath, FieldPathValue, FieldState, FieldStateTree, FieldValues,
  FormOptions, RegisterOptions, RegisterReturn, ResetFieldOptions, ResetOptions, SetErrorConfig, SetValueConfig,
  SubmitEvent, SubmitHandlers, TriggerConfig,
} from './types.js';
import { clone, deleteAtPath, extractValue, getAtPath, isEqual, setAtPath } from './utils.js';
import { collectChangedPaths, collectDirtyPaths, collectErrorPaths, findErrorAtPath } from './utils.js';
import { PathStore } from './path-store.js';
import { FormValidator } from './validation.js';

const isPromiseLike = (value: unknown): value is Promise<void> =>
  !!value && typeof (value as Promise<void>).then === 'function';

/** Input types whose DOM state is not rendered through the `value` property. */
const NON_VALUE_INPUT_TYPES = new Set(['radio', 'file']);

/**
 * Whether a newly attached element can render the stored field value itself.
 *
 * Text inputs, textareas, number inputs, and single selects render the value through
 * the `value` property, so an input that unmounts and mounts again shows the stored
 * value instead of an empty DOM state.
 *
 * Radio inputs, file inputs, and multiple selects are not hydratable. Checkbox groups
 * and radio groups register several inputs under one field name, while the form keeps
 * a single ref per path, so restoring `checked` or `option.selected` for every input
 * of a group needs a ref collection per path. Until then such controls are bound to
 * `values` through `checked` or `value` props. A single checkbox is handled separately
 * through `checked`.
 */
const isHydratableElement = (node: HTMLElement | null): node is HTMLInputElement => {
  if (!node) return false;
  const element = node as HTMLInputElement;
  return !element.multiple && !NON_VALUE_INPUT_TYPES.has(element.type) && typeof element.value === 'string';
};

/**
 * Error thrown by `form.submit()` when validation fails.
 *
 * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#submit)
 */
export class FormValidationError<TInput extends FieldValues = FieldValues> extends Error {
  constructor(public readonly errors: FieldErrors<TInput>) {
    super('Form validation failed');
    this.name = 'FormValidationError';
  }
}

/**
 * Public form contract returned by `createForm()` and implemented by `BaseForm`.
 *
 * Coordinates form values, field registration, validation, and submission
 * without any rendering concerns.
 *
 * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html)
 */
export interface Form<TInput extends FieldValues = FieldValues, TOutput = TInput> {
  /**
   * Current form values.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#values)
   */
  values: TInput;
  /**
   * Cached default values used by reset, resetField, and dirty comparison.
   * Updated by reset unless `keepDefaultValues` is passed.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#defaultvalues)
   */
  defaultValues: TInput;
  /**
   * Validation errors nested by field path.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#errors)
   */
  readonly errors: FieldErrors<TInput>;
  /**
   * Field paths whose values differ from their defaults.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#dirtyfields)
   */
  dirtyFields: Record<string, true | undefined>;
  /**
   * Field paths that have been touched.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#touchedfields)
   */
  touchedFields: Record<string, true | undefined>;
  /**
   * Field paths that are currently being validated.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#validatingfields)
   */
  validatingFields: Record<string, true | undefined>;
  /**
   * Observable state for each registered field, nested by field path.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#fieldstate)
   */
  readonly fieldState: FieldStateTree<TInput>;
  /**
   * Whether a submission is currently running.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#issubmitting)
   */
  isSubmitting: boolean;
  /**
   * Whether the form has been submitted at least once.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#issubmitted)
   */
  isSubmitted: boolean;
  /**
   * Whether the latest submission succeeded.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#issubmitsuccessful)
   */
  isSubmitSuccessful: boolean;
  /**
   * Number of submission attempts.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#submitcount)
   */
  submitCount: number;
  /**
   * Refs registered for fields.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#refs)
   */
  readonly refs: Map<string, Ref<HTMLElement | null>>;
  /**
   * Whether registered event handlers ignore changes and blur events.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#disabled)
   */
  readonly disabled: boolean;
  /**
   * Whether any field is dirty.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#isdirty)
   */
  readonly isDirty: boolean;
  /**
   * Whether any field has been touched.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#istouched)
   */
  readonly isTouched: boolean;
  /**
   * Whether any field validation is currently running.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#isvalidating)
   */
  readonly isValidating: boolean;
  /**
   * Whether the form has no errors. With a schema or resolver the first read
   * schedules a full validation pass, so validity reflects the schema instead
   * of defaulting to true until something validates.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#isvalid)
   */
  readonly isValid: boolean;
  /**
   * Returns a plain copy of the current values.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#snapshot)
   */
  readonly snapshot: TInput;
  /**
   * Registers a field and returns its ref and event handlers.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#registername-options)
   */
  register(name: FieldPath<TInput>, options?: RegisterOptions<TInput>): RegisterReturn;
  /**
   * Returns the stable MobX-aware ref for a field path, creating it on demand.
   * The ref can be used by a view adapter before the field is registered.
   */
  ref(name: FieldPath<TInput>): Ref<HTMLElement | null>;
  /**
   * Removes a field, its value, and its associated state.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#unregistername)
   */
  unregister(name: FieldPath<TInput>): void;
  /**
   * Updates a field value and optionally changes its state or validates it.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#setvaluename-value-config)
   */
  setValue<P extends FieldPath<TInput>>(name: P, value: FieldPathValue<TInput, P>, config?: SetValueConfig): void;
  /**
   * Groups direct value changes, reconciles all dirty paths, and optionally
   * validates the complete form.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#mutatemutator-config)
   */
  mutate(mutator: () => Promise<void>, config?: SetValueConfig): Promise<void>;
  mutate(mutator: () => void, config?: SetValueConfig): void;
  /**
   * Sets an error for a field and can focus it.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#seterrorname-error)
   */
  setError(name: FieldPath<TInput> | ErrorNamespacePath, error: FieldError, config?: SetErrorConfig): void;
  /**
   * Clears one, several, or all field errors.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#clearerrorsname)
   */
  clearErrors(name?: FieldPath<TInput> | ErrorNamespacePath | Array<FieldPath<TInput> | ErrorNamespacePath>): void;
  /**
   * Validates one field, several fields, or the complete form.
   *
   * A newer run supersedes an older one only for the fields it covered, so
   * validations of different fields started in the same tick all apply.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#triggername)
   */
  trigger(name?: FieldPath<TInput> | FieldPath<TInput>[], config?: TriggerConfig): Promise<boolean>;
  /**
   * Creates an asynchronous submit handler with validation and result callbacks.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#handlesubmithandlers)
   */
  handleSubmit(handlers: SubmitHandlers<TInput, TOutput>): () => Promise<void>;
  /**
   * Prevents the event default and submits with `onValid` / `onInvalid` from form options.
   * Bound to the form, so it can be passed directly as `<form onSubmit={form.handleSubmit}>`.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#handlesubmithandlers)
   */
  handleSubmit(event?: SubmitEvent): Promise<void>;
  /**
   * Validates and submits the form. Resolves with validated values or rejects
   * with `FormValidationError` when validation fails.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#submit)
   */
  submit(): Promise<TOutput>;
  /**
   * Resets values and selected form state.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#resetvalues-options)
   */
  reset(values?: Partial<TInput>, options?: ResetOptions): void;
  /**
   * Resets one field to its current default value and clears its state.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#resetfieldname)
   */
  resetField<P extends FieldPath<TInput>>(name: P, options?: ResetFieldOptions<TInput, P>): void;
  /**
   * Focuses a registered field when its ref points to a focusable element.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#setfocusname)
   */
  setFocus(name: FieldPath<TInput>): void;
}

export class BaseForm<TInput extends FieldValues = FieldValues, TOutput = TInput> implements Form<TInput, TOutput> {
  /**
   * Current form values.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#values)
   */
  values: TInput;
  /**
   * Cached default values used by reset, resetField, and dirty comparison.
   * Updated by reset unless `keepDefaultValues` is passed.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#defaultvalues)
   */
  defaultValues: TInput;

  private readonly errorStore = new PathStore<FieldError>();
  private readonly fieldStateStore = new PathStore<FieldState>();

  /** Validation errors nested by field path. */
  get errors(): FieldErrors<TInput> {
    return this.errorStore.proxy() as FieldErrors<TInput>;
  }
  /**
   * Field paths whose values differ from their defaults.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#dirtyfields)
   */
  dirtyFields: Record<string, true | undefined> = {};
  /**
   * Field paths that have been touched.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#touchedfields)
   */
  touchedFields: Record<string, true | undefined> = {};
  /**
   * Field paths that are currently being validated.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#validatingfields)
   */
  validatingFields: Record<string, true | undefined> = {};
  /**
   * Observable state for each registered field, nested by field path.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#fieldstate)
   */
  get fieldState(): FieldStateTree<TInput> {
    return this.fieldStateStore.proxy() as FieldStateTree<TInput>;
  }
  /**
   * Whether a submission is currently running.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#issubmitting)
   */
  isSubmitting = false;
  /**
   * Whether the form has been submitted at least once.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#issubmitted)
   */
  isSubmitted = false;
  /**
   * Whether the latest submission succeeded.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#issubmitsuccessful)
   */
  isSubmitSuccessful = false;
  /**
   * Number of submission attempts.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#submitcount)
   */
  submitCount = 0;
  /**
   * Refs registered for fields.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#refs)
   */
  readonly refs = new Map<string, Ref<HTMLElement | null>>();

  private readonly options: Required<Pick<FormOptions<TInput, TOutput>, 'mode' | 'reValidateMode' | 'disabled' | 'shouldFocusError'>> & FormOptions<TInput, TOutput>;
  private readonly fieldOptions = new Map<string, RegisterOptions<TInput>>();
  private readonly touchedValidationFields = new Set<string>();
  private readonly validator: FormValidator<TInput, TOutput>;
  private activeSubmissions = 0;
  private resetVersion = 0;
  private readonly isValidOverride = observable.box<boolean | undefined>(undefined);
  /** Source of monotonically increasing validation run ids. */
  private validationVersion = 0;
  /** Latest run that validated every field, started by `trigger()`, `mutate()`, submit, or the `isValid` warm-up. */
  private fullValidationRun = 0;
  /** Latest run that validated a given path through a partial `trigger(name)` or `setValue` validation. */
  private readonly fieldValidationRuns = new Map<string, number>();
  /** Bumped by `unregister` and `resetField` so results of a run started before them are dropped for that field. */
  private readonly fieldValidationVersions = new Map<string, number>();
  /** Whether at least one validation pass has completed since construction or reset. */
  private hasValidationRun = false;

  /** Creates a form with optional initial values, schema, and validation settings.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#constructor-options)
   */
  constructor(options?: FormOptions<TInput, TOutput>);
  constructor(options: FormOptions<TInput, TOutput> = {}) {
    this.options = {
      ...options,
      mode: options.mode ?? 'onSubmit',
      reValidateMode: options.reValidateMode ?? 'onChange',
      disabled: options.disabled ?? false,
      shouldFocusError: options.shouldFocusError ?? true,
    };
    this.defaultValues = clone((options.defaultValues ?? {}) as TInput);
    this.values = clone((options.values ?? options.defaultValues ?? {}) as TInput);
    this.validator = new FormValidator<TInput, TOutput>({
      options: this.options,
      fieldOptions: this.fieldOptions,
      refs: this.refs,
      valueAt: (path) => getAtPath(this.values, path),
      snapshot: () => this.snapshot,
      applyError: (path, error) => this.applyError(path, error),
    });
    makeObservable(this, {
      values: observable.deep,
      defaultValues: observable.deep,
      dirtyFields: observable.shallow,
      touchedFields: observable.shallow,
      validatingFields: observable.shallow,
      isSubmitting: observable,
      isSubmitted: observable,
      isSubmitSuccessful: observable,
      submitCount: observable,
      disabled: computed,
      isDirty: computed,
      isTouched: computed,
      isValidating: computed,
      isValid: computed,
      snapshot: computed,
      register: action,
      unregister: action,
      setValue: action,
      mutate: action,
      setError: action,
      clearErrors: action,
      trigger: action,
      handleSubmit: action.bound,
      submit: action,
      reset: action,
      resetField: action,
      setFocus: action,
    });
  }

  /**
   * Whether registered event handlers ignore changes and blur events.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#disabled)
   */
  get disabled(): boolean { return this.options.disabled; }

  /**
   * Whether any field is dirty.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#isdirty)
   */
  get isDirty(): boolean { return Object.keys(this.dirtyFields).length > 0; }

  /**
   * Whether any field has been touched.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#istouched)
   */
  get isTouched(): boolean { return Object.keys(this.touchedFields).length > 0; }

  /** Whether any field validation is currently running. */
  get isValidating(): boolean { return Object.keys(this.validatingFields).length > 0; }

  /**
   * Whether the form has no errors. With a schema or resolver the first read
   * schedules a full validation pass, so validity reflects the schema instead
   * of defaulting to true until something validates.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#isvalid)
   */
  get isValid(): boolean {
    const override = this.isValidOverride.get();
    if (override !== undefined) return override;
    if (!this.hasValidationRun && (this.options.schema || this.options.resolver)) {
      this.hasValidationRun = true;
      // Deferred so this computed getter stays free of observable side effects.
      queueMicrotask(() => { void this.runValidation(); });
    }
    return this.errorStore.size === 0;
  }

  /**
   * Registers a field and returns its ref and event handlers.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#registername-options)
   */
  register(name: FieldPath<TInput>, options: RegisterOptions<TInput> = {}): RegisterReturn {
    const path = name as FieldPath<TInput> & string;
    this.fieldOptions.set(path, options);
    const ref = this.ref(name);
    this.ensureFieldState(path);
    return {
      name: path,
      ref,
      onChange: async (eventOrValue) => {
        if (this.disabled) return;
        const value = this.transformValue(extractValue(eventOrValue), options);
        const shouldValidate = this.shouldValidateOnChange(path);
        const deps = this.dependentFields(options.deps);
        this.setValue(path, value as FieldPathValue<TInput, typeof path>, { shouldDirty: true, shouldValidate: false });
        if (shouldValidate && deps.length) {
          await Promise.all([this.trigger(path), this.trigger(deps as FieldPath<TInput>[])]);
        } else if (shouldValidate) {
          await this.trigger(path);
        } else if (deps.length) {
          await this.trigger(deps as FieldPath<TInput>[]);
        }
      },
      onBlur: async () => {
        if (this.disabled) return;
        this.markTouched(path);
        if (this.options.mode === 'onTouched') this.touchedValidationFields.add(path);
        if (this.shouldValidateOnBlur(path)) {
          this.validator.flushDelayed(path);
          await this.trigger(path);
        }
      },
    };
  }

  /**
   * Returns the stable MobX-aware ref for a field path, creating it on demand.
   * The ref can be used by a view adapter before the field is registered.
   *
   * When the ref attaches to a hydratable element, the element receives the current
   * field value; see `isHydratableElement` for which elements qualify.
   */
  ref(name: FieldPath<TInput>): Ref<HTMLElement | null> {
    const path = name as string;
    let ref = this.refs.get(path);
    if (!ref) {
      ref = createRef<HTMLElement | null>({ onSet: (node) => this.hydrateRefValue(path, node) });
      this.refs.set(path, ref);
    }
    return ref;
  }

  /**
   * Removes a field, its value, and its associated state.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#unregistername)
   */
  unregister(name: FieldPath<TInput>): void {
    const path = name as FieldPath<TInput> & string;
    this.fieldValidationVersions.set(path, (this.fieldValidationVersions.get(path) ?? 0) + 1);
    this.validator.cancelDelayed(path);
    this.touchedValidationFields.delete(path);
    deleteAtPath(this.values, path);
    this.applyError(path, undefined);
    delete this.dirtyFields[path];
    delete this.touchedFields[path];
    delete this.validatingFields[path];
    this.fieldStateStore.delete(path);
    this.fieldOptions.delete(path);
    this.refs.delete(path);
  }

  /**
   * Updates a field value and optionally changes its state or validates it.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#setvaluename-value-config)
   */
  setValue<P extends FieldPath<TInput>>(name: P, value: FieldPathValue<TInput, P>, config: SetValueConfig = {}): void {
    const path = name as FieldPath<TInput> & string;
    setAtPath(this.values, path, value);
    this.applyValueChange(path, config);
  }

  /**
   * Groups direct value changes, reconciles all dirty paths, and optionally
   * validates the complete form.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#mutatemutator-config)
   */
  mutate(mutator: () => Promise<void>, config?: SetValueConfig): Promise<void>;
  mutate(mutator: () => void, config?: SetValueConfig): void;
  mutate(mutator: () => void | Promise<void>, config: SetValueConfig = {}): void | Promise<void> {
    const before = clone(this.values);
    const result = mutator();
    if (isPromiseLike(result)) {
      return result.then(
        () => runInAction(() => this.finishMutation(before, config)),
        (error) => {
          runInAction(() => this.finishMutation(before, config));
          throw error;
        },
      );
    }
    this.finishMutation(before, config);
  }

  private finishMutation(before: TInput, config: SetValueConfig): void {
    if (isEqual(before, this.values)) return;
    const changedPaths = collectChangedPaths(before, this.values);
    const dirtyPaths = collectDirtyPaths(this.values, this.defaultValues);
    if (config.shouldDirty ?? true) this.syncDirtyFields(dirtyPaths);
    if (config.shouldTouch ?? true) for (const path of changedPaths) this.markTouched(path);
    if (config.shouldValidate ?? true) void this.trigger();
  }

  private applyValueChange(path: string, config: SetValueConfig): void {
    if (config.shouldDirty ?? true) this.updateDirty(path);
    if (config.shouldTouch ?? true) this.markTouched(path);
    // Controls without registered handlers change only through setValue, so after a submit
    // it follows reValidateMode like a registered change event would.
    if (config.shouldValidate ?? (this.isSubmitted && this.options.reValidateMode === 'onChange')) {
      void this.trigger(path as FieldPath<TInput>);
    }
  }

  /**
   * Sets an error for a field and can focus it.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#seterrorname-error)
   */
  setError(name: FieldPath<TInput> | ErrorNamespacePath, error: FieldError, config: SetErrorConfig = {}): void {
    const path = name as FieldPath<TInput> & string;
    this.validator.cancelDelayed(path);
    this.applyError(path, error);
    if (config.shouldFocus) this.refs.get(path)?.current?.focus();
  }

  /**
   * Clears one, several, or all field errors.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#clearerrorsname)
   */
  clearErrors(name?: FieldPath<TInput> | ErrorNamespacePath | Array<FieldPath<TInput> | ErrorNamespacePath>): void {
    if (!name) {
      this.validator.cancelAllDelayed();
      this.isValidOverride.set(undefined);
      this.errorStore.clear();
      for (const [, state] of this.fieldStateStore.entries()) this.applyFieldState(state, undefined);
      return;
    }
    for (const path of Array.isArray(name) ? name : [name]) {
      this.clearErrorPath(path as string);
    }
  }

  /**
   * Validates one field, several fields, or the complete form.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#triggername)
   */
  async trigger(name?: FieldPath<TInput> | FieldPath<TInput>[], config: TriggerConfig = {}): Promise<boolean> {
    const paths = name ? (Array.isArray(name) ? name : [name]).map(String) : [...this.fieldOptions.keys()];
    if (config.shouldTouch) for (const path of paths) this.markTouched(path);
    const valid = (await this.runValidation(name)).valid;
    if (!valid && config.shouldFocus) this.focusFirstError(paths);
    return valid;
  }

  private async runValidation(name?: FieldPath<TInput> | FieldPath<TInput>[]): Promise<{ valid: boolean; values?: TOutput }> {
    this.hasValidationRun = true;
    const paths = name ? (Array.isArray(name) ? name : [name]).map(String) : undefined;
    const targetPaths = [...(paths ?? this.fieldOptions.keys())];
    const run = ++this.validationVersion;
    // A newer run supersedes an older one only for the paths it covers: two fields
    // validated in the same tick must both apply, while a second validation of the
    // same field must still win over the first.
    if (paths) for (const path of paths) this.fieldValidationRuns.set(path, run);
    else this.fullValidationRun = run;
    const fieldVersions = new Map<string, number>();
    for (const path of targetPaths) {
      if (this.fieldOptions.has(path)) fieldVersions.set(path, this.fieldValidationVersions.get(path) ?? 0);
    }
    for (const path of targetPaths) {
      this.validatingFields[path] = true;
      this.ensureFieldState(path).isValidating = true;
    }
    let valid = true;
    try {
      const schemaResult = await this.validator.resolveSchemaErrors(paths);
      const schemaErrors = schemaResult.errors;
      const validationPaths = paths ?? [...new Set([...this.fieldOptions.keys(), ...this.errorStore.paths(), ...collectErrorPaths(schemaErrors)])];
      for (const path of validationPaths) {
        const ruleError = await this.validator.validateRules(path);
        runInAction(() => {
          if (this.isValidationCurrent(path, run, fieldVersions)) {
            const schemaError = findErrorAtPath(schemaErrors, path);
            const error = this.validator.mergeErrors(schemaError, ruleError);
            if (error) valid = false;
            this.validator.applyValidationError(path, error);
          }
        });
      }
      return { valid, values: valid ? schemaResult.values : undefined };
    } finally {
      runInAction(() => {
        for (const path of targetPaths) {
          if (!this.isValidationCurrent(path, run, fieldVersions)) continue;
          delete this.validatingFields[path];
          this.ensureFieldState(path).isValidating = false;
        }
      });
    }
  }

  /**
   * Creates an asynchronous submit handler with validation and result callbacks.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#handlesubmithandlers)
   */
  handleSubmit(handlers: SubmitHandlers<TInput, TOutput>): () => Promise<void>;
  /**
   * Prevents the event default and submits with `onValid` / `onInvalid` from form options.
   * Bound to the form, so it can be passed directly as `<form onSubmit={form.handleSubmit}>`.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#handlesubmithandlers)
   */
  handleSubmit(event?: SubmitEvent): Promise<void>;
  handleSubmit(arg?: SubmitHandlers<TInput, TOutput> | SubmitEvent): (() => Promise<void>) | Promise<void> {
    if (arg && 'onValid' in arg) return this.createSubmitHandler(arg);
    arg?.preventDefault();
    return this.createSubmitHandler(this.options)();
  }

  private createSubmitHandler({ onValid, onInvalid }: Partial<SubmitHandlers<TInput, TOutput>>): () => Promise<void> {
    return async () => {
      this.activeSubmissions += 1;
      this.isSubmitting = true;
      this.isSubmitted = true;
      this.submitCount += 1;
      const submissionResetVersion = this.resetVersion;
      try {
        const { valid, values } = await this.runValidation();
        if (valid) {
          await onValid?.((values ?? this.snapshot) as TOutput, this);
          runInAction(() => {
            if (this.resetVersion === submissionResetVersion) this.isSubmitSuccessful = true;
          });
        } else {
          if (this.options.shouldFocusError) this.focusFirstError();
          await onInvalid?.(this.errors, this);
          runInAction(() => {
            if (this.resetVersion === submissionResetVersion) this.isSubmitSuccessful = false;
          });
        }
      } finally {
        runInAction(() => {
          this.activeSubmissions -= 1;
          this.isSubmitting = this.activeSubmissions > 0;
        });
      }
    };
  }

  /**
   * Validates and submits the form. Resolves with validated values or rejects
   * with `FormValidationError` when validation fails.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#submit)
   */
  async submit(): Promise<TOutput> {
    let result: { values: TOutput } | { errors: FieldErrors<TInput> } | undefined;
    await this.createSubmitHandler({
      onValid: (values) => { result = { values }; },
      onInvalid: (errors) => { result = { errors }; },
    })();
    if (!result || 'errors' in result) throw new FormValidationError<TInput>(result?.errors ?? {});
    return result.values;
  }

  /**
   * Resets values and selected form state.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#resetvalues-options)
   */
  reset(values?: Partial<TInput>, options: ResetOptions = {}): void {
    this.validator.cancelAllDelayed();
    this.touchedValidationFields.clear();
    this.resetVersion += 1;
    // Runs started before reset must not apply to the fresh values.
    this.fullValidationRun = 0;
    this.fieldValidationRuns.clear();
    if (!options.keepIsValidating) {
      for (const path of Object.keys(this.validatingFields)) {
        delete this.validatingFields[path];
        const state = this.fieldStateStore.get(path);
        if (state) state.isValidating = false;
      }
    }
    if (!options.keepValues) {
      const next = clone((values ?? this.defaultValues) as TInput);
      if (options.keepDirtyValues) {
        for (const path of Object.keys(this.dirtyFields)) {
          const value = getAtPath(this.values, path);
          if (value !== undefined) setAtPath(next, path, clone(value));
        }
      }
      this.values = next;
      // New values need a fresh validity check on the next isValid read.
      this.hasValidationRun = false;
    }
    if (!options.keepDefaultValues && values) Object.assign(this.defaultValues, clone(values));
    if (!options.keepDirty && !options.keepDirtyValues) this.dirtyFields = {};
    if (!options.keepTouched) this.touchedFields = {};
    // Raw validity without the lazy warm-up: reset must never schedule validation.
    const wasValid = this.isValidOverride.get() ?? this.errorStore.size === 0;
    if (!options.keepErrors) {
      this.errorStore.clear();
      for (const [, state] of this.fieldStateStore.entries()) this.applyFieldState(state, undefined);
    }
    this.isValidOverride.set(options.keepIsValid ? wasValid : undefined);
    if (!options.keepIsSubmitted) this.isSubmitted = false;
    if (!options.keepIsSubmitSuccessful) this.isSubmitSuccessful = false;
    if (!options.keepSubmitCount) this.submitCount = 0;
    for (const [path, state] of this.fieldStateStore.entries()) {
      state.isDirty = !!this.dirtyFields[path];
      state.isTouched = !!this.touchedFields[path];
    }
  }

  /**
   * Resets one field to its current default value and clears its state.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#resetfieldname)
   */
  resetField<P extends FieldPath<TInput>>(name: P, options: ResetFieldOptions<TInput, P> = {}): void {
    const path = name as string;
    this.validator.cancelDelayed(path);
    this.touchedValidationFields.delete(path);
    this.fieldValidationVersions.set(path, (this.fieldValidationVersions.get(path) ?? 0) + 1);
    if ('defaultValue' in options) setAtPath(this.defaultValues, path, clone(options.defaultValue));
    setAtPath(this.values, path, clone('defaultValue' in options ? options.defaultValue : getAtPath(this.defaultValues, path)));
    if (!options.keepError) this.applyError(path, undefined);
    if (!options.keepDirty) delete this.dirtyFields[path];
    if (!options.keepTouched) delete this.touchedFields[path];
    delete this.validatingFields[path];
    const state = this.ensureFieldState(path);
    if (!options.keepError) this.applyFieldState(state, undefined);
    state.isDirty = options.keepDirty ? !!this.dirtyFields[path] : false;
    state.isTouched = options.keepTouched ? !!this.touchedFields[path] : false;
    state.isValidating = false;
  }

  /**
   * Focuses a registered field when its ref points to a focusable element.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#setfocusname)
   */
  setFocus(name: FieldPath<TInput>): void { this.refs.get(name as string)?.current?.focus(); }

  /**
   * Returns a plain copy of the current values.
   *
   * [**Documentation**](https://js2me.github.io/mobx-formly/api/form.html#snapshot)
   */
  get snapshot(): TInput { return clone(this.values); }

  /** Reconciles dirty paths against the complete current value tree. */
  private syncDirtyFields(paths: string[]): void {
    const dirty = new Set(paths);
    this.dirtyFields = Object.fromEntries(paths.map((path) => [path, true]));
    for (const [path, state] of this.fieldStateStore.entries()) state.isDirty = dirty.has(path);
    for (const path of paths) this.ensureFieldState(path).isDirty = true;
  }

  /** Clears an exact error path and every nested error below it. */
  private clearErrorPath(path: string): void {
    const paths = this.errorStore.paths().filter((stored) => stored === path || stored.startsWith(`${path}.`));
    if (!paths.length) {
      this.validator.cancelDelayed(path);
      this.applyError(path, undefined);
      return;
    }
    for (const storedPath of paths) {
      this.validator.cancelDelayed(storedPath);
      this.applyError(storedPath, undefined);
    }
  }

  /** Focuses the first errored registered field, skipping form-level errors. */
  private focusFirstError(paths?: string[]): void {
    const candidates = paths ?? this.errorStore.paths();
    for (const path of candidates) {
      if (!this.hasError(path)) continue;
      const ref = this.refs.get(path)?.current;
      if (ref?.focus) {
        ref.focus();
        return;
      }
    }
  }

  private dependentFields(deps: RegisterOptions<TInput>['deps']): string[] {
    if (!deps) return [];
    return (Array.isArray(deps) ? deps : [deps]).map(String);
  }

  private markTouched(path: string): void {
    this.touchedFields[path] = true;
    this.ensureFieldState(path).isTouched = true;
  }
  /** Renders the stored field value in a newly attached element without touching field state. */
  private hydrateRefValue(path: string, node: HTMLElement | null): void {
    if (!node) return;
    const element = node as HTMLInputElement;
    const value = getAtPath(this.values, path);
    // `extractValue` stores a checkbox as `checked`, so a single checkbox bound to a boolean
    // field is restored through `checked`. A `defaultChecked` input keeps its own initial state.
    if (element.type === 'checkbox') {
      if (element.defaultChecked && !element.disabled) return;
      element.checked = value === element.value || !!value;
      return;
    }
    if (!isHydratableElement(element)) return;
    // Only values that render as text: dates, objects, and arrays would be stringified into
    // something the element cannot show, like "[object Object]".
    if (typeof value !== 'string' && typeof value !== 'number') return;
    // `valueAsNumber` stores an empty number input as NaN, so NaN renders as an empty element.
    if (Number.isNaN(value)) return;
    element.value = String(value);
  }
  private updateDirty(path: string): void {
    if (isEqual(getAtPath(this.values, path), getAtPath(this.defaultValues, path))) delete this.dirtyFields[path];
    else this.dirtyFields[path] = true;
    this.ensureFieldState(path).isDirty = !!this.dirtyFields[path];
  }
  private shouldValidateOnChange(path: string): boolean {
    if (this.options.mode === 'all') return true;
    // After a submit `reValidateMode` replaces `mode`, so every changed field is
    // re-checked, not only the ones that were invalid at submit time.
    const mode = this.isSubmitted ? this.options.reValidateMode : this.options.mode;
    if (mode === 'onChange') return true;
    if (mode === 'onTouched' && this.touchedValidationFields.has(path)) return true;
    // A field that already has an error, for example from a dependent field validation,
    // is re-checked on change so the error clears as soon as the value is corrected.
    return this.hasError(path) && this.options.reValidateMode === 'onChange';
  }
  private shouldValidateOnBlur(path: string): boolean {
    if (this.options.mode === 'all') return true;
    const mode = this.isSubmitted ? this.options.reValidateMode : this.options.mode;
    if (mode === 'onBlur') return true;
    // The first blur of an `onTouched` field validates it, so the touched check is not needed here.
    if (!this.isSubmitted && mode === 'onTouched') return true;
    return this.hasError(path) && this.options.reValidateMode === 'onBlur';
  }
  /** Whether a validation run still owns a path: no newer run covered it and the field was not unregistered or reset. */
  private isValidationCurrent(path: string, run: number, fieldVersions: Map<string, number>): boolean {
    const latestRun = Math.max(this.fullValidationRun, this.fieldValidationRuns.get(path) ?? 0);
    if (latestRun !== run) return false;
    const version = fieldVersions.get(path);
    return version === undefined
      || (this.fieldOptions.has(path) && (this.fieldValidationVersions.get(path) ?? 0) === version);
  }
  private transformValue(value: unknown, options: RegisterOptions<TInput>): unknown {
    if (options.setValueAs) return options.setValueAs(value);
    if (options.valueAsNumber) return value === '' ? Number.NaN : Number(value);
    if (options.valueAsDate) return new Date(String(value));
    return value;
  }
  private ensureFieldState(path: string): FieldState {
    return this.fieldStateStore.ensure(path, () => ({ invalid: false, isDirty: false, isTouched: false, isValidating: false, error: undefined }));
  }
  private applyFieldState(state: FieldState, error: FieldError | undefined): void {
    state.error = error;
    state.invalid = !!error;
  }
  private applyError(path: string, error: FieldError | undefined): void {
    this.isValidOverride.set(undefined);
    if (error) this.errorStore.set(path, error);
    else this.errorStore.delete(path);
    const state = this.ensureFieldState(path);
    state.error = error;
    state.invalid = !!error;
  }

  private hasError(path: string): boolean { return this.errorStore.has(path); }
}
