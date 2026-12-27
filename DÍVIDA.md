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
- **Risco:** baixo — o arquivo não vai mais para o repositório, que era o risco real.
- **Gatilho de saída:** quando o Skip permitir editar/remover `.env` da árvore, ou quando as variáveis da plataforma forem a única fonte.
- **Responsável:** nenhum — depende da plataforma.

### D09 — Sem rotação de segredo do aparelho

- **Data:** 2026-12-26
- **O que foi cortado:** `register_device_secret` usa `ON CONFLICT DO NOTHING`. Um aparelho que já registrou segredo não consegue trocá-lo. Se o `localStorage` for limpo mas o `device_id` sobreviver (restore seletivo de backup de navegador), o aparelho perde a capacidade de provar posse do próprio histórico.
- **Por quê:** a primeira versão da correção precisava de um caminho sem janela de troca, e não havia tempo de desenhar rotação com segurança.
- **Risco:** baixo no uso normal (limpar o `localStorage` normalmente apaga o `device_id` também, e aí o aparelho é novo). Real no cenário de restore parcial.
- **Gatilho de saída:** o primeiro relato de aluno que perdeu acesso ao próprio histórico, ou a próxima mudança no fluxo de autenticação.
- **Responsável:** Sistemas.

### D11 — Deploy "de sucesso" não prova que o app abre

- **Data:** 2026-12-26 (descoberta ao publicar a 0.0.64)
- **O que foi cortado:** a publicação reporta sucesso e a versão fica correta, mas nada verifica que a aplicação **abre**. A 0.0.64 foi publicada com `ok: true` e a página entregava tela preta, porque as variáveis do Supabase não estavam configuradas e o app morria no primeiro instante. O mesmo valia para a 0.0.56, que estava no ar antes.
- **Por quê:** eu tratei "publicado" como "funcionando". O pipeline do Skip roda setup, análise estática, build e integrações — nenhum passo abre o app no navegador.
- **Risco:** qualquer mudança de configuração de ambiente derruba a produção com o painel dizendo que está tudo bem. Foi o que aconteceu, e ninguém é avisado.
- **Gatilho de saída:** um teste de fumaça depois de cada publicação — abrir a URL de produção, confirmar que o app monta (`#root` com conteúdo) e que a API do Supabase responde 200. Fazer isso **sempre**, e registrar o resultado na entrega.
- **Responsável:** Sistemas.

---

## Paga

### D01 — Produção atrás do preview — PAGA em 2026-12-26

- **O que era:** produção servia `f515892` (0.0.56) enquanto o preview já estava na 0.0.63. As correções de D02, D05 e da issue #1 não estavam no ar.
- **O que foi feito:** o Pedro aprovou a publicação e a **0.0.64** (`4d0304f`) foi ao ar; a **0.0.67** levou a correção do ambiente.
- **Verificado:** app publicado abre em `/onboarding` com o conteúdo montado e a API do Supabase respondendo 200 sob RLS. Dados intactos: 15 treinos, 9 séries, 2 estados, 4 contas, 0 linhas órfãs.

### D02 — `.env` versionado em repositório público — PAGA em 2026-12-26

- **O que era:** o `.gitignore` ignorava `.env*` e depois forçava o rastreio com `!.env`. O arquivo com URL e publishable key estava no GitHub público.
- **O que foi feito:** `.env` removido do rastreamento (commit `1d81cf9`); `!.env` retirado do `.gitignore`; `.env.example` criado documentando as variáveis, sem valores.
- **Verificado:** o `.env` não aparece em `git ls-tree` do `HEAD`.

### D05 — Árvore de rotas duplicada no `App.tsx` — PAGA em 2026-12-26

- **O que era:** os branches `if (session)` e `if (hasCompletedFunnel())` devolviam a mesma árvore de seis rotas, copiada — risco de uma rota nova entrar em um e faltar no outro.
- **O que foi feito:** as duas cópias viraram uma; `AppRoutes()` é declarado uma vez e usado por `if (session || hasCompletedFunnel())`.
- **Verificado:** typecheck, lint e build limpos; nenhuma rota alterada.

### D07 — GitHub parado na 0.0.55 — PAGA em 2026-12-26

- **O que era:** o repositório estava em `83a56b0` (0.0.55) desde 26/11, e os commits feitos direto no GitHub tinham criado divergência sobre aquela base.
- **O que foi feito:** o Pedro rodou a sincronização no Skip. O resultado foi um merge preservando os dois históricos.
- **Verificado:** clonando o repositório do zero — a fundação está presente e **os 68 testes passam a partir do clone**.

### D08 — Modo legado na adoção de histórico — PAGA em 2026-12-26

- **O que era:** a primeira versão da correção da issue #1 ainda adotava as linhas de um aparelho **sem segredo registrado** só com o `device_id`. O Revisor apontou que isso mantinha a issue #1 aberta.
- **Por que foi fechada:** medido antes de fechar — **0 linhas órfãs**, **0 segredos registrados**, 15 treinos e 9 séries todos com dono. Não existia dado a proteger.
- **O que foi feito:** `claim_anonymous_history` agora lança exceção quando o aparelho não tem segredo registrado.
- **Verificado:** no schema isolado — aparelho sem segredo é recusado e as linhas continuam órfãs.

### D10 — Migrations da issue #1 fora do repositório — PAGA em 2026-12-26

- **O que era:** a tabela `device_claims`, as funções, os triggers e a coluna `device_verified` foram aplicados **direto no banco**, sem existir em `supabase/migrations/`. Um ambiente limpo recriaria o banco sem a correção, em silêncio.
- **O que foi feito:** `supabase/migrations/20261226220000_issue1_device_ownership_proof.sql`, escrito a partir de `pg_get_functiondef` — a definição real lida do banco, não de memória.
- **Verificado:** executada **do zero num schema vazio** — tabela, coluna, funções, 2 triggers, 2 checks e o guarda de sessão. Conferida contra o banco real: 4 colunas, 2 `device_verified`, 2 triggers, 2 constraints, RLS ligada com 0 policies, 1 única versão de `claim_anonymous_history`.
