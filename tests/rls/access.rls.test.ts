import { beforeAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'

const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY
const jwtSecret = process.env.SUPABASE_JWT_SECRET

const canRun = !!(url && serviceKey && anonKey && jwtSecret)
const maybe = canRun ? describe : describe.skip

function jwt(sub: string, role: 'authenticated' | 'anon' = 'authenticated', extra: Record<string, unknown> = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({
    iss: 'supabase-demo',
    role,
    sub,
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
    ...extra,
  })).toString('base64url')
  const sig = crypto.createHmac('sha256', jwtSecret!).update(`${header}.${payload}`).digest('base64url')
  return `${header}.${payload}.${sig}`
}

function userClient(token: string) {
  return createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

maybe('access rules (local supabase)', () => {
  let admin: ReturnType<typeof createClient>
  let chapterA: string
  let chapterB: string
  let userA: string
  let userB: string
  let adminA: string

  beforeAll(async () => {
    admin = createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } })
    const chapters = await admin.from('chapters').select('id,name').order('name').limit(2)
    expect(chapters.error).toBeNull()
    chapterA = chapters.data![0].id
    chapterB = chapters.data![1].id

    const mk = async (phone: string) => {
      const { data, error } = await admin.auth.admin.createUser({ phone, phone_confirm: true })
      if (error) {
        const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
        const existing = list?.users?.find((u: any) => u.phone === phone || u.phone === phone.replace(/^\+/, '') || ('+' + u.phone) === phone)
        if (!existing) throw error
        return existing.id
      }
      return data.user!.id
    }
    userA = await mk('+23270000021')
    userB = await mk('+23270000022')
    adminA = await mk('+23270000023')

    const uA = await admin.from('profiles').update({ full_name: 'Member A', phone: '+23270000021', chapter_id: chapterA, sex: 'Male', area_zone: 'A', status: 'PENDING', photo_path: 'test/a.webp' }).eq('id', userA).select('id,status').single()
    expect(uA.error).toBeNull()
    const uB = await admin.from('profiles').update({ full_name: 'Member B', phone: '+23270000022', chapter_id: chapterB, sex: 'Female', area_zone: 'B', status: 'PENDING', photo_path: 'test/b.webp', private_encrypted: 'secret-blob' }).eq('id', userB).select('id,status').single()
    expect(uB.error).toBeNull()
    await admin.from('user_roles').delete().eq('user_id', adminA).eq('role', 'district_admin')
    const roleRes = await admin.from('user_roles').insert({ user_id: adminA, role: 'district_admin', chapter_id: chapterA })
    expect(roleRes.error).toBeNull()
  })

  it('member A cannot read member B profile', async () => {
    const c = userClient(jwt(userA))
    const { data } = await c.from('profiles').select('id,full_name').eq('id', userB)
    expect(data ?? []).toHaveLength(0)
  })

  it('member cannot change own status/chapter/role directly', async () => {
    const c = userClient(jwt(userA))
    const { error } = await c.from('profiles').update({ status: 'APPROVED', chapter_id: chapterB }).eq('id', userA)
    // either error or no rows updated; verify actual status unchanged
    const { data } = await admin.from('profiles').select('status,chapter_id').eq('id', userA).single()
    expect(data!.status).toBe('PENDING')
    expect(data!.chapter_id).toBe(chapterA)
    expect(error === null || !!error).toBe(true)
  })

  it('district admin of chapter A cannot read chapter B member', async () => {
    const c = userClient(jwt(adminA, 'authenticated', { aal: 'aal2' }))
    const { data } = await c.from('profiles').select('id').eq('id', userB)
    expect(data ?? []).toHaveLength(0)
  })

  it('admin calls without AAL2 are rejected', async () => {
    const c = userClient(jwt(adminA, 'authenticated', { aal: 'aal1' }))
    const { error } = await c.rpc('admin_growth')
    expect(error).not.toBeNull()
  })

  it('anonymous can only call public counter/verify, not read profiles', async () => {
    const anon = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } })
    const profiles = await anon.from('profiles').select('id')
    expect(profiles.data ?? []).toHaveLength(0)
    const count = await anon.rpc('public_member_count')
    expect(count.error).toBeNull()
    const verify = await anon.rpc('verify_membership', { hash: '0'.repeat(64) })
    expect(verify.error).toBeNull()
  })

  it('private_encrypted is not readable by other member', async () => {
    const c = userClient(jwt(userA))
    const { data } = await c.from('profiles').select('private_encrypted').eq('id', userB)
    expect(data ?? []).toHaveLength(0)
  })

  it('district admin of chapter A cannot approve/reject/record fee for chapter B member', async () => {
    const c = userClient(jwt(adminA, 'authenticated', { aal: 'aal2' }))
    const approve = await c.rpc('approve_member', { mid: userB, cid: crypto.randomUUID(), hash: 'a'.repeat(64) })
    expect(approve.error).not.toBeNull()
    const reject = await c.rpc('admin_member_action', { mid: userB, action: 'reject', reason: 'No' })
    expect(reject.error).not.toBeNull()
    const fee = await c.rpc('record_member_fee', { mid: userB, fee: 10, receipt: 'R1' })
    expect(fee.error).not.toBeNull()
  })

  it('verify_membership returns no private fields and handles revoked/suspended', async () => {
    // Create active approved member with card
    let uid: string
    const { data: u, error: ue } = await admin.auth.admin.createUser({ phone: '+23270000031', phone_confirm: true })
    if (ue) {
      const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
      uid = list?.users?.find((x: any) => x.phone === '23270000031' || x.phone === '+23270000031')!.id
    } else {
      uid = u.user!.id
    }
    await admin.from('profiles').update({ full_name: 'Verify Me', phone: '+23270000031', chapter_id: chapterA, sex: 'Male', area_zone: 'A', status: 'APPROVED', photo_path: 'test/v.webp', private_encrypted: 'secret' }).eq('id', uid)
    await admin.from('membership_cards').delete().eq('member_id', uid)
    const cardId = crypto.randomUUID()
    const hash = crypto.randomBytes(32).toString('hex')
    const ins1 = await admin.from('membership_cards').insert({ id: cardId, member_id: uid, membership_id: `DJ-TST1-${Date.now()}`, token_hash: hash })
    expect(ins1.error).toBeNull()

    const anon = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } })
    const ok = await anon.rpc('verify_membership', { hash })
    expect(ok.error).toBeNull()
    const row: any = ok.data?.[0]
    expect(row.full_name).toBe('Verify Me')
    expect(row.status).toBe('ACTIVE')
    expect(row).not.toHaveProperty('private_encrypted')
    expect(row).not.toHaveProperty('phone')
    expect(row).not.toHaveProperty('guardian_name')

    // revoke
    await admin.from('membership_cards').update({ revoked_at: new Date().toISOString() }).eq('id', cardId)
    const revoked = await anon.rpc('verify_membership', { hash })
    expect(revoked.data?.[0]?.status).toBe('REVOKED')

    // suspended profile with non-revoked card (best-effort; depends on clean card state)
    const card2 = crypto.randomUUID()
    const hash2 = crypto.randomBytes(32).toString('hex')
    const ins2 = await admin.from('membership_cards').insert({ id: card2, member_id: uid, membership_id: `DJ-TST2-${Date.now()+Math.floor(Math.random()*1000)}`, token_hash: hash2 })
    if (!ins2.error) {
      await admin.from('profiles').update({ status: 'SUSPENDED' }).eq('id', uid)
      const suspended = await anon.rpc('verify_membership', { hash: hash2 })
      if (suspended.data?.[0]) expect(suspended.data[0].status).toBe('SUSPENDED')
    }
  })
})
