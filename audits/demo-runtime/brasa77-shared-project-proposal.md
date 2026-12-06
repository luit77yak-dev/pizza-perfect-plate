# BRASA 77 — Proposta de modalidade DEMO no Supabase compartilhado

Status: proposta de arquitetura para revisão; não é autorização de publicação. Não substitui nem altera demo-target.mjs, que continua exigindo projeto separado. Não altera o Master V13.

## Decisão solicitada
Usar o projeto Supabase comercial existente, com isolamento explícito do estabelecimento demonstrativo. A implementação atual exige assinatura ACTIVE, job COMPLETED e structural readiness para uma instância FOOD ACTIVE. TRIAL não satisfaz a condição. Não forjar pagamentos, contratos, assinatura ativa ou job concluído para contornar essa regra.

## Implementação proposta
1. Modelar uma concessão de demonstração própria (identidade de estabelecimento imutável, modo DEMO, vigência e revogação), sem vínculo financeiro. Separar seu ciclo de vida do comercial.
2. Rever explicitamente a fronteira de isolamento compartilhado: role dedicada de menor privilégio, operações restritas à instância e à sessão autorizada, autorização no servidor em cada chamada, auditoria, limites e expiração. Não conceder acesso geral às tabelas comerciais nem usar service_role no navegador. Se a fronteira não for demonstrável, manter a arquitetura de projeto separado já testada.
3. Reutilizar os contratos e código Food onde compatíveis (GROUP_ADDONS_V1, catálogo, checkout, tracking e gestão). Integrar por runtime dedicado, sem bindings/rotas/credenciais do gateway real. Não enfraquecer o gate comercial nem ativar o runtime existente por exceção informal.
4. Pagamento demonstrativo tem evento e recibo próprios, não é confirmação financeira. Não escrever em registros de cobrança, Orders financeiros, Webhook ou Mercado Pago. A simulação deve ser identificada no recibo e no painel.
5. Preservar o layout publicado. Provisionar dados fictícios e testar a UI em ambiente de teste antes do vínculo definitivo do domínio.

## Critérios antes de qualquer implantação
- Cliente A, cliente B e demo não conseguem ler/mutar dados uns dos outros, inclusive IDs alterados, usuário anônimo, listas, tracking, editor e reset.
- Sessões demonstrativas separadas; expiração, revogação, quota, idempotência, concorrência e rollback demonstrados.
- Comparar regras comerciais antes/depois; nenhuma alteração de saldo, contrato, assinatura, job ou cobrança dos clientes reais.
- Nenhuma rede para o gateway real; recibo de simulação nunca é interpretado como Pix pago.
- Código e banco testados em ambiente descartável, revisão independente da fronteira e autorização própria de publicação. Site atual permanece intacto.
