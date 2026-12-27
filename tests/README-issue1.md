# Verificação da issue #1 — prova de posse do aparelho

O que mudou, como foi verificado, e o que continua sendo dívida.

## O que mudou

| Onde | O que |
|---|---|
| Tabela `public.device_claims` | Nova. `device_id` (chave) + `secret_hash` (sha256 hex). RLS ligada e **sem policy**: nenhum acesso direto, só pelas funções. |
| Coluna `device_verified` | Nova em `workout_history` e `rep_logs`. **Não é escrita pelo cliente**: um trigger `BEFORE INSERT` deriva o valor de `device_claims`. |
| `public.register_device_secret(uuid, text)` | Nova. Registra o hash do segredo do aparelho. `SECURITY DEFINER`, só `authenticated`. |
| `public.claim_anonymous_history(uuid, text)` | Exige o segredo. Aparelho sem segredo registrado é **recusado** (sem modo legado). A versão de um argumento foi removida. |
| `public.set_device_verified()` | Nova, usada pelos dois triggers. Calcula `device_verified` a partir de `device_claims`. |
| `src/lib/storage.ts` | `getDeviceSecret()` gera 32 bytes aleatórios (base64url, 43 chars). A adoção manda o segredo. **Não lê mais `user_metadata.deviceIds`.** O segredo sobrevive ao sign-out. |
| `src/lib/pending-ops.ts` | Nada de `device_verified` nas escritas — o banco calcula. |

## Decisões que a revisão forçou

1. **Modo legado fechado.** A primeira versão adotava aparelho sem segredo só com o `device_id`. Antes de fechar, medi: 0 linhas órfãs, 0 segredos, 15 treinos e 9 séries todos com dono. Não havia dado a proteger — então o ramo não tinha razão de existir.
2. **`device_verified` saiu do cliente.** O Revisor apontou (R4) que era afirmação autodeclarada. Agora é trigger: testado que um `INSERT` pedindo `true` num aparelho sem segredo grava `false`.
3. **`user_metadata.deviceIds` não é mais lido.** O Revisor apontou que `user_metadata` é escrito pelo usuário, então qualquer conta podia plantar o `device_id` de outra pessoa. Agora só o próprio navegador é adotado, com o próprio segredo.
4. **Função vazia `rememberDeviceIdInAccount` removida** (R8).

## Verificação executada

### Contra o Postgres, num schema isolado (não em `public`)

| # | Cenário | Esperado | Resultado |
|---|---|---|---|
| 1 | A adota o próprio aparelho com segredo correto | 3 linhas | **3** |
| 2 | B tenta o aparelho de A com segredo errado | recusado | **recusado** |
| 3 | Aparelho **sem segredo registrado** | recusado | **recusado** |
| 4 | Linhas do aparelho sem segredo continuam órfãs | 1 | **1** |
| 8 | O guardado é hash, nunca o segredo | 64 hex | **64 hex** |

### Contra o banco de produção, depois da migration

- `claim_anonymous_history(uuid, text)` e `register_device_secret(uuid, text)` existem, `SECURITY DEFINER`.
- A versão de um argumento **não existe mais**.
- `device_verified` existe nas duas tabelas, default `false`.
- **Trigger testado nos dois sentidos:** `INSERT` com `true` num aparelho sem segredo → gravado `false`; com segredo registrado → gravado `true`.
- Dados intactos antes e depois: 15 treinos, 9 séries, 2 estados, 4 contas, 0 linhas órfãs.

### No código

- `npx tsc -p tsconfig.app.json --noEmit`: limpo.
- `npx vitest run`: **76 testes** (68 anteriores + 8 em `tests/device-ownership.test.ts`).
- Build de produção: limpo.

## O que NÃO foi verificado

- **O caminho de ponta a ponta no navegador.** Criar conta num navegador que já treinou e ver o histórico aparecer. Só um clique real prova — roteiro abaixo.
- **A função real com `auth.uid()` de verdade.** O teste no banco usou uid injetado, porque `auth.uid()` não pode ser trocado numa sessão SQL.
- **O cliente antigo em produção.** Ele não manda segredo, então a adoção dele **vai falhar** a partir desta correção. Isso é intencional: medido que não há linha órfã para ninguém perder. Mas significa que, até publicar, quem estiver na 0.0.56 e criar conta agora não vai adotar histórico — e não há histórico órfão para adotar.

## Roteiro manual (5 minutos)

1. Numa janela privada, abra o **preview** e treine uma sessão sem criar conta.
2. Ainda sem conta, confira em Perfil que o treino aparece.
3. Crie a conta nesse mesmo navegador.
4. **Esperado:** o treino continua no Perfil, agora dentro da conta.
5. DevTools → Application → Local Storage → `swellfit:device-secret`: **esperado** uma string de 43 caracteres.
6. Em outro navegador, crie uma segunda conta e abra o Perfil: **esperado** histórico vazio, sem o treino da primeira.

## Continua como dívida

- **D09** — não existe rotação de segredo: `register_device_secret` nunca sobrescreve um hash existente. Aparelho que perde o `localStorage` mas mantém o `device_id` não consegue mais provar posse.
- **Problema vizinho** (citado na issue): `rep_logs_anon_insert` aceita `INSERT` anônimo com `device_id` arbitrário. Merece issue própria.
