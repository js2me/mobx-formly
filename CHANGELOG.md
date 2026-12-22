# mobx-formly

## 0.4.0

### Minor Changes

- e838696: Render the stored field value when a field ref attaches. `register(name).ref` and `ref(name)` now write the current `values` entry into a newly attached text-like element and restore `checked` on a single checkbox, so an input that unmounts and mounts again shows the stored value instead of mounting empty. Radio inputs, checkbox groups, file inputs, and multiple selects are not hydrated: a group registers several inputs under one field name, which needs a ref collection per path.
- e838696: Supersede validation results per field instead of per form. When several fields were validated in the same tick, for example by consecutive `setValue` calls with `shouldValidate`, only the last run applied its errors and the other fields kept stale errors until the next full validation; `validatingFields` also stayed set for them. A newer run now supersedes an older one only for the fields it covered.
- e838696: Re-validate every changed field after the first submit and let `setValue` follow `reValidateMode` once the form has been submitted. Previously a field was re-checked on change only while it already had an error, and `setValue` validated only with an explicit `shouldValidate`, so controls without registered handlers kept stale errors until the next submit. An explicit `shouldValidate` still takes precedence.

## 0.3.0

### Minor Changes

- 9c8ea98: Support distinct form input and validated output types, so schema-transformed values are typed correctly by `submit()` and `handleSubmit()`.

## 0.2.0

### Minor Changes

- 0e0ee38: added `form.submit()` which resolves with validated values or throws `FormValidationError`
  added `handleSubmit(event?)` overload (bound) that calls `preventDefault()` and submits with `onValid` / `onInvalid` from form options

## 0.1.2

### Patch Changes

- 33b0453: fixed typings for array fields

## 0.1.1

### Patch Changes

- d0165ec: fix rerenders in react after submit

## 0.1.0

### Minor Changes

- 0025ea5: Add advanced validation support: `onTouched`, `criteriaMode: 'all'`, custom resolvers with context, delayed errors, native validity reporting, and Standard Schema validation.
  
  Also fixes field state updates for paths that were never registered (for example schema issues mapped to `root`): the first state creation mutated a disconnected object, so `fieldState` changes were dropped until a later update touched the same path.
- 47bf868: Submit schema- and resolver-transformed values through `handleSubmit`, reconcile dirty fields and validate the complete form after sync or async `mutate`, warm up `isValid` with a schema-driven validation pass, support `deps` plus named `validate` record in register options, add configurable field reset and validation focus behavior, expose `isValidating`, typed root error namespaces, and typed string-keyed Map paths
- 8b152a2: Expose reactive `form.defaultValues` publicly
- 8b152a2: Add `keepValues`, `keepDirtyValues`, and `keepIsValid` reset options
- 8b152a2: Add `keepIsValidating` and `keepIsSubmitSuccessful` reset options; `keepIsSubmitted` no longer keeps `isSubmitSuccessful`
- 208d6e9: Add optional `shouldFocus` config to `setError`

## 0.0.3

### Patch Changes

- 4f3a56d: fix build

## 0.0.2

### Patch Changes

- c21f4f3: rework fieldState errors (no flatten paths)

## 0.0.1

### Patch Changes

- 7692026: Add optional schema validation support for Zod and Valibot.
