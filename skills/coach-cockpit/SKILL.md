---
name: coach-cockpit
description: Conversion-first application loop: inbox deadlines, active interviews, and funnel hygiene beat cold volume.
license: MIT
---
# COACH — Cockpit de Conversão

1. **Retornos e prazos antes de busca nova:** comece checando e-mails/respostas ligados a candidaturas, assessments e entrevistas ativas. Prazos e retornos sempre vencem qualquer busca por vagas novas. Após entrevista, `coach debrief` só sugere mudanças (`ledgerSuggestions`), não altera o ledger sozinho.
2. **Proteja os gates com prazo:** testes técnicos, desafios de código e respostas de recrutador têm precedência absoluta sobre candidaturas frias.
3. **Higiene do funil:** `Evaluated` não pode apodrecer — cada item registrado como `Evaluated` precisa ser decidido em até 48h (avança para `Applied` ou vira `Discarded`), ou receber uma justificativa registrada no histórico. `Applied` só existe com evidência de confirmação na tela ou por e-mail; sem evidência, fica pendente e não conta como enviada.
4. **Sem duplicatas:** antes de pontuar ou aplicar, consulte `coach track list` e compare por URL, empresa+cargo e vaga já descartada. Não repita a mesma candidatura nem reabra um descarte sem motivo novo.
5. **Score antes de aplicar:** rode `coach score --workspace <dir> --jd <file>` contra `coach-ledger.json`. `Skip` por `hardBlockers` ou `scamSignals` nunca vira candidatura; `Apply` (`>= 3.8`) e `Review` vão para decisão. Sinal de golpe é descarte imediato com aviso.
6. **Score real x portátil:** o engine pontua 0–5 (matches, lacunas `neverClaim`, hard blockers, scam); a rubrica 0–100 de `COACH.md` é heurística manual do modo sem CLI. Confira salário/localização/idioma/anos manualmente: o score não os infere.
7. **Relatório de rodada fixo:** ao terminar cada rodada, entregue exatamente estes blocos, nesta ordem:
   - **Resumo:** X enviadas | X pendentes | X descartadas | X total acumulado
   - **Preciso de você:** pendências com link, motivo e prazo (CAPTCHA, 2FA, teste, vídeo, login expirado, pergunta sem resposta)
   - **Enviadas:** empresa, cargo, nota, link e evidência de confirmação
   - **Talvez:** itens `Evaluated`/`Review` aguardando decisão ou dúvida explícita
   - **Descartadas:** motivo objetivo (`hardBlockers`, `scamSignals`, filtro, prazo)
   - **Retornos:** respostas, assessments, entrevistas e prazos ativos
   - **Ajuste sugerido:** 1 mudança concreta de filtro, ficha ou abordagem para a próxima rodada
8. **Rotina e comandos:** responda a `rodar vagas`, `pausar`, `status`, `pendências` e `mudar filtros`. Em `pausar`, interrompa a rodada com segurança e salve checkpoint; em `pendências`, mostre só o que espera decisão humana com link e prazo.
9. **Limites são obrigações do agente:** 15 candidaturas/rodada, cooldown/jitter, parada em 429 e Calibragem não são bloqueios automáticos do engine; operação em `skills/` e `COACH.md` precisa cumpri-los.
