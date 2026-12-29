---
description: Registra uma mudança pedida no meio do épico
argument-hint: "EP-n o que mudar"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux proximo --ordem mudar || true`

Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.

## O que eu pedi

$ARGUMENTS
