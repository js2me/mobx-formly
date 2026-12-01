# mobx-formly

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
