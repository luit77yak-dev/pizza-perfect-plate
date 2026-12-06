# BRASA 77 — demonstração operacional isolada (candidata, NÃO ATIVADA)

Host final: `https://mvp.neroxa.ia.br`. Modelo visual aprovado permanece publicado até a conclusão da integração; não substituir DNS ou domínio neste estágio.

## Escopo e desenho

- Reutilizar o runtime Food do próprio repositório, não implementar um segundo backend fictício e não ligar o site estático diretamente ao Supabase comercial.
- Projeto PostgreSQL/Supabase independente, organização e instância exclusivas de demonstração, domínio exato e dados sintéticos. Sem copiar clientes, credenciais ou pagamentos de produção.
- Composição Worker exclusiva com admissão assinada e bindings próprios. Nenhum binding do gateway financeiro real. O Pix da demonstração representa uma confirmação sintética, não uma cobrança.
- Preservar o BRASA 77 visual (marca, imagens, edição do site) e adaptar as ações ao contrato real do Food. O catálogo da origem deve fornecer UUIDs reais da instância demo, preços, disponibilidade, grupos de adicionais e zonas de entrega. O cliente não escolhe a instância por parâmetro.
- Checkout usa a origem do MVP, contrato GROUP_ADDONS_V1, idempotência e capacidades privadas conforme commercial-checkout-client. Não guardar telefone, endereço, tokens de tracking ou de alteração em localStorage; capacidades permanecem em memória. Preço total é conferido pelo servidor.
- Gestão de pedidos usa private-order-transport e sessão autorizada de demonstração; a identidade e o isolamento da instância têm de ser verificados no servidor. Edição da vitrine exige operação autenticada/escopada de configuração, não uma mutação pública genérica.
- A rastreabilidade de pedidos reutiliza o canal de tracking privado; a interface deve mapear RECEIVED, CONFIRMED, PREPARING, READY, OUT_FOR_DELIVERY, DELIVERED e CANCELLED sem inventar estados de backend.

## Gate preparatório

`demo-target.mjs` é uma fronteira preparatória, server-only, não conectada ao runtime. Exige projeto demo diferente do comercial, marcador lido da conexão DB efetiva, domínio / instância / organização fixados pelo servidor, admissão vigente e gateway ausente. Integrar o gate na composição real e manter a mesma conexão verificada para toda operação. A configuração de pagamento não substitui a ausência física de bindings e rotas de gateway. Não expor a leitura do marcador nem aceitar o alvo por input do navegador.

`node --test audits/demo-runtime/demo-target.test.mjs` — 13 testes locais da fronteira, não homologação operacional.

## Checkpoint de bloqueio e próximos passos

1. Escolher e admitir projeto DB exclusivo (não usar ambiente comercial, nem reabrir LAB de custódia sem autorização).
2. Instalar apenas o pacote SQL Food comercial validado e as extensões necessárias no banco vazio isolado; provar marcador, grants, catálogo, autorização de administração, idempotência e tracking. Sem migrações no ambiente comercial.
3. Criar seed sintético de BRASA 77 e validar encaixe dos contratos. Transferir assets e UI aprovados preservando o estilo da loja e o painel; mapear edição às operações autorizadas.
4. Compor candidato Worker dedicado sem gateway real, validar contrato de Pix sintético isolado, deploy privado/preview, testar ponta a ponta (catálogo, pedido, status, frete, configuração, acesso cruzado negado, idempotência, ausência de tráfego/pagamentos comerciais).
5. Somente após evidência e admissão, vincular o host definitivo MVP; conservar publicação anterior como rollback. Master recebe apenas os atalhos comerciais.

Esta PR não muda runtime, SQL, DNS, dados nem produção. Não é autorização de deploy ou de acesso público.
