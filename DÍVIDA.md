# DÍVIDA.md — atalhos assumidos e o plano de saída

Atalho é permitido. **Atalho escondido não.** Toda vez que o projeto corta caminho, a entrada é escrita aqui no mesmo commit que a introduziu, com o motivo e a condição de saída.

Isto não é um bug tracker: o que simplesmente está quebrado vai para as Issues do GitHub. Este arquivo registra **decisões de fazer do jeito errado por enquanto**, que é diferente — é uma dívida com credor conhecido.

## Como preencher

Uma entrada por atalho, com data, o que foi cortado, o motivo real (prazo, falta de informação, dependência externa) e **o gatilho de saída** — o evento que obriga a pagar a dívida. Dívida sem gatilho nunca é paga.

---

## Aberta

### D01 — Produção atrás do preview

- **Data:** 2026-12-26 (detectada; origem em 2026-11-30)
- **O que foi cortado:** produção segue em `f515892` (0.0.56) enquanto o preview está em `8ed0ac0` (0.0.59). As correções de D02 e D05 não estão no ar.
- **Por quê:** a publicação nunca virou um passo explícito do fluxo; o build de preview passou a ser tratado como "entregue".
- **Risco:** o aluno usa uma versão mais antiga do que a testada. Corrigir bug no preview não corrige nada para quem treina.
- **Gatilho de saída:** uma aprovação explícita do Pedro para publicar.
- **Responsável:** Sistemas (construtor), com aprovação do Pedro.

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

### D08 — Modo legado na adoção de histórico (cliente antigo)

- **Data:** 2026-12-26
- **O que foi cortado:** a função `claim_anonymous_history` ainda adota as linhas de um aparelho **sem segredo registrado** apenas com o `device_id`. Isso existe para que o aluno que está na 0.0.56 (produção) não perca o histórico pré-conta ao publicar a issue #1.
- **Por quê:** compatibilidade com o cliente publicado, que não sabe mandar segredo.
- **Risco:** o furo da issue #1 continua aberto **para aparelho que nunca registrou segredo**. Quem tiver o UUID de um aparelho antigo que nunca fez login depois da correção ainda consegue adotar o histórico dele.
- **Gatilho de saída:** quando a versão com a correção estiver em produção há tempo suficiente para todo aparelho ativo ter passado por um login (estimativa: 2 semanas após a publicação), fechar o ramo legado e lançar exceção para aparelho sem segredo.
- **Responsável:** Sistemas, com aprovação do Pedro para publicar.

### D09 — Sem rotação de segredo do aparelho

- **Data:** 2026-12-26
- **O que foi cortado:** `register_device_secret` usa `ON CONFLICT DO NOTHING`. Um aparelho que já registrou segredo não consegue trocá-lo. Se o `localStorage` for limpo mas o `device_id` sobreviver (restore seletivo, backup parcial), o aparelho perde a capacidade de provar posse do próprio histórico.
- **Por quê:** a primeira versão da correção precisava de um caminho sem janela de troca, e não havia tempo de desenhar rotação com segurança.
- **Risco:** baixo no uso normal (limpar o `localStorage` normalmente apaga o `device_id` também). Real no cenário de restore parcial.
- **Gatilho de saída:** o primeiro relato de aluno que perdeu acesso ao próprio histórico, ou a próxima mudança no fluxo de autenticação.
- **Responsável:** Sistemas.

### D06 — `.env` recriado na árvore do Skip

- **Data:** 2026-12-26
- **O que foi cortado:** a plataforma do Skip recria o `.env` na árvore de trabalho e bloqueia sua remoção (`preventAI` inclui `.env*`). O arquivo não é mais rastreado pelo Git, mas continua existindo no ambiente de build.
- **Por quê:** proteção da plataforma, não escolha do projeto.
- **Risco:** baixo — o arquivo não vai mais para o repositório, que era o risco real. Ele sobrevive apenas dentro do Skip, que já tem as mesmas variáveis configuradas.
- **Gatilho de saída:** quando o Skip permitir editar/remover `.env` da árvore, ou quando as variáveis da plataforma forem a única fonte.
- **Responsável:** nenhum — depende da plataforma.

---

## Paga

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
- **Verificado:** clonando o repositório do zero — `REGRAS.md`, `DÍVIDA.md`, `vitest.config.ts`, `vitest.setup.ts`, os 3 arquivos em `tests/` e `src/pages/checkin-logic.ts` estão presentes; o `.env` não está rastreado; o `App.tsx` já tem `AppRoutes()`; **os 68 testes passam a partir do clone**; typecheck e build limpos.
- **Aprendizado:** a sincronização do Skip existe, reconcilia divergência por merge e não precisa ser desligada nem recriada. Basta rodá-la quando a cópia envelhecer — e conferir depois, porque o relógio dela não é automático.
