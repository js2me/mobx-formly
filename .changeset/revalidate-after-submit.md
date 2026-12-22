---
"mobx-formly": minor
---

Re-validate every changed field after the first submit and let `setValue` follow `reValidateMode` once the form has been submitted. Previously a field was re-checked on change only while it already had an error, and `setValue` validated only with an explicit `shouldValidate`, so controls without registered handlers kept stale errors until the next submit. An explicit `shouldValidate` still takes precedence.
