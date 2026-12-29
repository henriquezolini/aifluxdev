---
description: Reproduz, classifica e registra um bug, sem corrigir
argument-hint: "descrição"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux proximo --ordem bug || true`

Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.

## O que eu pedi

$ARGUMENTS
