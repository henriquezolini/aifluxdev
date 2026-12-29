---
description: Atende um pedido livre sobre um épico ou os bugs globais, sem sair do fluxo
argument-hint: "S-n | EP-n o que você quer | bugs o que você quer"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux proximo --ordem pedir || true`

Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.

## O que eu pedi

$ARGUMENTS
