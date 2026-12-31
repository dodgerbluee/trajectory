import { describe, expect, it } from 'vitest';
import { pool } from '../../db/connection.js';
import { createFamily, createPerson, createScene, createUser } from '../../test/helpers.js';

async function parentWithInvite() {
  const [owner, parent] = [await createUser(), await createUser()];
  const familyId = await createFamily([
    [owner, 'owner'],
    [parent, 'parent'],
  ]);
  const { token } = (await parent.post(`/api/families/${familyId}/invites`, { role: 'parent' }).expect(201)).body.data;
  return { owner, parent, familyId, token };
}

describe('someone who loses access', () => {
  it('cannot come back with an invite they made before they were removed', async () => {
    const { owner, parent, familyId, token } = await parentWithInvite();
    await owner.del(`/api/families/${familyId}/members/${parent.id}`).expect(204);
    await parent.post('/api/invites/accept', { token }).expect(400);
  });

  it('cannot become a parent again with an invite they made before they were made read-only', async () => {
    const { owner, parent, familyId, token } = await parentWithInvite();
    await owner.patch(`/api/families/${familyId}/members/${parent.id}`, { role: 'read_only' }).expect(200);
    await parent.del(`/api/families/${familyId}/members/${parent.id}`).expect(204);
    await parent.post('/api/invites/accept', { token }).expect(400);
  });

  it('takes their own record along, and leaves the rest', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const [own, child] = [await createPerson(familyId, 'Parent'), await createPerson(familyId, 'Child')];
    await pool.query('UPDATE people SET user_id = $1 WHERE id = $2', [parent.id, own]);
    await owner.del(`/api/families/${familyId}/members/${parent.id}`).expect(204);
    await parent.get(`/api/people/${own}`).expect(200);
    await parent.get(`/api/people/${child}`).expect(404);
    await owner.get(`/api/people/${own}`).expect(404);
    await owner.get(`/api/people/${child}`).expect(200);
  });
});

describe('values the database cannot hold', () => {
  it('get a 400', async () => {
    const { owner, personId } = await createScene();
    const visit = { person_id: personId, visit_date: '2024-01-01', visit_type: 'wellness' };
    await owner.post('/api/visits', { ...visit, notes: 'a\u0000b' }).expect(400);
    await owner.post('/api/visits', { ...visit, visit_date: '0000-01-01' }).expect(400);
    await owner.get('/api/illnesses?start_date=2024-02-30').expect(400);
  });
});

describe('moving someone to another family', () => {
  it('is for the owner of the family they leave, and is kept in their history', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const child = await createPerson(familyId, 'Child');
    const [owners, parents] = [await createFamily([[owner, 'owner']]), await createFamily([[parent, 'owner']])];
    await pool.query("UPDATE families SET name = 'Second home' WHERE id = $1", [owners]);

    await parent.put(`/api/people/${child}`, { family_id: parents }).expect(403);
    await owner.put(`/api/people/${child}`, { family_id: parents }).expect(403);
    // Sending the family they are already in is not a move
    await parent.put(`/api/people/${child}`, { family_id: familyId, name: 'Kid' }).expect(200);
    expect((await owner.get(`/api/people/${child}/history`).expect(200)).body.data).toEqual([]);

    await owner.put(`/api/people/${child}`, { family_id: owners }).expect(200);
    await parent.get(`/api/people/${child}`).expect(404);
    const history = await owner.get(`/api/people/${child}/history`).expect(200);
    expect(history.body.data).toMatchObject([
      { action: 'moved', user_name: owner.username, changes: { family: { before: 'Test family', after: 'Second home' } } },
    ]);

    await owner.del(`/api/people/${child}`).expect(204);
    const { rows } = await pool.query("SELECT 1 FROM audit_events WHERE entity_type = 'person' AND entity_id = $1", [child]);
    expect(rows).toEqual([]);
  });
});

describe('adding yourself', () => {
  const me = { name: 'Me', date_of_birth: '1990-01-01', gender: 'female' };
  const familyOf = async (id: number) =>
    (await pool.query<{ family_id: number }>('SELECT family_id FROM people WHERE id = $1', [id])).rows[0].family_id;

  it('puts a parent who joined by invite in the family they share', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const { personId } = (await parent.post('/api/me/self-record', me).expect(201)).body.data;
    expect(await familyOf(personId)).toBe(familyId);
    await owner.get(`/api/people/${personId}`).expect(200);
    // The same goes for anyone else they add without naming a family
    const child = (await parent.post('/api/people', { ...me, name: 'Child' }).expect(201)).body.data;
    expect(child.family_id).toBe(familyId);
  });

  it('prefers a family they own, unless they pick another', async () => {
    const { parent, familyId } = await parentWithInvite();
    const own = await createFamily([[parent, 'owner']]);
    const first = (await parent.post('/api/me/self-record', me).expect(201)).body.data.personId;
    expect(await familyOf(first)).toBe(own);
    await parent.del(`/api/people/${first}`).expect(204);
    const second = (await parent.post('/api/me/self-record', { ...me, family_id: familyId }).expect(201)).body.data.personId;
    expect(await familyOf(second)).toBe(familyId);
  });

  it('never adds to a family they can only read', async () => {
    const [owner, reader] = [await createUser(), await createUser()];
    const familyId = await createFamily([
      [owner, 'owner'],
      [reader, 'read_only'],
    ]);
    await reader.post('/api/me/self-record', { ...me, family_id: familyId }).expect(403);
    const { personId } = (await reader.post('/api/me/self-record', me).expect(201)).body.data;
    expect(await familyOf(personId)).not.toBe(familyId);
    await owner.get(`/api/people/${personId}`).expect(404);
  });

  it('lets them move their own record, and nobody else', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const [parents, owners] = [await createFamily([[parent, 'owner']]), await createFamily([[owner, 'owner']])];
    const { personId } = (await parent.post('/api/me/self-record', me).expect(201)).body.data;
    expect(await familyOf(personId)).toBe(parents);

    await parent.put(`/api/people/${personId}`, { family_id: owners }).expect(403);
    await parent.put(`/api/people/${personId}`, { family_id: familyId }).expect(200);
    await owner.get(`/api/people/${personId}`).expect(200);
    await owner.put(`/api/people/${personId}`, { family_id: owners }).expect(403);
    await parent.put(`/api/people/${personId}`, { family_id: parents }).expect(200);
    await owner.get(`/api/people/${personId}`).expect(404);
  });
});

describe('deleting a user in the database', () => {
  it('works after they made an invite, which nobody can use any more', async () => {
    const { owner, parent, familyId, token } = await parentWithInvite();
    await pool.query('DELETE FROM users WHERE id = $1', [parent.id]);
    const { data } = (await owner.get(`/api/families/${familyId}/invites`).expect(200)).body;
    expect(data).toHaveLength(1);
    await (await createUser()).post('/api/invites/accept', { token }).expect(400);
  });
});

describe('deleting someone', () => {
  it('is for the family owner, except for your own record', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const [own, child] = [await createPerson(familyId, 'Parent'), await createPerson(familyId, 'Child')];
    await pool.query('UPDATE people SET user_id = $1 WHERE id = $2', [parent.id, own]);
    await parent.del(`/api/people/${child}`).expect(403);
    await owner.del(`/api/people/${own}`).expect(403);
    await parent.del(`/api/people/${own}`).expect(204);
    await owner.del(`/api/people/${child}`).expect(204);
  });
});
