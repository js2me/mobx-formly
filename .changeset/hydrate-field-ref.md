---
"mobx-formly": minor
---

Render the stored field value when a field ref attaches. `register(name).ref` and `ref(name)` now write the current `values` entry into a newly attached text-like element and restore `checked` on a single checkbox, so an input that unmounts and mounts again shows the stored value instead of mounting empty. Radio inputs, checkbox groups, file inputs, and multiple selects are not hydrated: a group registers several inputs under one field name, which needs a ref collection per path.
