---
description: Planeja o épico
argument-hint: "[EP-n]"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux proximo --fase planejar $ARGUMENTS || true`

Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.
