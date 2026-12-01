import type { Ref } from 'yummies/mobx';

export type FieldValues = Record<string, unknown>;
export interface SchemaIssue {
  code?: string;
  type?: string;
  path?: Array<PropertyKey | { key: PropertyKey }>;
  message: string;
}

export interface StandardSchemaIssue {
  message: string;
  path?: readonly (PropertyKey | { readonly key: PropertyKey } | { readonly toString: () => string })[];
}

export type StandardSchemaResult<T> =
  | { value: T; issues?: undefined }
  | { value?: never; issues: readonly StandardSchemaIssue[] };

export interface StandardFormSchema<T> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardSchemaResult<T> | Promise<StandardSchemaResult<T>>;
  };
}

export type SchemaResult<T> =
  | { success: true; data: T }
  | { success: false; error: { issues: SchemaIssue[] } };

/** Safe-parse-compatible schema contract. */
export interface SafeParseFormSchema<T> {
  safeParseAsync(value: unknown): Promise<SchemaResult<T>>;
}

/** Valibot-compatible schema contract. */
export interface ValibotFormSchema<T> {
  readonly '~types'?: { readonly output: T };
  '~run': (...args: any[]) => any;
}

export interface ValibotRunResult<T> {
  success?: boolean;
  value?: T;
  issues?: SchemaIssue[];
}

/** Schema contract accepted by Form. Both Zod and Valibot schemas fit this interface. */
export type FormSchema<T> = SafeParseFormSchema<T> | ValibotFormSchema<T> | StandardFormSchema<T>;

export type SchemaOutput<S> = S extends SafeParseFormSchema<infer T>
  ? T
  : S extends StandardFormSchema<infer T>
    ? T
  : S extends { readonly '~types'?: { readonly output: infer T } }
    ? T
    : never;
/** Dot-separated path into the form value tree, for example `user.email`. */
export type FieldPath<TInput = FieldValues> = 'root' | {
  [K in Extract<keyof TInput, string>]: FieldPathForValue<K, TInput[K]>
}[Extract<keyof TInput, string>];

type FieldPathForValue<K extends string, V> =
  V extends readonly (infer I)[]
    ? I extends object
      ? K | `${K}.${number}` | `${K}.${number}.${FieldPath<I>}`
      : K | `${K}.${number}`
    : V extends ReadonlyMap<infer MapKey, infer MapValue>
      ? MapKey extends string
        ? MapValue extends object
          ? K | `${K}.${MapKey}` | `${K}.${MapKey}.${FieldPath<MapValue>}`
          : K | `${K}.${MapKey}`
        : K
      : V extends Date | RegExp | ReadonlySet<unknown>
        ? K
        : V extends object
          ? K | `${K}.${FieldPath<V>}`
          : K;

export type FieldPathValue<TInput, P extends string> =
  P extends `${infer K}.${infer Rest}`
    ? K extends keyof TInput
      ? FieldPathValue<TInput[K], Rest>
      : TInput extends readonly (infer I)[]
        ? FieldPathValue<I, Rest>
        : TInput extends ReadonlyMap<infer MapKey, infer MapValue>
          ? K extends MapKey ? FieldPathValue<MapValue, Rest> : never
          : never
    : P extends keyof TInput ? TInput[P]
      : TInput extends readonly (infer I)[]
        ? P extends `${number}` ? I : never
        : TInput extends ReadonlyMap<infer MapKey, infer MapValue>
          ? P extends MapKey ? MapValue : never
          : never;

export interface FieldError {
  type: string;
  message?: string;
  types?: Record<string, string | true | string[]>;
}

/** Result of a single field validator: pass, one message, or several messages. */
export type ValidateResult = boolean | string | string[] | undefined;

/** Checks a field value against the rest of the form values. */
export type FieldValidate<TValue = unknown, TInput extends FieldValues = FieldValues> = (
  value: TValue,
  values: TInput,
) => ValidateResult | Promise<ValidateResult>;

export type ErrorNamespacePath = 'root' | `root.${string}`;
export type GlobalErrors = FieldError & Record<string, FieldError | undefined>;

type FieldErrorTree<V> =
  V extends null | undefined
    ? never
    : V extends readonly (infer I)[]
      ? FieldError & Array<I extends object ? FieldErrors<I> : FieldError | undefined>
      : V extends ReadonlyMap<infer MapKey, infer MapValue>
        ? FieldError & (MapKey extends string ? { [K in MapKey]?: FieldErrorTree<MapValue> } : {})
        : V extends Date | RegExp | ReadonlySet<unknown>
          ? FieldError
          : V extends object
            ? FieldError & FieldErrors<V>
            : FieldError;

export type FieldErrors<TInput extends object = FieldValues> = {
  [K in keyof TInput]?: FieldErrorTree<TInput[K]>;
} & { root?: GlobalErrors };

export interface FieldState {
  invalid: boolean;
  isDirty: boolean;
  isTouched: boolean;
  isValidating: boolean;
  error?: FieldError;
}

type FieldStateValueTree<V> =
  V extends readonly (infer I)[]
    ? FieldState & Array<I extends object ? FieldStateTree<I> : FieldState | undefined>
    : V extends ReadonlyMap<infer MapKey, infer MapValue>
      ? FieldState & (MapKey extends string ? { [K in MapKey]?: FieldStateValueTree<MapValue> } : {})
      : V extends Date | RegExp | ReadonlySet<unknown>
        ? FieldState
        : V extends object
          ? FieldState & FieldStateTree<V>
          : FieldState;

export type FieldStateTree<TInput extends object = FieldValues> = {
  [K in keyof TInput]?: FieldStateValueTree<TInput[K]>;
} & { root?: FieldState };

export interface FormState<TInput extends FieldValues = FieldValues> {
  errors: FieldErrors<TInput>;
  dirtyFields: Partial<Record<FieldPath<TInput>, true>>;
  touchedFields: Partial<Record<FieldPath<TInput>, true>>;
  validatingFields: Partial<Record<FieldPath<TInput>, true>>;
  isDirty: boolean;
  isTouched: boolean;
  isValid: boolean;
  isValidating: boolean;
  isSubmitting: boolean;
  isSubmitted: boolean;
  isSubmitSuccessful: boolean;
  submitCount: number;
  disabled: boolean;
}

export interface RegisterOptions<TInput extends FieldValues = FieldValues> {
  required?: string | boolean;
  minLength?: { value: number; message?: string };
  maxLength?: { value: number; message?: string };
  min?: { value: number; message?: string };
  max?: { value: number; message?: string };
  pattern?: { value: RegExp; message?: string };
  validate?: FieldValidate<unknown, TInput> | Record<string, FieldValidate<unknown, TInput>>;
  /** Field paths re-validated whenever this field changes. */
  deps?: FieldPath<TInput> | FieldPath<TInput>[];
  valueAsNumber?: boolean;
  valueAsDate?: boolean;
  setValueAs?: (value: unknown) => unknown;
}

export interface RegisterReturn {
  name: string;
  ref: Ref<HTMLElement | null>;
  onChange: (eventOrValue: unknown) => Promise<void>;
  onBlur: () => Promise<void>;
}

export interface SetValueConfig {
  shouldValidate?: boolean;
  shouldDirty?: boolean;
  shouldTouch?: boolean;
}

export interface SetErrorConfig {
  shouldFocus?: boolean;
}

export interface TriggerConfig {
  shouldFocus?: boolean;
  shouldTouch?: boolean;
}

export interface ResetFieldOptions<TInput extends FieldValues, P extends FieldPath<TInput>> {
  keepDirty?: boolean;
  keepTouched?: boolean;
  keepError?: boolean;
  defaultValue?: FieldPathValue<TInput, P>;
}

export interface ResetOptions {
  keepDefaultValues?: boolean;
  keepValues?: boolean;
  keepDirty?: boolean;
  keepDirtyValues?: boolean;
  keepTouched?: boolean;
  keepErrors?: boolean;
  keepIsValid?: boolean;
  keepIsValidating?: boolean;
  keepIsSubmitted?: boolean;
  keepIsSubmitSuccessful?: boolean;
  keepSubmitCount?: boolean;
}

export interface FormOptions<TInput extends FieldValues, TOutput = TInput> {
  defaultValues?: Partial<TInput>;
  values?: Partial<TInput>;
  schema?: FormSchema<TInput> | FormSchema<TOutput>;
  /** A resolver may submit transformed values, so its output type is not tied to the field values type. */
  resolver?: Resolver<TInput, TOutput>;
  context?: unknown;
  mode?: 'onSubmit' | 'onChange' | 'onBlur' | 'onTouched' | 'all';
  reValidateMode?: 'onChange' | 'onBlur';
  criteriaMode?: 'firstError' | 'all';
  delayError?: number;
  shouldUseNativeValidation?: boolean;
  shouldFocusError?: boolean;
  disabled?: boolean;
  /** Called by `handleSubmit(event)` after validation passes. */
  onValid?: SubmitHandlers<TInput, TOutput>['onValid'];
  /** Called by `handleSubmit(event)` after validation fails. */
  onInvalid?: SubmitHandlers<TInput, TOutput>['onInvalid'];
}

export interface ResolverOptions<TInput extends FieldValues> {
  criteriaMode?: 'firstError' | 'all';
  fields: Record<string, RegisterOptions<TInput>>;
  names?: FieldPath<TInput>[];
  shouldUseNativeValidation?: boolean;
}

export type ResolverResult<TInput extends FieldValues, TOutput = TInput> =
  | { values: TOutput; errors: Record<string, never> }
  | { values: Record<string, never>; errors: FieldErrors<TInput> };

export type Resolver<TInput extends FieldValues = FieldValues, TOutput = TInput> = (
  values: TInput,
  context: unknown,
  options: ResolverOptions<TInput>,
) => ResolverResult<TInput, TOutput> | Promise<ResolverResult<TInput, TOutput>>;

export interface SubmitHandlers<TInput extends FieldValues, TOutput = TInput> {
  onValid: (values: TOutput, form: unknown) => void | Promise<void>;
  onInvalid?: (errors: FieldErrors<TInput>, form: unknown) => void | Promise<void>;
}

/** Minimal submit event shape accepted by `handleSubmit(event)`. */
export interface SubmitEvent {
  preventDefault(): void;
}
