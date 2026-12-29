---
description: Corrige, confere, publica ou sobe os bugs globais
argument-hint: "[B-n ...] | conferir [B-n ...] | publicar L-n | subir L-n"
disable-model-invocation: true
allowed-tools: Bash(flux *) Bash(FLUX_SESSION=* flux *)
---

!`FLUX_SESSION=${CLAUDE_SESSION_ID} flux proximo --ordem bugs $ARGUMENTS || true`

Siga a ordem de trabalho acima, à risca. Se ela disser que a vez não é sua, apenas informe isso.
