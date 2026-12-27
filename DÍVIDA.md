# DÍVIDA.md — atalhos assumidos e o plano de saída

Atalho é permitido. **Atalho escondido não.** Toda vez que o projeto corta caminho, a entrada é escrita aqui no mesmo commit que a introduziu, com o motivo e a condição de saída.

Isto não é um bug tracker: o que simplesmente está quebrado vai para as Issues do GitHub. Este arquivo registra **decisões de fazer do jeito errado por enquanto**, que é diferente — é uma dívida com credor conhecido.

## Como preencher

Uma entrada por atalho, com data, o que foi cortado, o motivo real (prazo, falta de informação, dependência externa) e **o gatilho de saída** — o evento que obriga a pagar a dívida. Dívida sem gatilho nunca é paga.

---

## Aberta

### D03 — Sem CI no GitHub

- **Data:** 2026-12-26
- **O que foi cortado:** não há `.github/workflows`. Nenhum push roda lint, typecheck nem os testes.
- **Por quê:** o projeto nasceu dentro do Skip, que não oferece CI por repositório.
- **Risco:** a suíte existe e ninguém a executa fora da máquina de quem lembrar. Regressão entra sem aviso.
- **Gatilho de saída:** o primeiro pull request com contribuição externa, ou o primeiro mês com mais de uma pessoa mexendo.
- **Responsável:** Sistemas.

### D04 — `npm test` do Skip não roda a suíte

- **Data:** 2026-12-26
- **O que foi cortado:** a suíte roda com `npx vitest run`, mas o script `test` do `package.json` continua sendo o stub `echo "there are no tests" && exit 0`. O `package.json` é bloqueado para edição por IA.
- **Por quê:** restrição da plataforma, não escolha.
- **Risco:** quem confiar no `npm test` recebe verde falso. A suíte protege só quando chamada pelo comando certo.
- **Gatilho de saída:** o Pedro liberar o `package.json` para edição, ou exportar o projeto para rodar fora do Skip.
- **Responsável:** Pedro (liberar) e Sistemas (ajustar o script e instalar as dependências de teste).

### D06 — `.env` recriado na árvore do Skip

- **Data:** 2026-12-26
- **O que foi cortado:** a plataforma do Skip recria o `.env` na árvore de trabalho e bloqueia sua remoção (`preventAI` inclui `.env*`). O arquivo não é mais rastreado pelo Git, mas continua existindo no ambiente de build.
- **Por quê:** proteção da plataforma, não escolha do projeto.
- **Risco:** baixo — o arquivo não vai mais para o repositório, que era o risco real. Ele sobrevive apenas dentro do Skip, que já tem as mesmas variáveis configuradas.
- **Gatilho de saída:** quando o Skip permitir editar/remover `.env` da árvore, ou quando as variáveis da plataforma forem a única fonte.
- **Responsável:** nenhum — depende da plataforma.

### D09 — Sem rotação de segredo do aparelho

- **Data:** 2026-12-26
- **O que foi cortado:** `register_device_secret` usa `ON CONFLICT DO NOTHING`. Um aparelho que já registrou segredo não consegue trocá-lo. Se o `localStorage` for limpo mas o `device_id` sobreviver (restore seletivo de backup de navegador), o aparelho perde a capacidade de provar posse do próprio histórico.
- **Por quê:** a primeira versão da correção precisava de um caminho sem janela de troca, e não havia tempo de desenhar rotação com segurança.
- **Risco:** baixo no uso normal (limpar o `localStorage` normalmente apaga o `device_id` também, e aí o aparelho é novo). Real no cenário de restore parcial.
- **Gatilho de saída:** o primeiro relato de aluno que perdeu acesso ao próprio histórico, ou a próxima mudança no fluxo de autenticação.
- **Responsável:** Sistemas.

---

## Paga

### D01 — Produção atrás do preview — PAGA em 2026-12-26

- **O que era:** produção servia `f515892` (0.0.56) enquanto o preview já estava na 0.0.63. As correções de D02, D05 e da issue #1 não estavam no ar.
- **Por quê:** a publicação nunca virou um passo explícito do fluxo; o build de preview passou a ser tratado como "entregue".
- **O que foi feito:** o Pedro aprovou a publicação e a **0.0.64** (`4d0304f`) foi ao ar.
- **Verificado:** `lastPublishedRef` = `4d0304f`. Dados intactos depois da publicação: 15 treinos, 9 séries, 2 estados, 4 contas, 0 linhas órfãs.

### D02 — `.env` versionado em repositório público — PAGA em 2026-12-26

- **O que era:** o `.gitignore` ignorava `.env*` e depois forçava o rastreio com `!.env`. O arquivo com URL e publishable key estava no GitHub público, criado por conveniência de setup.
- **O que foi feito:** `.env` removido do rastreamento (commit `1d81cf9`); `!.env` retirado do `.gitignore`; `.env.example` criado documentando as variáveis, sem valores.
- **Verificado:** o `.env` não aparece em `git ls-tree` do `HEAD`, e o build do Skip funciona sem ele — as duas variáveis estão configuradas na plataforma.

### D05 — Árvore de rotas duplicada no `App.tsx` — PAGA em 2026-12-26

- **O que era:** os branches `if (session)` e `if (hasCompletedFunnel())` devolviam a mesma árvore de seis rotas, copiada — risco de uma rota nova entrar em um e faltar no outro.
- **O que foi feito:** as duas cópias viraram uma; `AppRoutes()` é declarado uma vez e usado por `if (session || hasCompletedFunnel())`.
- **Verificado:** typecheck, lint e build limpos; nenhuma rota alterada, nenhum comportamento novo.

### D07 — GitHub parado na 0.0.55 — PAGA em 2026-12-26

- **O que era:** o repositório estava em `83a56b0` (0.0.55) desde 26/11. As versões 0.0.56 a 0.0.59 existiam só no Skip, e os commits feitos direto no GitHub (D02) tinham criado divergência sobre aquela base — risco de o próximo sync falhar ou sobrescrever.
- **O que foi feito:** o Pedro rodou a sincronização no Skip. O resultado foi um merge do commit local (`1d81cf9`) para o `main`, preservando os dois históricos. Nada foi sobrescrito.
- **Verificado:** clonando o repositório do zero — a fundação está presente, o `.env` não está rastreado, o `App.tsx` já tem `AppRoutes()` e **os 68 testes passam a partir do clone**.
- **Aprendizado:** a sincronização do Skip existe, reconcilia divergência por merge e não precisa ser desligada nem recriada. Basta rodá-la quando a cópia envelhecer — e conferir depois, porque o relógio dela não é automático.

### D08 — Modo legado na adoção de histórico — PAGA em 2026-12-26

- **O que era:** a primeira versão da correção da issue #1 ainda adotava as linhas de um aparelho **sem segredo registrado** só com o `device_id`, para o cliente 0.0.56 não perder o histórico pré-conta. O Revisor apontou que isso mantinha a issue #1 aberta: o caminho sem prova continuava valendo para qualquer aparelho novo.
- **Por que foi fechada:** medido antes de fechar — **0 linhas órfãs** em `workout_history` e em `rep_logs`, **0 segredos registrados**, 15 treinos e 9 séries todos com dono, 4 contas. Não existia dado a proteger, então o ramo não tinha razão de existir.
- **O que foi feito:** `claim_anonymous_history` agora lança exceção quando o aparelho não tem segredo registrado. Sem exceção, sem modo legado.
- **Verificado:** no schema isolado — aparelho sem segredo registrado é recusado e as linhas continuam órfãs (cenários 3 e 4).

### D10 — Migrations da issue #1 fora do repositório — PAGA em 2026-12-26

- **O que era:** a tabela `device_claims`, as funções, os triggers e a coluna `device_verified` foram aplicados **direto no banco durante a correção da issue #1**, sem existir em `supabase/migrations/`. O repositório mostrava só as 7 migrations antigas.
- **Por quê:** eu apliquei pelo caminho que o banco aceitava na hora, em vez de escrever o arquivo primeiro. Atalho meu, não da plataforma.
- **Risco (por que era grave):** um ambiente limpo — clone do repositório, outro projeto Supabase, restore de backup — recriaria o banco **sem** `device_claims` nem os triggers. O app quebraria na adoção de histórico, e a correção da issue #1 desapareceria em silêncio.
- **O que foi feito:** `supabase/migrations/20261226220000_issue1_device_ownership_proof.sql` escrito a partir da definição real das funções lida do banco (`pg_get_functiondef`), não de memória.
- **Verificado:** a migration foi executada **do zero num schema vazio** — tabela, coluna, funções, 2 triggers, 2 checks e o guarda de sessão funcionando. Conferido contra o banco real: 4 colunas em `device_claims`, 2 colunas `device_verified`, 2 triggers, 2 constraints, RLS ligada com 0 policies, 1 única versão de `claim_anonymous_history`.
- **Resta:** a segunda migration (a que fechou o modo legado) foi consolidada nesta — o arquivo já nasce sem modo legado, que é o estado final correto.
