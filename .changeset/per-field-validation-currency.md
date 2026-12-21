---
"mobx-formly": minor
---

Supersede validation results per field instead of per form. When several fields were validated in the same tick, for example by consecutive `setValue` calls with `shouldValidate`, only the last run applied its errors and the other fields kept stale errors until the next full validation; `validatingFields` also stayed set for them. A newer run now supersedes an older one only for the fields it covered.
