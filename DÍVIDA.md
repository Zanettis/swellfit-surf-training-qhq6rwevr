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

### D02 — `.env` versionado em repositório público

- **Data:** 2026-12-26
- **O que foi cortado:** o `.gitignore` ignora `.env*` e depois força o rastreio com `!.env`. O arquivo com URL e publishable key está no GitHub público.
- **Por quê:** conveniência de setup na criação do projeto pelo Skip.
- **Risco hoje:** baixo — a chave é `publishable`, pública por desenho. **Risco amanhã:** alto — o mesmo arquivo é o lugar natural para uma chave de serviço, e ela vazaria do mesmo jeito.
- **Gatilho de saída:** imediato, na primeira mudança que tocar configuração. Remover o `!.env`, tirar o arquivo do índice (`git rm --cached`) e documentar as variáveis no README.
- **Responsável:** Sistemas.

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

_(nada ainda — a primeira entrada paga aparece aqui com a data)_
