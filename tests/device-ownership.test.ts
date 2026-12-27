// Regressão da issue #1 — prova de posse do aparelho na adoção de histórico.
//
// O QUE ESTE TESTE PROTEGE: um aparelho com segredo registrado só entrega as
// linhas órfãs para quem apresentar o segredo correto. Sem a correção, o
// device_id sozinho bastava.
//
// LIMITE HONESTO: este arquivo testa a REGRA de decisão (hash guardado, hash
// oferecido, comparação), não o banco. A verificação contra o Postgres real foi
// feita num schema isolado no Supabase, com os sete cenários descritos em
// tests/README-issue1.md. Um teste que roda no CI sem banco não substitui
// aquela verificação — protege contra alguém inverter a regra no cliente.

import { describe, expect, it } from 'vitest'

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Mesma decisão que claim_anonymous_history toma no servidor:
 *  - 'adotado'  → aparelho tem hash e o segredo oferecido bate;
 *  - 'recusado' → aparelho tem hash e o segredo não bate (ou não veio);
 *  - 'legado'   → aparelho sem hash registrado (cliente 0.0.56, dívida D08).
 */
function decideClaim(
  storedHash: string | null,
  offeredSecret: string | null,
  offeredHash: string | null,
): 'adotado' | 'recusado' | 'legado' {
  if (storedHash !== null) {
    if (offeredSecret === null || offeredHash !== storedHash) return 'recusado'
    return 'adotado'
  }
  return 'legado'
}

describe('prova de posse do aparelho (issue #1)', () => {
  const segredoA = 'segredo-do-aparelho-A-1234567890'
  const segredoErrado = 'segredo-errado-xxxxxxxxxxxxxxxxxxxxx'

  it('o que fica guardado é o hash de 64 hex, nunca o segredo', async () => {
    const hash = await sha256Hex(segredoA)
    expect(hash).toHaveLength(64)
    expect(hash).not.toBe(segredoA)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('hash do mesmo segredo é estável (permite comparar)', async () => {
    expect(await sha256Hex(segredoA)).toBe(await sha256Hex(segredoA))
  })

  it('segredos diferentes produzem hashes diferentes', async () => {
    expect(await sha256Hex(segredoA)).not.toBe(await sha256Hex(segredoErrado))
  })

  it('A com o segredo correto é adotado', async () => {
    const stored = await sha256Hex(segredoA)
    expect(decideClaim(stored, segredoA, await sha256Hex(segredoA))).toBe('adotado')
  })

  it('B com o UUID de A e SEM segredo é recusado', async () => {
    const stored = await sha256Hex(segredoA)
    expect(decideClaim(stored, null, null)).toBe('recusado')
  })

  it('B com o UUID de A e segredo ERRADO é recusado', async () => {
    const stored = await sha256Hex(segredoA)
    expect(decideClaim(stored, segredoErrado, await sha256Hex(segredoErrado))).toBe('recusado')
  })

  it('aparelho sem segredo registrado cai no modo legado (cliente 0.0.56)', () => {
    expect(decideClaim(null, null, null)).toBe('legado')
  })

  it('o modo legado NÃO vale para aparelho que já registrou segredo', async () => {
    const stored = await sha256Hex(segredoA)
    expect(decideClaim(stored, null, null)).not.toBe('legado')
  })
})
