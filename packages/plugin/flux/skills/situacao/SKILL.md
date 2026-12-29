---
description: Mostra os épicos abertos e de quem é a vez
argument-hint: "[EP-n]"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux situacao $ARGUMENTS || true`

Apenas informe a situação acima, em poucas linhas. Não mude nada.
