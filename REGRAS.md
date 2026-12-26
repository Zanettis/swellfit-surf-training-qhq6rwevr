# REGRAS.md — a constituição do SwellFit

Este arquivo é a lei do projeto. Todo agente que escreve código aqui — humano ou IA — segue estas regras. O Revisor bloqueia uma mudança que as fira, e o motivo do bloqueio é o número da regra, não o gosto de quem revisou.

**Por que existe:** o projeto cresceu rápido e a borda apodreceu enquanto o núcleo ficou bom. Esta lista é o que impede que a próxima mudança rápida seja também a próxima gambiarra.

**Como mudar uma regra:** proponha em uma issue, explique o caso que a regra atual não cobre, e registre a decisão em `docs/adr/`. Regra que atrapalha sem motivo é removida — regra ignorada em silêncio é o pior dos dois.

---

## Dados

**R1 — Uma regra, um lugar.**
Cada regra de negócio existe em um único módulo. Se a mesma decisão aparece em dois arquivos, um deles está errado.
_Motivo:_ duas cópias divergem no primeiro ajuste. Exemplo real: a lógica do check-in vivia dentro do componente; agora vive em `src/pages/checkin-logic.ts` e o componente só chama.

**R2 — O servidor é a verdade, o cache é passivo.**
`localStorage` nunca é fonte de verdade para dado do usuário. Toda escrita vai ao servidor primeiro; o cache só espelha o que o servidor aceitou.
_Motivo:_ é o que garante que trocar de aparelho não perde treino.

**R3 — Nenhuma escrita fica órfã.**
Uma escrita que falhou vai para a fila de pendências e só sai de lá quando o servidor aceita. Nunca inserir linha com `user_id` nulo por falta de sessão.
_Motivo:_ já aconteceu — linhas órfãs em `rep_logs`.

**R4 — Permissão vive no banco, não na tela.**
Esconder um botão não é restringir acesso. Toda tabela tem RLS ligado e política que amarra a linha ao dono (`user_id = auth.uid()`).
_Motivo:_ a tela é sugestão; o banco é o portão.

## Código

**R5 — Nada de segredo no repositório.**
Chave, token e senha só em variável de ambiente ou segredo do Skip. O `.env` não é versionado — nem para chave pública.
_Motivo:_ o `.gitignore` deste projeto já re-incluiu o `.env` com `!.env`. Hábito errado vira vazamento no dia da chave privada.

**R6 — Uma mudança por vez.**
Cada commit resolve um problema e diz qual. Refatoração e funcionalidade nova não viajam juntas.
_Motivo:_ quando algo quebra, é preciso saber o que olhar.

**R7 — Duplicação é dívida, não atalho.**
Antes de escrever, procure o que já existe. Árvore de rotas, validação e formatação não se repetem em dois lugares.
_Motivo:_ o `App.tsx` repetia a mesma árvore de seis rotas em dois branches.

**R8 — O que está morto sai.**
Código comentado sem data e motivo, função que ninguém chama e rota que não existe são removidos na mesma mudança que os tornou inúteis.

## Teste

**R9 — Teste que não testa é pior que teste nenhum.**
Proibido script de teste que sempre passa (`echo \"no tests\" && exit 0`). Se ainda não há teste para algo, o script deve falhar de forma visível, não fingir sucesso.
_Motivo:_ o pipeline ficou verde por meses sem verificar nada.

**R10 — Toda regra com resposta certa e errada tem um teste.**
Permissão, cálculo, validação, transição de estado e qualquer coisa que envolva dinheiro ou acesso. Apresentação pura não precisa.
_Motivo:_ é onde o erro custa caro e ninguém percebe.

**R11 — Cada bug corrigido deixa um teste que falharia sem a correção.**
A prova de que o teste serve é: quebre o código de propósito, ele fica vermelho.
_Motivo:_ teste que nunca falhou não provou nada.

**R12 — Teste instável é consertado ou apagado, nunca ignorado.**
Teste que falha às vezes ensina a equipe a ignorar vermelho.

## Entrega

**R13 — Nada vai para produção sem aprovação explícita do dono.**
Preview primeiro, aprovação depois, produção por último. Publicar é ato deliberado, não efeito colateral de um commit.
_Motivo:_ produção está servindo uma versão mais antiga que o preview — ninguém decidiu isso.

**R14 — Toda entrega declara o que ficou de fora e o risco conhecido.**
\"Pronto\" sem escopo é convite a surpresa.

**R15 — Atalho é permitido; atalho escondido não.**
Se o prazo obriga a cortar caminho, registre em `DÍVIDA.md` no mesmo commit: o que foi cortado, por quê e quando conserta.

## Domínio

**R16 — Dado de treino é dado de saúde.**
Só se coleta o necessário, e o necessário tem finalidade declarada. Nada de telemetria nova sem perguntar para quê.
_Motivo:_ dor articular e lesão são dado sensível por natureza.

**R17 — O app não prescreve.**
O Coach sugere dose e adapta carga; ele não diagnostica nem substitui profissional. Texto de exercício não promete cura.
_Motivo:_ é um app de prevenção, e a responsabilidade disso é real.
