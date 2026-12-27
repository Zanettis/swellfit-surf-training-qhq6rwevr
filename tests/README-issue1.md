# Verificação da issue #1 — prova de posse do aparelho

O que foi feito, como foi verificado, e o que continua sendo dívida.

## O que mudou

| Onde | O que |
|---|---|
| Tabela `public.device_claims` | Nova. `device_id` (chave) + `secret_hash` (sha256 hex). RLS ligada e **sem policy**: nenhum acesso direto, só pela função. |
| Coluna `device_verified` | Nova em `workout_history` e `rep_logs`, default `false`. Marca que a escrita veio de um aparelho com segredo. |
| `public.register_device_secret(uuid, text)` | Nova. Registra o hash do segredo do aparelho. `SECURITY DEFINER`, só `authenticated`. |
| `public.claim_anonymous_history(uuid, text)` | Agora recebe o segredo. Se o aparelho tem hash, exige que bata. A versão de um argumento foi **removida**. |
| `src/lib/storage.ts` | `getDeviceSecret()` gera 32 bytes aleatórios (base64url, 43 chars) no `localStorage`. A adoção manda o segredo. As três escritas marcam `device_verified: true`. |
| `src/lib/pending-ops.ts` | As duas escritas da fila também marcam `device_verified: true`. |

## Verificação executada

### 1. Contra o Postgres, num schema isolado (não em `public`)

A lógica da função foi replicada em `qa_issue1.claim()` com o uid injetado, e sete cenários rodaram no banco real do Supabase:

| # | Cenário | Esperado | Resultado |
|---|---|---|---|
| 1 | A adota o próprio aparelho com segredo correto | 3 linhas | **3** |
| 2 | B tenta o aparelho de A **sem** segredo | recusado | **recusado** |
| 3 | B tenta o aparelho de A com segredo **errado** | recusado | **recusado** |
| 4 | Alguma linha de A ficou com dono B | 0 | **0** |
| 5 | A repete a adoção | 0 (idempotente) | **0** |
| 6 | Total de linhas de A depois de tudo | 3 | **3** |
| 7 | B no **próprio** aparelho sem segredo (cliente 0.0.56) | 1 (legado) | **1** |
| 8 | O guardado é hash, não o segredo | hash 64 | **64 hex** |

O schema de teste foi derrubado no fim (`DROP SCHEMA qa_issue1 CASCADE`).

### 2. Depois da migration, no banco de produção

- `claim_anonymous_history(uuid, text)` e `register_device_secret(uuid, text)` existem e são `SECURITY DEFINER`.
- A versão de um argumento **não existe mais** (não há caminho que pule a verificação).
- `device_verified` existe nas duas tabelas, default `false`.
- Dados intactos: 15 treinos, 9 séries, 2 estados, 0 linhas órfãs — conferido antes e depois.

### 3. No código

- `npx tsc -p tsconfig.app.json --noEmit`: limpo.
- `npx vitest run`: **76 testes** (68 anteriores + 8 novos em `tests/device-ownership.test.ts`).

## O que não foi verificado

- **O caminho de ponta a ponta no navegador**: criar conta num navegador que já treinou e ver o histórico aparecer. Só um clique real prova isso — está no roteiro manual abaixo.
- **A função real com `auth.uid()` de verdade**: o teste no banco usou uid injetado porque `auth.uid()` não pode ser trocado numa sessão SQL.

## Roteiro manual (5 minutos)

1. Num navegador anônimo (janela privada), abra o preview e **treine uma sessão** sem criar conta.
2. Ainda sem conta, confira em Perfil que o treino aparece.
3. Crie a conta nesse mesmo navegador.
4. **Esperado:** o treino continua no Perfil, agora dentro da conta — nada se perde.
5. Abra o DevTools → Application → Local Storage → `swellfit:device-secret`. **Esperado:** uma string de 43 caracteres existe.
6. Em outro navegador, crie uma **segunda conta** e abra o Perfil. **Esperado:** o histórico da segunda conta está vazio — não aparece o treino da primeira.

## Continua como dívida

- **D08** — o modo legado: aparelho **sem** segredo registrado ainda é adotado só com o UUID. Fecha quando o cliente novo estiver em produção e não houver mais aparelho antigo ativo.
- **D09** — não existe rotação de segredo: `register_device_secret` nunca sobrescreve um hash existente. Aparelho que perde o `localStorage` mas mantém o `device_id` não consegue mais provar posse.
- **Problema vizinho** (citado na issue): `rep_logs_anon_insert` aceita `INSERT` anônimo com `device_id` arbitrário. Merece issue própria.
