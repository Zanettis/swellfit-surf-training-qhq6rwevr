# DÍVIDA.md — atalhos assumidos e o plano de saída

Atalho é permitido. **Atalho escondido não.** Toda vez que o projeto corta caminho, a entrada é escrita aqui no mesmo commit que a introduziu, com o motivo e a condição de saída.

Isto não é um bug tracker: o que simplesmente está quebrado vai para as Issues do GitHub. Este arquivo registra **decisões de fazer do jeito errado por enquanto**, que é diferente — é uma dívida com credor conhecido.

## Como preencher

Uma entrada por atalho, com data, o que foi cortado, o motivo real (prazo, falta de informação, dependência externa) e **o gatilho de saída** — o evento que obriga a pagar a dívida. Dívida sem gatilho nunca é paga.

## Aberta

### D01 — Produção atrás do preview

- **Data:** 2026-12-26 (detectada; origem em 2026-11-30)
- **O que foi cortado:** produção segue em `ef40b1f` enquanto o preview está em `83a56b0`. Vários commits prontos nunca foram publicados.
- **Por quê:** a publicação nunca virou um passo explícito do fluxo; o build de preview passou a ser tratado como "entregue".
- **Risco:** o aluno usa uma versão mais antiga do que a testada. Corrigir bug no preview não corrige nada para quem treina.
- **Gatilho de saída:** a primeira entrega aprovada pelo dono. Publicar deixa de ser opcional a partir dela.
- **Responsável:** Sistemas (construtor), com aprovação do Pedro.

### D06 — `.env` recriado na árvore do Skip

- **Data:** 2026-12-26
- **O que foi cortado:** a plataforma do Skip recria o `.env` na árvore de trabalho e bloqueia sua remoção (`preventAI` inclui `.env*`). O arquivo não é mais rastreado pelo Git, mas continua existindo no ambiente de build.
- **Por quê:** proteção da plataforma, não escolha do projeto.
- **Risco:** baixo — o arquivo não vai mais para o repositório, que era o risco real. Ele sobrevive apenas dentro do Skip, que já tem as mesmas variáveis configuradas.
- **Gatilho de saída:** quando o Skip permitir editar/remover `.env` da árvore, ou quando as variáveis da plataforma forem a única fonte.
- **Responsável:** nenhum — depende da plataforma.

### D07 — GitHub parado na 0.0.55 (sincronização não acontece)

- **Data:** 2026-12-26
- **O que foi cortado:** o repositório `Zanettis/swellfit-surf-training-qhq6rwevr` está no commit `83a56b0` (versão 0.0.55). As versões 0.0.56, 0.0.57 e 0.0.58 existem só no Skip: `REGRAS.md`, `DÍVIDA.md`, `vitest.*`, `tests/` e `src/pages/checkin-logic.ts` **não estão no GitHub**, e o `App.tsx` de lá ainda tem as rotas duplicadas.
- **Por quê:** a sincronização Skip → GitHub não rodou desde 26/11. O espelho é automático e não há ferramenta no MCP que a force.
- **Risco:** alto. Quem clonar o repositório trabalha com código de 3 versões atrás, e a suíte de testes não existe para ninguém fora do Skip. Pior: os commits feitos direto no GitHub (D02) criaram **divergência** — `main` agora tem três commits sobre `83a56b0` que o Skip não conhece, e o próximo sync pode falhar ou sobrescrever.
- **Gatilho de saída:** imediato. Conferir a integração GitHub nas configurações do projeto no Skip e forçar a sincronização; se ela não existir mais, decidir se o espelho é mantido ou desligado.
- **Responsável:** Pedro (acesso às configurações do Skip) e Sistemas (verificar o resultado).

### D03 — Sem CI no GitHub

- **Data:** 2026-12-26
- **O que foi cortado:** não há `.github/workflows`. Nenhum push roda lint, typecheck nem os testes.
- **Por quê:** o projeto nasceu dentro do Skip, que não oferece CI por repositório.
- **Risco:** a suíte existe e ninguém a executa fora da máquina de quem lembrar. Regressão entra sem aviso.
- **Gatilho de saída:** o primeiro pull request com contribuição externa, ou o primeiro mês com mais de uma pessoa mexendo.
- **Responsável:** Sistemas.

### D04 — `npm test` do Skip não roda a suíte

- **Data:** 2026-12-26
- **O que foi cortado:** a suíte nova roda com `npx vitest run`, mas o script `test` do `package.json` continua sendo o stub `echo "there are no tests" && exit 0`. O `package.json` é bloqueado para edição por IA.
- **Por quê:** restrição da plataforma, não escolha.
- **Risco:** quem confiar no `npm test` recebe verde falso. A suíte protege só quando chamada pelo comando certo.
- **Gatilho de saída:** o Pedro liberar o `package.json` para edição, ou exportar o projeto para rodar fora do Skip.
- **Responsável:** Pedro (liberar) e Sistemas (ajustar o script e instalar as dependências de teste).

### D05 — Árvore de rotas duplicada no `App.tsx`

- **Data:** 2026-12-26
- **O que foi cortado:** os branches `if (session)` e `if (hasCompletedFunnel())` retornam a mesma árvore de seis rotas, copiada.
- **Por quê:** duas necessidades diferentes resolvidas com dois blocos em vez de um.
- **Risco:** uma rota nova entra em um branch e esquece o outro; o bug aparece só para quem não está logado.
- **Gatilho de saída:** a próxima mudança em rota. Extrair a árvore para um componente único.
- **Responsável:** Sistemas.

## Paga

### D02 — `.env` versionado em repositório público — PAGA em 2026-12-26

- **O que era:** o `.gitignore` ignorava `.env*` e depois forçava o rastreio com `!.env`. O arquivo com URL e publishable key estava no GitHub público, criado por conveniência de setup na criação do projeto.
- **O que foi feito:** `.env` removido do rastreamento no GitHub (commit 1d81cf9); `!.env` retirado do `.gitignore`; `.env.example` criado documentando as variáveis, sem valores.
- **Resta:** a chave antiga continua legível no histórico (commits anteriores). Sem impacto, porque é a `publishable`; se algum dia uma chave secreta entrar, terá de ser rotacionada, não apenas removida.

### D05 — Árvore de rotas duplicada no `App.tsx` — PAGA em 2026-12-26

- **O que era:** os branches `if (session)` e `if (hasCompletedFunnel())` devolviam a mesma árvore de seis rotas, copiada — risco de uma rota nova entrar em um e faltar no outro.
- **O que foi feito:** as duas cópias viraram uma; `AppRoutes()` é declarado uma vez e usado por `if (session || hasCompletedFunnel())`.
- **Verificado:** typecheck, lint e build limpos; nenhuma rota alterada, nenhum comportamento novo.
